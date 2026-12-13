import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { analysisMode, requiredEmbeddingFields, requireEmbedding } from '../analysis-embedding.js';
import { createAnalysisPacer } from '../analysis-pacing.js';
import { englishText } from '../localize.js';
import { readFeatures } from '../features.js';
import { matchesPath, pathKey } from '../library-paths.js';
import { skillSourcePath } from '../cross-library.js';
import { createMutationQueue } from '../storage.js';
import { usagePick } from '../usage-store.js';
import { requiredText, routeLimit, vectorRouteIssue } from './requests.js';

const settingNames = {
  api_key: '分析模型 API 密钥',
  embedding_base_url: '向量模型地址',
  embedding_model: '向量模型名称',
  explorer_api_key: '路由模型 API 密钥',
  explorer_base_url: '路由模型地址',
  explorer_model: '路由模型名称',
};
const actionNames = { analyze: '建图', route: '任务路由', create: '创建技能', evaluate: '评估技能', 'evaluate-batch': '批量评估' };
const englishActions = { analyze: 'Build graph', route: 'Match skills', create: 'Create skill', evaluate: 'Evaluate skill', 'evaluate-batch': 'Batch evaluation' };
const buildProgressIntervalMs = 1_500;
const elapsedSeconds = (startedAt, end = Date.now()) => Math.max(0, Math.round((end - Date.parse(startedAt)) / 100) / 10) || 0;

function finishBuildProgress(record) {
  record.durationSeconds = elapsedSeconds(record.startedAt, Date.parse(record.finishedAt));
  const detail = { ...record.progressDetail };
  if (detail.rateLimitWaitSec > 0 && /^模型限流/.test(detail.note || '')) delete detail.note;
  const result = record.result;
  if (record.status === 'completed' && Number.isInteger(result?.skill_count)) {
    const profilesFailed = result.pending_profiles?.length ?? detail.profilesFailed ?? 0;
    const profilesCached = result.retried_candidates === undefined ? result.cache_hits?.profiles ?? detail.profilesCached ?? 0 : detail.profilesCached ?? result.skill_count;
    const relationsTotal = result.candidate_pairs ?? detail.relationsTotal;
    const relationsPending = result.pending_relations ?? detail.relationsPending ?? 0;
    const relationsCached = result.cache_hits?.relations ?? detail.relationsCached ?? 0;
    Object.assign(detail, { totalSkills: result.skill_count + profilesFailed, profilesDone: result.skill_count, profilesCached,
      profilesGenerated: Math.max(0, result.skill_count - profilesCached), profilesFailed });
    if (relationsTotal !== undefined) Object.assign(detail, { relationsTotal, relationsDone: relationsTotal - relationsPending,
      relationsCached, relationsPending, relationsJudged: Math.max(0, relationsTotal - relationsPending - relationsCached) });
  }
  record.progressDetail = { ...detail, stage: record.status, elapsedSeconds: record.durationSeconds, rateLimitWaitSec: 0 };
}
export const reviewSampleFile = new URL('../../.local/relation-review-sample.json', import.meta.url);

