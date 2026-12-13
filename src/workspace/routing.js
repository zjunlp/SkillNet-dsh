import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { exploreLibraries } from '../federated-route.js';
import { englishText } from '../localize.js';
import { readFeatures } from '../features.js';
import { unusedSince, usagePick } from '../usage-store.js';
import { readDirectSkillPackage, resolveSkillSource, skillSourcePath, skillCandidatePath } from '../cross-library.js';
import { matchesPath } from '../library-paths.js';
import { requiredText, routeLimit, vectorRouteIssue } from './requests.js';

const librarySummary = ({ id, name }) => ({ id, name });
const directLoadCodes = new Set(['native_missing', 'native_path_mismatch', 'installed_copy_unverified', 'installed_copy_stale']);
const pickOrigin = (skill, items) => skill.library ? items.find(item => item.id === skill.library.id) : items[0];
const displayLibrary = (name, english) => english && name === '我的技能库' ? 'My library' : name;
const directReference = (name, effectivePath, resourceDir, english) => english
  ? `${name} (read ${effectivePath} directly, resources in ${resourceDir})`
  : `${name}（直接读取 ${effectivePath}，资源目录 ${resourceDir}）`;
const loadingMessages = {
  scope_unavailable: '无法核验当前对话的技能作用域。',
  native_missing: '当前对话中找不到此技能的原生定义。',
  native_not_invocable: '此技能不允许这种调用。',
  native_path_mismatch: '当前对话命中的原生定义指向其他路径。',
  installed_copy_unverified: '个人库同名技能未绑定到此次所选的来源。',
  installed_copy_stale: '已安装副本与所选来源包版本不一致。',
  native_check_failed: '未能核验当前对话的原生定义。',
  native_load_failed: '原生技能工具未成功返回完整指令。',
  native_loaded_path_mismatch: '原生工具返回的资源目录与核验通过的包不一致。',
  source_unreadable: '无法读取所选技能包的 SKILL.md 文件，或文件超过大小限制。',
};