export function createWorkspaceJobs(ctx, { root, run, library, hostModel, connections, configuration, taskStore,
  locks, evaluationBatches, analysisConversation, recordUsage }) {
  const { selected, workspaceState } = connections;
  const { configured, settings } = configuration;
  const activeAnalysis = new Map();
  const running = new Set();
  const publishDraft = createMutationQueue();
  function track(done) {
    running.add(done);
    const finish = () => running.delete(done);
    void done.then(finish, finish);
  }
  async function taskStatus(task, withResult = false) {
    // Finished records outlive DSH's in-memory registry. Reading their saved
    // results must not depend on a job still being retained by the host.
    if (!['running', 'stopping'].includes(task.status)) return { ...task, progress: task.progress ?? null };
    let live;
    try { live = ctx.jobs.get(task.id, task.owner); }
    catch (error) { if (error.message !== `unknown job ${task.id}`) throw error; }
    if (!live) {
      await taskStore.interrupt(task.id, current => {
        Object.assign(current, { status: 'failed', error: 'DSH 已重启或作业已退出，这个任务已中断。请重新运行。', finishedAt: new Date().toISOString() });
        if (current.action === 'analyze') finishBuildProgress(current);
        return current;
      });
      const current = await taskStore.get(task.id, task.owner, withResult);
      return { ...current, progress: current.progress ?? null };
    }
    const analysis = activeAnalysis.get(task.id);
    if (live && analysis) {
      const elapsed = elapsedSeconds(task.startedAt);
      return { ...task, progress: analysis.record.progress, durationSeconds: elapsed,
        progressDetail: { ...analysis.record.progressDetail, elapsedSeconds: elapsed,
          rateLimitWaitSec: Math.max(0, Math.ceil((analysis.rateUntil - Date.now()) / 1_000)) } };
    }
    return { ...task, progress: live?.progress || task.progress || null };
  }
  async function getTask(id, owner) {
    const task = await taskStatus(await taskStore.get(id, owner), true);
    if (task.action === 'create' && task.result?.drafts) {
      for (const draft of task.result.drafts) {
        if (!draft.previewId) continue;
        try { Object.assign(draft, await library.readDraft(draft.previewId)); }
        catch (error) { draft.previewError = error.message; }
      }
    }
    return task;
  }
  async function tasks(args = {}, owner) {
    if (args.sourcePath) {
      const item = (await workspaceState()).libraries.find(item => matchesPath(item.sourcePath, args.sourcePath));
      if (item) args = { ...args, libraryId: item.id };
    }
    const page = await taskStore.list(args, owner);
    for (let index = 0; index < page.items.length; index++) page.items[index] = await taskStatus(page.items[index]);
    return page;
  }
  async function latestEvaluation(args, signal) {
    const item = await selected(args);
    const skillId = requiredText(args.skillId, '技能标识');
    const history = (await taskStore.evaluationsBySkill(item.sourcePath, item.id)).get(skillId);
    if (!history?.length) return null;
    let currentVersion;
    if (history.some(task => task.sourceVersion)) {
      const data = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
      const skill = data.source.skills.find(value => value.id === skillId);
      if (skill) currentVersion = await library.sourcePackageVersion(await skillSourcePath(item, skill), signal);
    }
    const current = currentVersion && history.find(task => task.sourceVersion === currentVersion);
    const task = current || history[0];
    return { ...await getTask(task.id), versionStatus: current ? 'current' : task.sourceVersion ? 'historical' : 'unversioned' };
  }
  async function captureRouteModel(execution, sessionId) {
    const host = await hostModel.capture(execution, sessionId);
    return (await hostModel.forRoute?.(host, execution.signal)) ?? host;
  }
  async function prepare(args, execution, capturedHost) {
    const action = args.action;
    if (!['analyze', 'route', 'create', 'evaluate'].includes(action)) throw new Error('未知的作业类型。');
    const extras = ['create', 'evaluate'].includes(action) && (await readFeatures(library.home)).remoteEvaluateAndCreateExtras;
    const staged = action === 'evaluate' && args.previewId !== undefined;
    if (staged && !extras) throw new Error('当前未启用暂存包评估。');
    const item = action === 'create' || staged ? null : await selected(args);
    const request = { action, outputLocale: args.outputLocale ?? 'zh-CN' };
    let prior;
    if (action === 'analyze' && args.retryTaskId) {
      prior = await taskStore.get(args.retryTaskId, execution.agent?.id);
      if (prior.action !== action || prior.libraryId !== item.id || !prior.result?.pending_relations) {
        throw new Error('这个建图任务没有可重试的候选。');
      }
      // Resume in the language of the original snapshot, including legacy Chinese runs.
      request.outputLocale = prior.outputLocale ?? 'zh-CN';
      request.retrySnapshot = prior.result.snapshot;
      if (!request.retrySnapshot) {
        // Older results have no snapshot ID. Only bind the latest published task.
        const latest = await taskStore.list({ action, libraryId: item.id, sourcePath: item.sourcePath, status: 'completed', limit: 1 });
        if (latest.items[0]?.id !== prior.id) throw new Error('图谱已有更新，请查看最新建图结果。');
        request.retrySnapshot = (await readFile(join(item.indexPath, 'CURRENT'), 'utf8')).trim();
      }
    }
    let preflight;
    if (action === 'analyze') {
      request.retrievalMode = prior ? prior.retrievalMode ?? 'vector' : analysisMode(args.retrievalMode);
      if (!prior) {
        preflight = await settings({}, execution.signal);
        requireEmbedding(preflight.fields);
      }
    }
    if (action === 'route') {
      request.retrievalMode = args.retrievalMode ?? 'model';
      if (!['auto', 'model', 'vector'].includes(request.retrievalMode)) throw new Error('请选择自动、仅使用模型或向量检索模式。');
    }
    let host = capturedHost;
    if (prior) {
      if (prior.model) {
        const selection = { ...prior.model };
        if (prior.relationReasoningEffort === 'default') delete selection.reasoningEffort;
        else if (prior.relationReasoningEffort) selection.reasoningEffort = prior.relationReasoningEffort;
        host = { selection, sessionId: prior.sessionId };
      }
    } else if (action !== 'route' && hostModel && args.modelSource !== 'sdk') {
      host = await hostModel.capture(execution, args.sessionId);
    }
    if (item) Object.assign(request, { sourcePath: item.sourcePath, indexPath: item.indexPath });
    let routeData;
    if (action === 'route') {
      request.query = requiredText(args.query, '任务');
      request.k = routeLimit(args.k);
      const routeHost = host ?? (hostModel && args.modelSource !== 'sdk' ? captureRouteModel(execution, args.sessionId) : undefined);
      [routeData, preflight, host] = await Promise.all([
        configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, execution.signal),
        settings({}, execution.signal),
        routeHost,
      ]);
      if (!routeData.source.skills.length) throw new Error('技能库中还没有可用技能。');
      if (request.retrievalMode === 'vector') {
        const issue = vectorRouteIssue(routeData);
        if (issue) throw new Error(issue);
      }
      request.backend = 'dsh';
    }
    if (action === 'create') {
      if (!['prompt', 'trajectory', 'github', 'conversation'].includes(args.input_type || 'prompt')) throw new Error('请选择需求、轨迹、当前对话或 GitHub 来源。');
      request.input_type = args.input_type === 'conversation' ? 'trajectory' : args.input_type || 'prompt';
      const field = { prompt: 'prompt', trajectory: 'trajectory_content', github: 'github_url' }[request.input_type];
      const content = args.input_type === 'conversation' && !args.content?.trim() ? (await hostModel.conversation(host?.sessionId || args.sessionId || execution.agent?.id, execution.signal)).content : args.content;
      request[field] = requiredText(content, '内容');
      if (field === 'github_url' && !/^https:\/\/github\.com\/[^/]+\/[^/]+/.test(request[field])) throw new Error('请填写 GitHub 仓库地址。');
      if (field === 'github_url' && extras && args.max_files !== undefined) {
        if (!Number.isInteger(args.max_files) || args.max_files < 1 || args.max_files > 200) throw new Error('最多分析文件数应为 1 至 200。');
        request.max_files = args.max_files;
      }
    }
    if (staged) {
      request.previewId = args.previewId;
    } else if (action === 'evaluate') {
      const data = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, execution.signal);
      const skill = data.source.skills.find(s => s.id === args.skillId);
      if (!skill) throw new Error('这个技能不在当前库中。');
      request.path = dirname(await skillSourcePath(item, skill));
    }
    // Preflight endpoints before allocating a job. SDK validates each endpoint independently.
    if (host) request._host_model = host.selection;
    const current = preflight ?? await settings({}, execution.signal);
    if (request.retrievalMode === 'auto') {
      const configuredVectors = requiredEmbeddingFields.every(key => current.fields[key]?.value);
      const endpoint = value => String(value || '').replace(/\/+$/, '');
      const routeIndex = routeData?.graph?.embedding_model &&
        routeData.graph.embedding_model === current.fields.embedding_model?.value &&
        endpoint(routeData.graph.embedding_base_url) === endpoint(current.fields.embedding_base_url?.value) &&
        !vectorRouteIssue(routeData);
      request.retrievalMode = configuredVectors && routeIndex ? 'vector' : 'model';
    }
    const required = [
      ...(!host ? action === 'route' ? ['explorer_api_key', 'explorer_base_url', 'explorer_model'] : ['api_key'] : []),
      ...(action === 'route' && request.retrievalMode === 'vector' ? requiredEmbeddingFields : []),
    ];
    const missing = required.filter(key => !current.fields[key]?.value);
    if (missing.length) throw new Error(`请先在设置中配置：${missing.map(key => settingNames[key] || key).join('、')}`);
    return { action, item, request, host };
  }
  async function evaluatePackage(request, record, signal, invoke, sourceVersion) {
    const expected = join(request.path, 'SKILL.md');
    record.sourceVersion = sourceVersion ?? await library.sourcePackageVersion(expected, signal);
    const result = await configured(request, signal, invoke);
    signal.throwIfAborted();
    if (await library.sourcePackageVersion(expected, signal) !== record.sourceVersion) {
      throw new Error('评估期间技能包已改变，请重新评估。');
    }
    return result;
  }
  async function startEvaluationBatch(args, execution) {
    const { signal, agent } = execution;
    const item = await selected({ libraryId: requiredText(args.libraryId, '技能库 ID') });
    const mode = args.batchMode ?? 'missing';
    if (!['missing', 'all'].includes(mode)) throw new Error('请选择未评估的技能或全部技能。');
    const prior = args.retryTaskId ? await taskStore.get(args.retryTaskId, agent?.id) : null;
    if (prior && (prior.action !== 'evaluate-batch' || prior.libraryId !== item.id || ['running', 'stopping'].includes(prior.status))) {
      throw new Error('请选择本库已结束的批量评估作业。');
    }
    const outputLocale = (prior ? prior.outputLocale : args.outputLocale) ?? 'zh-CN';
    const english = outputLocale === 'en-US';
    const previousFailures = prior?.result?.items?.filter(value => value.status === 'failed').map(value => value.skillId);
    if (prior && !previousFailures?.length) throw new Error('这批评估没有可重试的失败项。');

    const sessionId = args.sessionId === undefined ? undefined : requiredText(args.sessionId, 'DSH 对话');
    const modelSource = prior?.modelSource ?? args.modelSource ?? (sessionId ? 'host' : null);
    if (!['host', 'sdk'].includes(modelSource) || !prior && modelSource === 'sdk' && sessionId) {
      throw new Error('请为批量评估选择 DSH 默认模型、对话模型或自定义分析模型。');
    }
    let host, model;
    if (modelSource === 'host') {
      host = prior ? { selection: prior.model, sessionId: prior.sessionId } : await hostModel.capture(execution, sessionId);
      model = host.selection;
      if (!model?.provider || !model.model) throw new Error('无法确认该批次使用的 DSH 模型。');
    } else {
      const { fields } = await settings({}, signal);
      if (!fields.api_key?.value || !fields.base_url?.value || !fields.model?.value) throw new Error('请先在「建图、创建与评估」中配置分析模型。');
      model = { provider: 'sdk', baseUrl: fields.base_url.value, model: fields.model.value };
      if (prior && (prior.model?.model !== model.model || prior.model?.baseUrl !== model.baseUrl)) {
        throw new Error('自定义分析模型配置已改变，请恢复本批次使用的模型名称和接口地址。');
      }
    }
    const data = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
    const source = new Map(data.source.skills.map(skill => [skill.id, skill]));
    const queue = previousFailures ?? [...source.keys()];
    if (!queue.length) throw new Error('这个技能库还没有可评估的技能。');
    const lock = pathKey(item.sourcePath);
    signal?.throwIfAborted();
    if (evaluationBatches.has(lock)) throw new Error('这个技能库已有批量评估作业在运行。');
    evaluationBatches.add(lock);
    const initialized = Promise.withResolvers();
    let id;
    try {
      id = ctx.jobs.start({ kind: 'skillnet-evaluate-batch', label: `SkillNet ${(english ? englishActions : actionNames)['evaluate-batch']} / ${english && item.name === '我的技能库' ? 'My library' : item.name}`, owner: agent?.id, outputLimitBytes: 24 * 1024,
        run(job) {
          const controller = new AbortController();
          const items = queue.map(skillId => ({ skillId, status: 'unattempted' }));
          const result = { total: items.length, completed: 0, failed: 0, skipped: 0, unattempted: items.length, items };
          const context = { outputLocale, owner: agent?.id, libraryId: item.id, sourcePath: item.sourcePath, modelSource, model, sessionId: host?.sessionId };
          const record = { ...context, id: job.id, action: 'evaluate-batch', retryTaskId: prior?.id,
            status: 'running', startedAt: new Date().toISOString(), result };
          job.updateProgress(`${english ? 'Processed' : '已处理'} 0 / ${result.total}`);
          const done = (async () => {
            let jobError;
            try {
              await taskStore.write(record);
              initialized.resolve();
              const history = (prior || mode === 'missing') ? await taskStore.evaluationsBySkill(item.sourcePath, item.id) : null;
              for (const row of items) {
                controller.signal.throwIfAborted();
                job.updateProgress(`${english ? 'Processed' : '已处理'} ${result.total - result.unattempted} / ${result.total} · ${english ? 'Evaluating' : '正在评估'} ${row.skillId}`);
                const child = { ...context, id: `skillnet-evaluate-${randomUUID().replaceAll('-', '')}`,
                  action: 'evaluate', skillId: row.skillId, batchId: record.id, startedAt: new Date().toISOString(), modelSessions: [] };
                let outcome;
                try {
                  const skill = source.get(row.skillId);
                  if (!skill) throw new Error('这个技能已不在当前库中。');
                  const expected = await skillSourcePath(item, skill);
                  const sourceVersion = await library.sourcePackageVersion(expected, controller.signal);
                  const alreadyEvaluated = history?.get(row.skillId)?.some(task => task.sourceVersion === sourceVersion &&
                    (!prior || task.finishedAt > prior.finishedAt));
                  if (alreadyEvaluated) outcome = 'skipped';
                  else {
                    const cacheDir = join(root, 'artifacts', child.id, 'evaluation');
                    await mkdir(dirname(cacheDir), { recursive: true });
                    const request = { action: 'evaluate', outputLocale, path: dirname(expected), sourcePath: item.sourcePath, indexPath: item.indexPath,
                      cache_dir: cacheDir, ...(host ? { _host_model: host.selection } : { evaluationSdkModel: model }) };
                    const invoke = host ? (payload, modelSignal) => hostModel.invoke(host, { ...payload, outputLocale }, modelSignal, async id => { child.modelSessions.push(id); }) : undefined;
                    child.result = await evaluatePackage(request, child, controller.signal, invoke, sourceVersion);
                    outcome = 'completed';
                  }
                } catch (error) {
                  controller.signal.throwIfAborted();
                  outcome = 'failed';
                  child.error = error.message;
                }
                if (outcome !== 'skipped') {
                  child.status = outcome;
                  child.finishedAt = new Date().toISOString();
                  await taskStore.write(child);
                  row.taskId = child.id;
                }
                row.status = outcome;
                if (child.error) row.error = child.error;
                result[outcome]++;
                result.unattempted--;
                await taskStore.write(record);
                job.updateProgress(`${english ? 'Processed' : '已处理'} ${result.total - result.unattempted} / ${result.total}`);
              }
              record.status = 'completed';
            } catch (error) {
              jobError = error;
              record.status = controller.signal.aborted ? 'killed' : 'failed';
              record.error = controller.signal.aborted ? '作业已取消。' : error.message;
            } finally {
              record.finishedAt = new Date().toISOString();
              try { await taskStore.write(record); }
              finally {
                evaluationBatches.delete(lock);
                if (jobError) initialized.reject(jobError);
              }
            }
            const { items: _details, ...summary } = result;
            return { status: record.status, detail: english ? englishText(record.error) : record.error, result: JSON.stringify({ ...record, result: summary }) };
          })();
          return { done, cancel: () => controller.abort() };
        },
      });
    } catch (error) { evaluationBatches.delete(lock); throw error; }
    await initialized.promise;
    return { id, action: 'evaluate-batch', status: 'running' };
  }
  async function start(args, execution = {}) {
    if (args.action === 'evaluate-batch') return startEvaluationBatch(args, execution);
    const { action, item, request, host } = await prepare(args, execution);
    const lock = action === 'analyze' ? pathKey(item.indexPath) : null;
    if (lock && locks.has(lock)) throw new Error('这个技能库正在建图。');
    if (lock) locks.add(lock);
    let releasePreview, handedOff = false;
    // The caller owns cleanup until DSH accepts the job. After handoff the
    // background job retains the lock through its terminal record write.
    function release() {
      try { releasePreview?.(); }
      finally { if (lock) locks.delete(lock); }
    }
    try {
      if (request.previewId !== undefined) {
        releasePreview = await library.previews.retain(request.previewId);
        request.path = (await library.stagedPackage(request.previewId, execution.signal)).path;
      }
      let relationHost = lock ? host : null;
      if (relationHost && !request.retrySnapshot) {
        relationHost = (await hostModel.forRelationReview?.(host, execution.signal)) ?? host;
      }
      if (relationHost) request._host_model = relationHost.selection;
      if (lock) request.max_workers = relationHost ? 8 : 12;
      if (lock && (request.retrySnapshot || host || args.modelSource === 'sdk')) {
        const legacy = await analysisConversation.status({ libraryId: item.id });
        if (legacy?.status === 'running') throw new Error('这个技能库正在建图。');
        if (!request.retrySnapshot) {
          const plan = await configured({ action: 'analysis-plan', sourcePath: item.sourcePath, indexPath: item.indexPath,
            retrievalMode: request.retrievalMode, outputLocale: request.outputLocale, modelSelection: relationHost?.selection }, execution.signal);
          execution.signal?.throwIfAborted();
          if (plan.upToDate) {
            locks.delete(lock);
            return { upToDate: true, message: '图谱已是最新。', plan };
          }
        }
      }
      execution.signal?.throwIfAborted();
      const initialized = Promise.withResolvers();
      const english = request.outputLocale === 'en-US';
      const libraryName = english && item?.name === '我的技能库' ? 'My library' : item?.name;
      const id = ctx.jobs.start({ kind: `skillnet-${action}`, label: `SkillNet ${(english ? englishActions : actionNames)[action]}${item ? ` / ${libraryName}` : ''}`, owner: execution.agent?.id, outputLimitBytes: 24 * 1024,
        run(job) {
          const controller = new AbortController();
          const record = { id: job.id, action, outputLocale: request.outputLocale, skillId: action === 'evaluate' ? args.skillId : undefined, previewId: request.previewId, retrievalMode: request.retrievalMode, query: request.query, owner: execution.agent?.id, libraryId: item?.id, sourcePath: item?.sourcePath, model: host?.selection, sessionId: host?.sessionId, modelSessions: [], status: 'running', startedAt: new Date().toISOString() };
          if (relationHost) {
            record.profileReasoningEffort = relationHost.selection.reasoningEffort ?? 'default';
            record.relationReasoningEffort = record.profileReasoningEffort;
          }
          // Keep stored status canonical so history follows subsequent UI switches.
          const showProgress = message => job.updateProgress(english ? englishText(message) : message);
          const initial = request.retrySnapshot ? '正在复核待判候选' : `正在${actionNames[action]}`;
          const analysis = lock && { record, rateUntil: 0 };
          let lastSaved = Date.now(), timer, saving = Promise.resolve();
          if (analysis) {
            record.progress = initial;
            record.durationSeconds = 0;
            record.progressDetail = { stage: 'planning', totalSkills: 0, profilesDone: 0, profilesCached: 0, profilesGenerated: 0,
              profilesFailed: 0, concurrency: 1, maxConcurrency: request.max_workers, rateLimitWaitSec: 0, elapsedSeconds: 0 };
            activeAnalysis.set(record.id, analysis);
          }
          function persistProgress() {
            clearTimeout(timer);
            timer = undefined;
            lastSaved = Date.now();
            const snapshot = { ...record, modelSessions: [...record.modelSessions] };
            saving = saving.then(() => taskStore.write(snapshot)).catch(() => {
              ctx.logger?.warn('SkillNet 无法保存本次建图的中间进度。');
            });
          }
          function report(message, detail) {
            if (!analysis || record.status !== 'running') return;
            const stageChanged = detail?.stage && detail.stage !== record.progressDetail.stage;
            if (detail?.rateLimitWaitSec !== undefined) analysis.rateUntil = Date.now() + detail.rateLimitWaitSec * 1_000;
            if (message) { record.progress = message; showProgress(message); }
            record.durationSeconds = elapsedSeconds(record.startedAt);
            record.progressDetail = { ...record.progressDetail, ...detail, elapsedSeconds: record.durationSeconds };
            const remaining = buildProgressIntervalMs - (Date.now() - lastSaved);
            if (stageChanged || remaining <= 0) persistProgress();
            else timer ??= setTimeout(persistProgress, remaining).unref();
          }
          showProgress(initial);
          const done = (async () => {
            let jobError;
            try {
              await taskStore.write(record);
              initialized.resolve();
              const artifacts = join(root, 'artifacts', job.id);
              await mkdir(artifacts, { recursive: true });
              if (action === 'create') request.output_dir = join(artifacts, 'drafts');
              if (action === 'evaluate') request.cache_dir = join(artifacts, 'evaluation');
              const invoke = host ? (payload, signal) => hostModel.invoke(relationHost ?? host, { ...payload, outputLocale: request.outputLocale }, signal, async id => {
                record.modelSessions.push(id);
                if (payload.label) {
                  if (analysis) report(`正在${payload.label}`);
                  else showProgress(`正在${payload.label}`);
                }
                if (action !== 'analyze') await taskStore.write(record);
              }) : undefined;
              const runModel = invoke && analysis ? createAnalysisPacer(invoke, message => report(message), {
                maxCapacity: request.max_workers, onState: state => report(undefined, state),
              }) : invoke;
              record.result = action === 'evaluate'
                ? await evaluatePackage(request, record, controller.signal, runModel)
                : await configured(request, controller.signal, runModel, analysis ? report : undefined);
              record.status = 'completed';
              if (action === 'route' && record.result?.skills) await recordUsage('route_recommended', record.result.skills.map(skill => usagePick(item, skill)));
            } catch (error) {
              jobError = error;
              record.status = controller.signal.aborted ? 'killed' : 'failed';
              record.error = controller.signal.aborted ? '作业已取消。' : error.name === 'TimeoutError' && error.message === 'The operation was aborted due to timeout' ? `${actionNames[action]}执行超时，已完成的缓存与已有图谱保留。` : error.message;
            } finally {
              record.finishedAt = new Date().toISOString();
              if (analysis) {
                clearTimeout(timer);
                await saving;
                finishBuildProgress(record);
              }
              try { await taskStore.write(record); }
              finally {
                if (analysis) activeAnalysis.delete(record.id);
                try { release(); }
                finally { if (jobError) initialized.reject(jobError); }
              }
            }
            // Source versions are for handoff validation, not model output.
            // Keep large libraries from filling the native job output budget.
            let result = record.result;
            if (result?.source_versions) { const { source_versions, ...visible } = result; result = visible; }
            if (result?.drafts) result = { ...result, drafts: result.drafts.map(({ name, path, validation }) => ({ name, path, validation })) };
            const visibleRecord = { ...record, result };
            if (action === 'analyze') delete visibleRecord.modelSessions;
            return { status: record.status, detail: english ? englishText(record.error) : record.error, result: JSON.stringify(visibleRecord) };
          })();
          track(done);
          return { done, cancel: () => controller.abort() };
        },
      });
      handedOff = true;
      await initialized.promise;
      return { id, action, status: 'running' };
    } catch (error) { if (!handedOff) release(); throw error; }
  }
  async function publish(args, signal) {
    return publishDraft(async () => {
      const task = await taskStore.get(args.id);
      if (task.action !== 'create' || task.status !== 'completed') throw new Error('请选择已完成的创建作业。');
      const draft = task.result?.drafts?.find(item => item.name === args.name);
      if (!draft) throw new Error(task.resultError || '草稿不存在。');
      if (draft.previewId) return library.readDraft(draft.previewId, signal);
      const preview = await library.prepareLocal(draft.path, signal, undefined, { draft: true });
      draft.previewId = preview.previewId;
      await taskStore.write(task);
      return preview;
    });
  }
  async function editDraft(args, signal) {
    if (!(await readFeatures(library.home)).draftEditAndDerive) return null;
    return library.editDraft(args, signal);
  }
  async function reviewSample(execution, outputLocale = 'zh-CN') {
    let sample;
    try {
      sample = JSON.parse(await readFile(reviewSampleFile, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('还没有准备好的固定复核小样本。');
      throw error;
    }
    const item = await selected({ libraryId: sample.libraryId });
    const host = await hostModel.capture(execution);
    const offered = await hostModel.reasoningEfforts(host, execution.signal);
    if (!['high', 'off'].every(effort => offered.includes(effort))) {
      throw new Error('请在支持 High 和 Off 的 DSH 模型对话里运行小样本。');
    }
    const request = { action: 'review-sample', outputLocale, indexPath: item.indexPath, sample, _host_model: host.selection };
    const lock = pathKey(item.indexPath);
    execution.signal?.throwIfAborted();
    if (locks.has(lock)) throw new Error('该技能库已有建图或复核小样本作业在运行。');
    locks.add(lock);
    try {
      const id = ctx.jobs.start({ kind: 'skillnet-review-sample', label: outputLocale === 'en-US' ? 'SkillNet relationship review' : 'SkillNet 关系复核小样本', owner: execution.agent?.id,
        outputLimitBytes: 24 * 1024, run(job) {
          const controller = new AbortController();
          const done = (async () => {
            try {
              const results = {};
              for (const effort of ['high', 'off']) {
                const selection = { ...host, selection: { ...host.selection, reasoningEffort: effort } };
                let calls = 0;
                const showReview = text => job.updateProgress(effort.toUpperCase() + ' · ' + (outputLocale === 'en-US' ? englishText(text) : text));
                showReview('关系复核小样本');
                const invoke = createAnalysisPacer((payload, signal) => {
                  calls++;
                  return hostModel.invoke(selection, { ...payload, outputLocale }, signal, () => showReview(payload.label));
                }, showReview);
                const started = performance.now();
                const result = await run(request, controller.signal, invoke);
                const seconds = (performance.now() - started) / 1000;
                results[effort] = { ...result, calls, seconds: Math.round(seconds * 10) / 10,
                  pairsPerMinute: Math.round(result.completed * 600 / seconds) / 10 };
              }
              const signature = decision => {
                if (!decision) return 'unresolved';
                if (decision.outcome === 'none') return 'none';
                return decision.relations.map(edge => [edge.type, edge.source, edge.target].join(':')).sort().join(',');
              };
              const changed = results.high.pairs.flatMap((row, index) => {
                const high = signature(row.decision);
                const off = signature(results.off.pairs[index].decision);
                return high === off ? [] : [{ skills: row.skills, high, off }];
              });
              const directory = join(root, 'artifacts', job.id);
              await mkdir(directory, { recursive: true });
              const report = join(directory, 'comparison.json');
              await writeFile(report, JSON.stringify({ model: host.selection, sample, results, changed }, null, 2));
              const metrics = ({ completed, calls, seconds, pairsPerMinute }) => ({ completed, calls, seconds, pairsPerMinute });
              return { status: 'completed', result: JSON.stringify({ pairs: sample.pairs.length,
                high: metrics(results.high), off: metrics(results.off), changed, report }) };
            } catch (error) {
              return controller.signal.aborted ? { status: 'killed', detail: '复核小样本已取消。' } : { status: 'failed', detail: error.message };
            } finally {
              locks.delete(lock);
            }
          })();
          return { done, cancel: () => controller.abort() };
        },
      });
      return { id, status: 'running', pairs: sample.pairs.length };
    } catch (error) {
      locks.delete(lock);
      throw error;
    }
  }

  async function cancel(args) {
    const task = await getTask(args.id);
    if (!['running', 'stopping'].includes(task.status)) return task;
    await ctx.jobs.kill(task.id, task.owner, '已从 SkillNet 面板取消');
    return getTask(task.id);
  }
  return { start, cancel, tasks, getTask, latestEvaluation, publish, editDraft, reviewSample, captureRouteModel, prepare,
    busy: () => Boolean(running.size || locks.size || evaluationBatches.size) };
}