export function createWorkspaceRouting(ctx, { library, hostModel, connections, configuration, jobs, usageStore, taskStore, recordUsage }) {
  const { selected, workspaceState, inspectConnections, listLibraries, connectionIssue, conversationLibrary } = connections;
  const { configured, routingConfig } = configuration;
  const { captureRouteModel, prepare, getTask } = jobs;
  const recentRoutes = new WeakMap();
  const turnRoutes = new WeakMap();
  const activeRoutes = new WeakSet();
  async function routeContext(task, signal) {
    const item = await selected({ libraryId: task.libraryId });
    const current = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
    if (task.retrievalMode === 'model') {
      const versions = task.result.source_versions;
      if (!versions || Object.keys(versions).length !== current.source.skills.length || current.source.skills.some(skill =>
        typeof skill.source !== 'string' || versions[skill.id] !== createHash('sha256').update(skill.source).digest('hex'))) {
        throw new Error('技能库已改变，请重新运行路由。');
      }
    } else {
      const issue = vectorRouteIssue(current);
      if (issue) throw new Error(issue);
    }
    return { item, current };
  }
  async function localSkill(args, signal) {
    const item = await selected(args);
    const data = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
    const skill = data.source.skills.find(value => value.id === args.skillId);
    if (!skill) throw new Error('这个技能已不在当前库中，请刷新技能库。');
    return { item, skill };
  }
  async function localSkillPackage(args, signal) {
    const { item, skill } = await localSkill(args, signal);
    return { item, skill, expected: await skillSourcePath(item, skill) };
  }
  async function resolveDraftSkill({ item, skill, cwd, agent, signal, invocation, includeContent = false, allowCrossLibrary = true }) {
    signal?.throwIfAborted();
    const candidate = skillCandidatePath(item, skill);
    const expectedPath = await resolveSkillSource(item.sourcePath, candidate).catch(() => null);
    signal?.throwIfAborted();
    if (!expectedPath) return { ready: false, code: 'source_unreadable', expectedPath: candidate };
    const { entry, effectivePath, code } = await library.resolveRouteSkill({ libraryId: item.id, skillId: skill.id, name: skill.name,
      expectedPath, cwd, scope: agent, signal, invocation });
    const lookup = { expectedPath, entry };
    if (code === null) return { ...lookup, ready: true, loadMode: 'native', name: entry.name || skill.name,
      effectivePath, resourceDir: dirname(effectivePath) };
    if (!allowCrossLibrary || !directLoadCodes.has(code)) return { ...lookup, ready: false, code };
    const { code: sourceError, ...direct } = await readDirectSkillPackage({ expectedPath: candidate, libraryRoot: item.sourcePath,
      skillName: skill.name, libraryName: item.name, invocation, signal, includeContent });
    if (sourceError) return { ...lookup, ready: false, code: sourceError };
    return { ...lookup, ...direct, ready: true, name: skill.name };
  }
  async function skillValidation(args, signal) {
    if (!(await readFeatures(library.home)).profileScenariosAndValidation) return null;
    const { expected } = await localSkillPackage(args, signal);
    return configured({ action: 'validate', path: dirname(expected) }, signal);
  }
  async function previewLocal(args, signal) {
    if (!(await readFeatures(library.home)).chatToolViews) return null;
    const { item, skill, expected } = await localSkillPackage(args, signal);
    if (matchesPath(item.sourcePath, join(library.home, 'skills'))) throw new Error('该技能已在个人库。');
    return library.prepareLocal(dirname(expected), signal, { libraryId: item.id, skillId: skill.id });
  }
  const quickPick = (item, skill, reason) => ({ id: skill.id, name: skill.name,
    description: String(skill.description || '').slice(0, 250), libraryId: item.id, libraryName: item.name,
    ...(reason && { reason }) });
  async function quickSkills(args = {}, signal) {
    if (!(await readFeatures(library.home)).chatQuickEntries) return args.includeUnavailable ? { skills: [], unavailable: [] } : [];
    const state = await workspaceState();
    const personalPath = join(library.home, 'skills');
    const rank = item => matchesPath(item.sourcePath, state.lastPath) ? 0 : matchesPath(item.sourcePath, personalPath) ? 1 : 2;
    const ordered = [...state.libraries].sort((a, b) => rank(a) - rank(b));
    const connections = await inspectConnections(ordered);
    const unavailable = connections.filter(item => item.issue);
    const groups = await routeLibraryGroups(connections.filter(item => !item.issue), signal, unavailable);
    const skills = groups.flatMap(group => group.skills.map(skill => quickPick(group.item, skill)));
    return args.includeUnavailable ? { skills, unavailable } : skills;
  }
  async function quickMatch(args, signal) {
    if (!(await readFeatures(library.home)).chatQuickEntries) return null;
    if (args.confirmed !== true) throw new Error('请先确认使用当前对话的模型。');
    const query = requiredText(args.query, '任务', 10_000);
    const libraries = (await listLibraries()).filter(item => !item.issue);
    if (!libraries.length) return { skills: [] };
    const host = await captureRouteModel({ signal }, args.sessionId);
    let item = libraries[0];
    if (libraries.length > 1) {
      const groups = await routeLibraryGroups(libraries, signal);
      const choice = await exploreLibraries(groups, { query, k: 5, combine: false },
        (payload, modelSignal) => hostModel.invoke(host, { ...payload, outputLocale: args.outputLocale }, modelSignal), signal);
      item = libraries.find(library => library.id === choice.libraryId);
      if (!item) return { skills: [], reason: choice.reason };
    }
    const { request } = await prepare({ action: 'route', outputLocale: args.outputLocale, libraryId: item.id, query, k: 5, retrievalMode: 'auto' }, { signal }, host);
    const result = await configured(request, signal, (payload, modelSignal) => hostModel.invoke(host, { ...payload, outputLocale: args.outputLocale }, modelSignal));
    const { current } = await routeContext({ libraryId: item.id, retrievalMode: request.retrievalMode, result }, signal);
    const skills = result.skills.flatMap(value => {
      const skill = current.source.skills.find(skill => skill.id === value.skill_id);
      return skill ? [quickPick(item, skill, value.reason)] : [];
    });
    await recordUsage('route_recommended', skills.map(skill => usagePick(item, skill)));
    return { skills };
  }
  async function recordDraft(args, signal) {
    if (!(await readFeatures(library.home)).libraryUsageSummary) return null;
    if (!Array.isArray(args.skills) || args.skills.length > 20 || args.skills.some(skill => !skill?.libraryId || !skill.skillId)) {
      throw new Error('技能记录无效。');
    }
    const picks = [];
    for (const { libraryId, skillId } of args.skills) {
      try {
        const { item, skill } = await localSkillPackage({ libraryId, skillId }, signal);
        picks.push(usagePick(item, skill));
      } catch { signal?.throwIfAborted(); }
    }
    await recordUsage('draft_used', picks);
    return { recorded: picks.length };
  }
  async function usageSummary(args, signal) {
    if (!(await readFeatures(library.home)).libraryUsageSummary) return null;
    const item = await selected(args);
    const [data, usage, evaluated] = await Promise.all([
      configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal),
      usageStore.forLibrary(item.id, signal), taskStore.evaluationsBySkill(item.sourcePath, item.id),
    ]);
    const skills = data.source.skills;
    const live = new Map(skills.map(skill => [skill.id, skill]));
    const graphed = data.graph?.skills?.filter(skill => live.has(skill.skill_id)).length || 0;
    const frequent = skills.flatMap(skill => {
      const count = usage.get(skill.id)?.recent;
      return count ? [{ id: skill.id, name: skill.name, count }] : [];
    }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const unused = [];
    for (const skill of skills) {
      signal?.throwIfAborted();
      if (usage.has(skill.id)) continue;
      const path = await skillSourcePath(item, skill).catch(() => null);
      const installed = path && await stat(dirname(path)).catch(() => null);
      if (installed && unusedSince(usage.get(skill.id), installed.birthtimeMs)) unused.push({ id: skill.id, name: skill.name });
    }
    const pairs = (data.graph?.relations || []).flatMap((relation, index) => {
      const a = live.get(relation.source), b = live.get(relation.target);
      return relation.type === 'similar_to' && a && b ? [{ id: `relation-${index}`, source: a.name, target: b.name, explanation: relation.contexts?.[0]?.explanation }] : [];
    });
    return { total: skills.length, graphed, evaluated: skills.filter(skill => evaluated.has(skill.id)).length,
      recorded: usage.size > 0, frequent, unused, pairs };
  }
  async function composeDraft(args, signal) {
    if (!(await readFeatures(library.home)).graphComposeAndLocate) return null;
    const ids = args.skillIds;
    if (!Array.isArray(ids) || ids.length < 2 || ids.length > 5 || new Set(ids).size !== ids.length || ids.some(id => typeof id !== 'string')) {
      throw new Error('请选择 2 至 5 个不同的技能。');
    }
    const item = await selected(args);
    const current = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
    const agent = await hostModel.agentFor(args.sessionId, signal);
    const cwd = await ctx.workingDirectory.ensure(agent, signal);
    const references = [];
    for (const id of ids) {
      const skill = current.source.skills.find(value => value.id === id);
      if (!skill) throw new Error('技能列表已更新，请重新选择。');
      const resolved = await resolveDraftSkill({ item, skill, cwd, agent, signal, invocation: 'userInvocable' });
      if (!resolved.ready) {
        const { code, entry } = resolved;
        return { ready: false, code, message: `技能「${skill.name}」：${loadingMessages[code] || loadingMessages.native_check_failed}`,
          ...(entry?.path && { actualPath: entry.path }) };
      }
      references.push(resolved);
    }
    signal?.throwIfAborted();
    const scenario = typeof args.scenario === 'string' ? args.scenario.trim().slice(0, 1000) : '';
    const hasDirect = references.some(reference => reference.loadMode === 'direct');
    // Native slash references start at the beginning of a line so DSH can recognize them.
    const english = args.outputLocale === 'en-US';
    const lines = hasDirect ? references.map(({ name, loadMode, effectivePath, resourceDir }) => loadMode === 'native'
      ? '/' + name : '- ' + directReference(name, effectivePath, resourceDir, english)) : [references.map(({ name }) => '/' + name).join(' ')];
    const guide = english
      ? (hasDirect ? 'Read the skill instructions at the paths above, then use the skills in the listed order.' : 'Use these skills in the listed order.')
      : hasDirect ? '请直接读取标注了路径的技能说明，再按上述顺序使用这些技能。' : '请按上述顺序使用这些技能。';
    return { ready: true, sessionId: agent.id, usage: ids.map(id => usagePick(item, current.source.skills.find(skill => skill.id === id))),
      prompt: [...lines, guide + (scenario ? (english ? ` Scenario: ${scenario}` : `衔接场景：${scenario}`) : '')].join('\n') };
  }
  async function routePick(item, skill, local) {
    // Keep the selection visible if its source disappeared or failed containment before preflight.
    const path = await skillSourcePath(item, local).catch(() => skillCandidatePath(item, local));
    return { ...skill, name: local.name, path: dirname(path) };
  }
  async function routePicks(item, current, picks) {
    return Promise.all(picks.map(skill => {
      const local = current.source.skills.find(value => value.id === skill.skill_id);
      if (!local) throw new Error('路由结果已过期，请重新运行。');
      return routePick(item, skill, local);
    }));
  }
  function currentUserMessage(agent) {
    return ctx.sessions?.get(agent.id)?.deriveMessages().findLast(message =>
      message.role === 'user' && message.source?.kind === 'user');
  }
  function routeCache(agent, messageId) {
    if (!messageId) return new Map();
    if (turnRoutes.get(agent)?.messageId !== messageId) turnRoutes.set(agent, { messageId, entries: new Map() });
    return turnRoutes.get(agent).entries;
  }
  function reuseRoute(agent, entry) {
    if (entry.pending) recentRoutes.set(agent, entry.pending);
    else recentRoutes.delete(agent);
    return { ...entry.response, reused: true };
  }
  async function finishRoute(agent, signal, messageId, items, response, cache, keys) {
    const result = await rememberRoute(agent, signal, messageId, items, response);
    if (result.loaded.length) await recordUsage('route_loaded', result.loaded.map(skill => usagePick(result.library, skill)));
    else if (result.skills.length) await recordUsage('route_recommended', result.skills.map(skill => usagePick(result.library, skill)));
    if (result.skills.length) {
      const entry = { response: result, pending: recentRoutes.get(agent) };
      for (const key of keys) cache.set(key, entry);
    }
    return result;
  }
  const versionWarning = '无法保留来源包版本，使用这些技能前需要重新路由。';
  async function inConversation(execution, outputLocale, operation) {
    const { enabled } = await routingConfig();
    if (!enabled) throw new Error('自动路由已关闭，如需使用请在 SkillNet 面板开启。');
    const { agent, signal } = execution || {};
    if (!agent) throw new Error('请在当前 DSH 对话中调用技能路由。');
    signal.throwIfAborted();
    if (activeRoutes.has(agent)) throw new Error('当前对话已有技能路由正在处理，请等它结束。');
    activeRoutes.add(agent);
    try {
      const response = await operation(agent, signal);
      if (outputLocale !== 'en-US') return response;
      // Localize the tool's guidance on read. A cached selection may be reused in another language.
      const next = response.next.endsWith(versionWarning)
        ? englishText(response.next.slice(0, -versionWarning.length)) + englishText(versionWarning)
        : englishText(response.next);
      return { ...response, next, blocked: response.blocked.map(issue => ({ ...issue, message: englishText(issue.message) })) };
    } finally { activeRoutes.delete(agent); }
  }
  function routeLoadIssue(skill, code, actualPath) {
    return { skillId: skill.skill_id, name: skill.name, code, message: loadingMessages[code] || loadingMessages.native_check_failed,
      canInstallToPersonal: code === 'native_missing' && !matchesPath(dirname(skill.path), join(library.home, 'skills')),
      expectedPath: join(skill.path, 'SKILL.md'), ...(skill.library && { library: skill.library }),
      ...(actualPath ? { actualPath } : {}) };
  }
  function loadResult(status, loadStage, loaded = [], blocked = [], unattemptedSkillIds = []) {
    return { status, loadStage, loaded, loadedSkillIds: loaded.map(skill => skill.skillId), blocked, unattemptedSkillIds };
  }
  async function loadRouteSkills(items, picks, agent, signal) {
    let cwd;
    try { cwd = await ctx.workingDirectory.ensure(agent, signal); }
    catch {
      signal.throwIfAborted();
      return loadResult('blocked', 'preflight', [], picks.map(skill => routeLoadIssue(skill, 'scope_unavailable')));
    }
    const planned = [], blocked = [];
    for (const skill of picks) {
      signal.throwIfAborted();
      try {
        const item = pickOrigin(skill, items);
        if (!item) throw new Error('Skill source library is unavailable.');
        const resolved = await resolveDraftSkill({ item, skill: { ...skill, id: skill.skill_id }, cwd, agent, signal,
          invocation: 'modelInvocable', includeContent: true });
        if (!resolved.ready) blocked.push(routeLoadIssue(skill, resolved.code, resolved.entry?.path));
        else planned.push({ skill, item, resolved });
      } catch {
        signal.throwIfAborted();
        blocked.push(routeLoadIssue(skill, 'native_check_failed'));
      }
    }
    if (blocked.length) return loadResult('blocked', 'preflight', [], blocked, planned.map(({ skill }) => skill.skill_id));
    const loaded = [];
    for (const { skill, item, resolved } of planned) {
      signal.throwIfAborted();
      const { effectivePath, resourceDir, loadMode, name } = resolved;
      const metadata = { skillId: skill.skill_id, name: skill.name, effectivePath, resourceDir, loadMode, library: librarySummary(item) };
      if (loadMode === 'direct') {
        loaded.push({ ...metadata, content: resolved.content });
        continue;
      }
      let reply;
      try {
        const batch = await ctx.tools.execute({ calls: [{ type: 'tool-call', id: randomUUID(), name: 'skill', arguments: JSON.stringify({ name }) }], agent, signal });
        reply = batch.results[0]?.result;
      } catch { signal.throwIfAborted(); }
      signal.throwIfAborted();
      let code;
      if (!reply || reply.isError || reply.value?.name !== name || !reply.value.content || !reply.content?.length) code = 'native_load_failed';
      const base = reply?.value?.resourceBase;
      const actualPath = base?.kind === 'directory' && typeof base.path === 'string' ? base.path : undefined;
      if (!code && !matchesPath(actualPath, resourceDir)) code = 'native_loaded_path_mismatch';
      if (code) {
        const unattempted = picks.slice(loaded.length + 1).map(value => value.skill_id);
        return loadResult(loaded.length ? 'partial' : 'blocked', 'invocation', loaded,
          [routeLoadIssue(skill, code, actualPath ? join(actualPath, 'SKILL.md') : undefined)], unattempted);
      }
      loaded.push({ ...metadata, content: reply.content });
    }
    return loadResult('loaded', 'invocation', loaded);
  }
  function routeResponse(item, request, skills, usage, loading) {
    const next = {
      no_match: '未找到适合的技能。继续处理原任务，无需自动安装或重复路由。',
      recommended: '名单已选定。直接向用户交付名单和理由，本轮不要再调用路由。用户在新消息要求执行时，可继续使用本次选择。',
      loaded: '技能指令已加载。请按指令与对应资源目录执行原任务，无需再次调用原生 skill 工具或为相同范围路由。',
      blocked: '简要说明选中的技能、哪些未能加载以及原因。仅在可以安装时提示安装。本轮不要再路由。无需展示内部编号或路径。',
      partial: '简要说明哪些技能已加载、哪些还需要处理，再请用户在本对话说「继续」。本轮不要再路由。无需展示内部编号或路径。',
    }[loading.status];
    return { library: item ? librarySummary(item) : null, query: request.query, retrievalMode: request.retrievalMode,
      ...(request.libraryScope && { libraryScope: request.libraryScope }),
      ...(request.libraries && { libraries: request.libraries }),
      ...(request.libraryReason && { libraryReason: request.libraryReason }),
      skills: skills.map(skill => {
        const source = skill.library ?? item;
        return { ...skill, libraryId: source?.id, libraryName: source?.name, sourcePath: skill.path };
      }), ...(usage !== undefined && { usage }), ...loading, next };
  }
  async function packageVersions(items, skills, signal) {
    return Promise.all(skills.map(async skill => {
      const path = await skillSourcePath(pickOrigin(skill, items), skill);
      return library.sourcePackageVersion(path, signal);
    }));
  }
  async function rememberRoute(agent, signal, messageId, items, response) {
    recentRoutes.delete(agent);
    if (!messageId || !['recommended', 'blocked', 'partial'].includes(response.status)) return response;
    let versions;
    try { versions = await packageVersions(items, response.skills, signal); }
    catch {
      signal.throwIfAborted();
      return { ...response, next: response.next + ' ' + versionWarning };
    }
    signal.throwIfAborted();
    const resumeId = randomUUID();
    const origins = new Map(items.map(item => [item.id, item.sourcePath]));
    const { library, libraryScope, libraries, libraryReason, query, retrievalMode, skills } = response;
    recentRoutes.set(agent, { resumeId, messageId, origins, library, libraryScope, libraries, libraryReason,
      query, retrievalMode, skills, versions });
    return { ...response, resumeId };
  }
  function libraryClarification(agent, query, { libraries, reason, libraryReason }) {
    recentRoutes.delete(agent);
    return { ...loadResult('needs_library', null), query, library: null, retrievalMode: null, skills: [], reason,
      libraries: libraries.map(({ id, name, sourcePath }) => ({ id, name, sourcePath })),
      ...(libraryReason && { libraryReason }),
      next: '请用自然语言向用户确认要用的技能库。同名库可按需用路径区分。回复后等用户的新消息，再运行路由。' };
  }
  async function routeLibraryGroups(items, signal, unavailable) {
    const groups = [];
    for (const connection of items) {
      signal.throwIfAborted();
      try {
        const item = unavailable ? connection : await selected({ libraryId: connection.id });
        const { source } = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
        groups.push({ item, skills: source.skills });
      } catch (error) {
        const issue = unavailable && !signal.aborted && await connectionIssue(connection);
        if (!issue) throw error;
        unavailable.push({ ...connection, issue });
      }
    }
    return groups;
  }
  async function getCrossLibraries(args, signal) {
    const libraries = await listLibraries();
    if (args.libraryId !== undefined || args.libraryName !== undefined) {
      return { libraries, reason: 'conflicting_library_scope' };
    }
    let selectedLibraries = libraries.filter(item => !item.issue);
    if (args.libraryNames !== undefined) {
      if (!Array.isArray(args.libraryNames) || args.libraryNames.length > libraries.length) {
        return { libraries, reason: 'cross_library_members_required' };
      }
      const items = new Map();
      for (const libraryName of args.libraryNames) {
        const resolution = await conversationLibrary({ libraryName }, signal);
        if (!resolution.item) return resolution;
        if (resolution.item.issue) throw new Error(resolution.item.name + '：' + resolution.item.issue + '。请重新连接。');
        items.set(resolution.item.id, resolution.item);
      }
      selectedLibraries = [...items.values()];
    }
    return selectedLibraries.length >= 2 ? { items: selectedLibraries } : { libraries, reason: 'cross_library_members_required' };
  }
  async function routeCombined(args, query, execution, agent, signal, message, cache) {
    const resolution = await getCrossLibraries(args, signal);
    if (!resolution.items) return libraryClarification(agent, query, resolution);
    if (args.retrievalMode === 'vector') throw new Error('跨库匹配从各库当前源码选择，请使用自动或仅使用模型。');
    const { items } = resolution;
    const key = 'combine:' + items.map(item => item.id).sort().join(',');
    if (cache.has(key)) return reuseRoute(agent, cache.get(key));
    const host = await captureRouteModel(execution);
    const groups = await routeLibraryGroups(items, signal);
    const k = routeLimit(args.k, message);
    const combined = await exploreLibraries(groups, { query, k, combine: true },
      (payload, modelSignal) => hostModel.invoke(host, { ...payload, outputLocale: args.outputLocale }, modelSignal), signal);
    if (combined.narrow) return libraryClarification(agent, query, {
      libraries: items, reason: 'cross_library_scope_too_large', libraryReason: combined.reason,
    });
    const picked = new Map();
    const picks = [];
    for (const { item, skill, reason } of combined.picks) {
      if (!picked.has(item.id)) {
        const [group] = await routeLibraryGroups([item], signal);
        if (!matchesPath(group.item.sourcePath, item.sourcePath)) throw new Error('技能库路径已改变，请重新路由。');
        picked.set(item.id, group);
      }
      const current = picked.get(item.id).skills.find(value => value.id === skill.id);
      if (!current || current.source !== skill.source) throw new Error('已选技能源码已改变，请重新路由。');
      picks.push(await routePick(item, { skill_id: current.id, reason, library: librarySummary(item) }, current));
    }
    const request = { query, retrievalMode: 'model', libraryScope: 'combine', libraries: items.map(librarySummary) };
    signal.throwIfAborted();
    const loading = !picks.length ? loadResult('no_match', null) : args.loadSkills === false
      ? loadResult('recommended', null) : await loadRouteSkills(items, picks, agent, signal);
    return finishRoute(agent, signal, message?.id, items, routeResponse(null, request, picks, undefined, loading), cache, [key]);
  }
  async function routeConversation(args, execution) {
    return inConversation(execution, args.outputLocale, async (agent, signal) => {
      const query = requiredText(args.query, '任务');
      const message = currentUserMessage(agent);
      const cache = routeCache(agent, message?.id);
      if (cache.has('clarification')) return reuseRoute(agent, cache.get('clarification'));
      if (args.libraryScope === 'combine') return routeCombined(args, query, execution, agent, signal, message, cache);
      if (args.libraryNames !== undefined) throw new Error('指定参与库列表时，请使用跨库匹配。');
      let resolved = await conversationLibrary(args, signal);
      let choice, capturedHost;
      if (resolved.reason === 'library_required') {
        if (cache.has('auto')) return reuseRoute(agent, cache.get('auto'));
        capturedHost = await captureRouteModel(execution);
        const groups = await routeLibraryGroups(resolved.libraries, signal);
        choice = await exploreLibraries(groups, { query, combine: false },
          (payload, modelSignal) => hostModel.invoke(capturedHost, { ...payload, outputLocale: args.outputLocale }, modelSignal), signal);
        if (choice.libraryId) resolved = await conversationLibrary({ libraryId: choice.libraryId }, signal);
        else resolved = { ...resolved, reason: 'uncertain_library', libraryReason: choice.reason };
      }
      signal.throwIfAborted();
      if (!resolved.item) {
        const result = libraryClarification(agent, query, resolved);
        if (resolved.reason === 'uncertain_library') cache.set('clarification', { response: result });
        return result;
      }
      const key = 'library:' + resolved.item.id;
      if (cache.has(key)) {
        if (choice) cache.set('auto', cache.get(key));
        return reuseRoute(agent, cache.get(key));
      }
      const k = routeLimit(args.k, message);
      const { item, request, host } = await prepare({ ...args, action: 'route', query, k, libraryId: resolved.item.id, retrievalMode: args.retrievalMode ?? 'auto' }, execution, capturedHost);
      const result = await configured(request, signal, (payload, modelSignal) => hostModel.invoke(host, { ...payload, outputLocale: args.outputLocale }, modelSignal));
      const { current } = await routeContext({ libraryId: item.id, retrievalMode: request.retrievalMode, result }, signal);
      const picks = await routePicks(item, current, result.skills);
      signal.throwIfAborted();
      let loading;
      if (!picks.length) loading = loadResult('no_match', null);
      else if (args.loadSkills === false) loading = loadResult('recommended', null);
      else loading = await loadRouteSkills([item], picks, agent, signal);
      const context = choice ? { ...request, libraryScope: 'auto', libraryReason: choice.reason } : request;
      return finishRoute(agent, signal, message?.id, [item], routeResponse(item, context, picks, result.usage, loading), cache, choice ? [key, 'auto'] : [key]);
    });
  }
  async function continueConversationRoute(args, execution) {
    return inConversation(execution, args.outputLocale, async (agent, signal) => {
      const pending = recentRoutes.get(agent);
      if (!pending || pending.resumeId !== args.resumeId) throw new Error('当前对话没有这份可继续的选择结果，请重新路由。');
      const messageId = currentUserMessage(agent)?.id;
      if (!messageId || messageId === pending.messageId) throw new Error('请等用户在本对话明确要求继续，再加载选中的技能。');
      pending.messageId = messageId;
      const current = new Map();
      const picks = [];
      let versions;
      try {
        for (const skill of pending.skills) {
          const id = skill.library?.id ?? pending.library.id;
          if (!current.has(id)) {
            const item = await selected({ libraryId: id });
            if (!matchesPath(item.sourcePath, pending.origins.get(id))) throw new Error('技能库路径已改变。');
            const data = await configured({ action: 'local-library', sourcePath: item.sourcePath, indexPath: item.indexPath }, signal);
            current.set(id, { item, data });
          }
          const { item, data } = current.get(id);
          picks.push(...await routePicks(item, data, [skill]));
        }
        versions = await packageVersions([...current.values()].map(({ item }) => item), picks, signal);
      } catch (error) {
        signal.throwIfAborted();
        recentRoutes.delete(agent);
        throw new Error('无法确认上次选择的技能来源，请重新路由。', { cause: error });
      }
      if (versions.some((version, i) => version !== pending.versions[i] || !matchesPath(picks[i].path, pending.skills[i].path))) {
        recentRoutes.delete(agent);
        throw new Error('上次选择的技能包已变化，请重新路由。');
      }
      const loading = await loadRouteSkills([...current.values()].map(({ item }) => item), picks, agent, signal);
      const result = routeResponse(pending.library, pending, picks, undefined, loading);
      if (loading.loaded.length) await recordUsage('route_loaded', loading.loaded.map(skill => usagePick(pending.library, skill)));
      if (loading.status === 'loaded') { recentRoutes.delete(agent); return result; }
      return { ...result, resumeId: pending.resumeId };
    });
  }
  async function useRoute(args, signal) {
    const { ready, ...handoff } = await prepareRouteHandoff(args, signal);
    if (!ready) return { accepted: false, ...handoff };
    return hostModel.use({ query: handoff.query, skills: handoff.skills }, handoff.sessionId, signal, args.outputLocale);
  }
  async function routeDraft(args, signal) {
    if (typeof args.sessionId !== 'string' || !args.sessionId.trim()) throw new Error('请先选择要使用的 DSH 对话。');
    const handoff = await prepareRouteHandoff(args, signal);
    if (!handoff.ready) return handoff;
    const hasDirect = handoff.skills.some(skill => skill.loadMode === 'direct');
    const english = args.outputLocale === 'en-US';
    const references = handoff.skills.map(skill => '- ' + (skill.loadMode === 'direct'
      ? directReference(skill.name, skill.skillPath, skill.path, english)
      : english ? `${skill.name} (active directory: ${skill.path})` : `${skill.name}（生效目录 ${skill.path}）`));
    const prompt = [
      english ? `Use the skills selected from "${displayLibrary(handoff.libraryName, true)}". ${hasDirect ? 'Read the files marked for direct use. ' : ''}Load native skills with the skill tool and verify their directories before starting the task.`
      : hasDirect ? `请使用工作台从「${handoff.libraryName}」选出的技能。直接读取标注了说明文件和资源目录的技能，通过原生 skill 工具加载其余技能，再继续任务。`
        : `请先加载工作台从「${handoff.libraryName}」为下列任务选出的技能，核对各技能的生效目录，再继续任务。`,
      ...references,
      '',
      handoff.query,
    ].join('\n');
    return { ready: true, sessionId: handoff.sessionId, prompt, usage: handoff.skills.map(skill => usagePick({ id: handoff.libraryId }, skill)) };
  }
  async function installPreview(item, local, expected, code, signal) {
    if (matchesPath(item.sourcePath, join(library.home, 'skills')) || !['native_missing', 'native_path_mismatch'].includes(code)) return;
    return library.prepareLocal(dirname(expected), signal, { libraryId: item.id, skillId: local.id });
  }
  async function skillInConversation(args, signal) {
    const { item, skill } = await localSkill(args, signal);
    const agent = await hostModel.agentFor(args.sessionId, signal);
    const cwd = await ctx.workingDirectory.ensure(agent, signal);
    return { item, skill, agent, cwd, signal };
  }
  async function skillStatus(args, signal) {
    const lookup = await skillInConversation(args, signal);
    const user = await resolveDraftSkill({ ...lookup, invocation: 'userInvocable' });
    const model = await resolveDraftSkill({ ...lookup, invocation: 'modelInvocable' });
    const { ready, entry, expectedPath, effectivePath, resourceDir, loadMode, code } = user.ready ? user : model;
    signal?.throwIfAborted();
    return { status: ready ? 'available' : 'unavailable', sourcePath: lookup.item.sourcePath, expectedPath,
      modelInvocable: model.ready, userInvocable: user.ready,
      ...(entry?.path ? { actualPath: entry.path } : {}), ...(effectivePath ? { effectivePath } : {}),
      ...(ready && { loadMode, resourceDir }), ...(loadMode === 'direct' && { crossLibrary: true, libraryName: lookup.item.name }),
      ...(code ? { code, message: loadingMessages[code] || loadingMessages.native_check_failed } : {}) };
  }
  async function useSkill(args, signal) {
    const lookup = await skillInConversation(args, signal);
    const { item, skill, agent } = lookup;
    const { ready, entry, expectedPath, effectivePath, resourceDir, name, loadMode, policy, code } = await resolveDraftSkill({
      ...lookup, invocation: 'userInvocable', allowCrossLibrary: args.allowCrossLibrary !== false,
    });
    if (!ready) {
      const preview = args.preview === false ? undefined : await installPreview(item, skill, expectedPath, code, signal);
      return { ready: false, code, message: loadingMessages[code] || loadingMessages.native_check_failed,
        ...(entry?.path ? { actualPath: entry.path } : {}), ...(preview ? { preview } : {}) };
    }
    signal?.throwIfAborted();
    const direct = loadMode === 'direct';
    const reference = !direct ? `/${name} ` : args.outputLocale === 'en-US'
      ? `Read and use the local skill "${name}" in "${displayLibrary(item.name, true)}" (instructions: ${effectivePath}, resources: ${resourceDir}): `
      : `请直接读取并使用「${item.name}」技能库中的本地技能「${name}」（说明文件：${effectivePath}，资源目录：${resourceDir}）：`;
    return { ready: true, sessionId: agent.id, reference, loadMode, ...(direct && { crossLibrary: true }), usage: [usagePick(item, skill)],
      skill: { name: skill.name, path: effectivePath, userInvocable: true,
        modelInvocable: direct && !entry ? policy.modelInvocable : (!direct || policy.modelInvocable) && entry.invocation?.modelInvocable === true } };
  }
  async function prepareRouteHandoff(args, signal) {
    const task = await getTask(args.id);
    if (task.action !== 'route' || task.status !== 'completed' || !task.result?.skills?.length) throw new Error('请选择已有技能结果的已完成路由。');
    const { item, current } = await routeContext(task, signal);
    const agent = await hostModel.agentFor(args.sessionId || task.sessionId, signal);
    const cwd = await ctx.workingDirectory.ensure(agent, signal);
    const skills = [];
    for (const skill of task.result.skills) {
      const local = current.source.skills.find(item => item.id === skill.skill_id);
      if (!local) throw new Error('路由结果已过期，请重新运行。');
      const { ready, entry, effectivePath, resourceDir, loadMode, code } = await resolveDraftSkill({
        item, skill: local, cwd, agent, signal, invocation: 'modelInvocable',
      });
      if (!ready) {
        return { ready: false, code, skillId: local.id, sourcePath: item.sourcePath,
          message: `技能「${local.name}」：${loadingMessages[code] || loadingMessages.native_check_failed}`,
          ...(entry?.path ? { actualPath: entry.path } : {}) };
      }
      skills.push({ ...skill, name: local.name, path: resourceDir, loadMode, skillPath: effectivePath });
    }
    signal?.throwIfAborted();
    return { ready: true, sessionId: agent.id, libraryId: item.id, libraryName: item.name, query: task.query, skills };
  }

  return {
    routeConversation, continueConversationRoute, useRoute, routeDraft, useSkill, skillStatus, skillValidation,
    previewLocal, composeDraft, quickSkills, quickMatch, recordDraft, usageSummary,
  };
}
