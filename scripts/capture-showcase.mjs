import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { access, copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { captureReadme, publishReadme, switchLanguage } from './showcase-scenes.mjs';
import { createTaskStore } from '../src/task-store.js';

const script = fileURLToPath(import.meta.url);
const root = resolve(dirname(script), '..');
const review = join(root, '.dev');
if (process.argv.includes('--showcase')) {
  await publishReadme(root, async args => {
    await new Promise((done, reject) => {
      const child = spawn(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
      child.once('error', reject);
      child.once('exit', code => code === 0 ? done() : reject(new Error('Showcase run ' + args.join(' ') + ' failed: ' + code)));
    });
  });
  process.exit(0);
}
// --readme=en or --readme=zh stages one set for inspection without changing docs/.
const language = process.argv.find(arg => arg.startsWith('--readme='))?.split('=')[1];
assert.ok(!language || ['en', 'zh'].includes(language));
const sample = (zh, en) => language === 'en' ? en : zh;
const wave = Number(process.argv.find(arg => arg.startsWith('--wave='))?.split('=')[1] || (language ? 3 : 1));
assert.ok([1, 2, 3, 4].includes(wave));
const runtimeMissing = wave === 4 && process.argv.includes('--runtime-missing');
if (language) assert.ok(wave === 3 || runtimeMissing, 'Use the default sample library or --wave=4 --runtime-missing.');
const embeddingReview = process.argv.includes('--embedding-setup');
const legacyGraph = embeddingReview && process.argv.includes('--legacy-graph');
const reviewScenarios = ['skill-actions', 'graph-and-discovery', 'chat-and-drafts', 'setup-and-language'];
const output = language ? join(review, 'showcase', language) : embeddingReview ? join(review, 'embedding-review', legacyGraph ? 'legacy' : 'fresh')
  : join(review, process.argv.includes('--archive') ? 'showcase' : 'review', reviewScenarios[wave - 1]);
const profileRoot = join(review, 'profiles');
await mkdir(profileRoot, { recursive: true });
const home = await mkdtemp(join(profileRoot, `skillnet-${reviewScenarios[wave - 1]}-`));
const profile = join(home, 'profiles/desktop');
const plugin = runtimeMissing ? join(home, 'plugin') : root;
const installation = process.env.SKILLNET_DSH_INSTALLATION || join(homedir(), 'AppData/Local/Programs/DeepSeek Harness');
const runtime = join(installation, 'resources/app.asar/dsh');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/API[_-]?KEY|TOKEN|PROXY|SECRET|PASSWORD|CREDENTIAL|^DSH_|^SKILLNET_/i.test(key)));
const pkg = { name: 'skillnet-dsh-review', private: true,
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'skillnet-dsh'] } },
  dependencies: { 'skillnet-dsh': 'link:' + plugin.replaceAll('\\', '/') } };
const workbenchOnly = process.argv.includes('--workbench-only');
const moduleFlags = wave === 1 ? ['m1', 'm2', 'm3', 'm4'] : wave === 2 ? ['m5', 'm6', 'm7'] :
  wave === 3 ? ['m8', 'm9', 'm10', 'm11', 'm12'] : ['m13', 'm14'];
const singleFlag = process.argv.find(arg => arg.startsWith('--disable='))?.split('=')[1];
assert.ok(!singleFlag || moduleFlags.includes(singleFlag), `Feature does not belong to Wave ${wave}`);
const disabledFlags = singleFlag ? [singleFlag] : process.argv.includes('--disabled') ? moduleFlags : [];
const off = flag => disabledFlags.includes(flag);
const reportName = language ? 'capture' : singleFlag ? `${singleFlag}-off` : disabledFlags.length ? 'disabled' : 'enabled';
const captures = [];
const failures = [];
const failedResponses = [];
let child, browser, page, exposedPlugin, exited = false, stage = 'profile';
const hostNotes = [];
const originURL = 'https://github.com/example/reports/tree/main/weekly-notes';
const installed = { id: 'fixture-installed', name: 'weekly-notes', scope: 'user', state: 'installed', exists: true, url: originURL,
  path: 'D:/example/skills/weekly-notes', installedAt: '2026-11-15T00:00:00Z' };
const oldSource = sample(
  '---\nname: weekly-notes\ndescription: 整理每周记录。\n---\n# 周报汇总\n\n1. 核对输入和日期。\n2. 将日报逐条合并。\n3. 输出周报初稿。',
  '---\nname: weekly-notes\ndescription: Organize weekly updates.\n---\n# Weekly summary\n\n1. Check the source files and dates.\n2. Group daily updates by team.\n3. Draft the weekly report.',
);

const draftSkillName = wave >= 3 && !language ? 'weekly-draft' : 'weekly-notes';
const routeFixture = { id: 'fixture-matching', status: 'completed', action: 'route', query: '检查并整理周报。', result: {
  skills: [{ skill_id: 'report-check', name: 'report-check', reason: '检查报表字段。' }, { skill_id: 'weekly-notes', name: 'weekly-notes', reason: '整理周报。' }],
} };
let definedRoute = false;
let showcaseBuildMode = null;
let embeddingServer, embeddingUrl, embeddingVerified = false, savedEmbedding, graphStarts = 0, configuredReads = 0;
let staleEmbedding = false, recoveredStaleEmbedding = false;
const embeddingKey = embeddingReview ? randomUUID() : undefined;
const setupDownload = 'Downloading deepseek_harness_runtime_bin-0.2.3a3-py3-none-win_amd64.whl';
let setupStatus;
let setupPolls = 0;
let setupAttempts = 0;
const descriptions = [
  sample('按部门整理周报，列出需要复核的记录。', 'Summarize weekly updates by team and flag items for review.'),
  sample('合并每周记录，生成月度报告。', 'Combine weekly updates into a monthly report.'),
  sample('检查季度报表中的缺失值和异常波动。', 'Check quarterly reports for missing values and unusual changes.'),
  sample('按日期和部门建立报表索引。', 'Index reports by date and department.'),
  sample('将分析图表导出为 SVG 文件。', 'Export charts as SVG files.'),
  sample('核对 CSV 文件的表头、日期和行数。', 'Check CSV headers, dates and row counts.'),
  sample('根据研究笔记起草论文提纲。', 'Turn research notes into a paper outline.'),
];
const discovered = Array.from({ length: language ? 6 : 7 }, (_, index) => {
  const repos = ['reports', 'reports', 'reports', 'reports', 'figures', 'analysis', 'documents'];
  const names = ['weekly-notes', 'monthly-notes', 'quarterly-notes', 'report-index', 'vector-figures', 'csv-review', 'paper-outline'];
  const url = `https://github.com/example/${repos[index]}/tree/main/${names[index]}`;
  return { skill_url: url, skill_name: names[index], repo_name: `example/${repos[index]}`, category: index > 3 ? 'Research' : 'Productivity',
    stars: index > 3 ? 1200 : 372974, skill_description: descriptions[index],
    evaluation: { safety: { level: 'Good', reason: sample('步骤和输入清晰。', 'The steps and inputs are clear.') }, completeness: { level: 'Average', reason: sample('缺少示例。', 'Examples are missing.') }, maintainability: { level: 'Poor', reason: sample('依赖约束未记录。', 'Dependency versions are missing.') } } };
});

async function save(file, value) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, value);
}
async function browserDriver() {
  const binary = process.env.SKILLNET_CHROMIUM;
  const available = path => access(path).then(() => true, () => false);
  const load = async entry => {
    const driver = await import(entry).catch(() => null);
    if (!driver) return null;
    if (binary) return { ...driver, executablePath: binary };
    const chromium = driver.chromium.executablePath();
    const registry = dirname(dirname(chromium));
    const revision = basename(registry).match(/^chromium-(\d+)$/)?.[1];
    const shell = revision && join(dirname(registry), 'chromium_headless_shell-' + revision, 'chrome-headless-shell-win64/chrome-headless-shell.exe');
    if (shell && await available(shell)) return { ...driver, executablePath: shell };
    if (await available(chromium)) return { ...driver, executablePath: chromium };
    return null;
  };
  if (process.env.SKILLNET_PLAYWRIGHT) {
    const installed = await load(pathToFileURL(process.env.SKILLNET_PLAYWRIGHT));
    if (installed) return installed;
  }
  for (const name of ['playwright', 'playwright-core']) {
    const installed = await load(name);
    if (installed) return installed;
  }
  const cache = join(homedir(), 'AppData/Local/npm-cache/_npx');
  const installs = await readdir(cache).catch(() => []);
  for (const id of installs) {
    const entry = join(cache, id, 'node_modules/playwright-core/index.mjs');
    if (await available(entry)) {
      const installed = await load(pathToFileURL(entry));
      if (installed) return installed;
    }
  }
  throw new Error('Install Playwright and Chromium, or set SKILLNET_PLAYWRIGHT and SKILLNET_CHROMIUM.');
}
async function seed() {
  if (runtimeMissing) {
    await mkdir(plugin);
    for (const name of ['package.json', 'requirements.txt', 'cordis.patch.yml', 'src', 'python', 'locale']) {
      await cp(join(root, name), join(plugin, name), { recursive: true });
    }
  }
  await save(join(profile, 'package.json'), JSON.stringify(pkg));
  await save(join(profile, 'cordis.yml'), '[]\n');
  const example = join(home, 'example-project');
  await mkdir(example, { recursive: true });
  const seedPath = join(profile, 'review-model.mjs');
  await copyFile(join(root, 'scripts/showcase-fixture.mjs'), seedPath);
  await save(join(profile, 'cordis.patch.yml'), `- id: agent-default-model
  config:
    provider: skillnet-review
    model: ${sample('示例模型', 'Demo model')}
- insert:
    - id: skillnet-review-model
      name: ${JSON.stringify(seedPath.replaceAll('\\', '/'))}
`);
  await symlink(plugin, join(await mkdir(join(profile, 'node_modules'), { recursive: true }), 'skillnet-dsh'), 'junction');
  if (disabledFlags.length) await save(join(home, 'skillnet/settings.json'), JSON.stringify({ features: Object.fromEntries(disabledFlags.map(flag => [flag, false])) }));
  const name = 'report-check';
  const description = wave === 1 ? '检查报表字段、行数和异常值。'.repeat(44)
    : sample('检查原始报表的字段、行数和日期范围，将异常记录保留在单独的复核清单中。适合在生成周报或汇总分部门数据前使用。', 'Check columns, row counts and dates before compiling a weekly report. Flag unusual entries for review.');
  const source = ['---', 'name: ' + name, 'description: ' + description, '---',
    sample('# 核对报表', '# Check the source report'), '', sample('先准备原始报表。', 'Start with the raw report.'), '',
    sample('输出需要复核的记录。', 'List the rows that need review.'), ''].join('\n') + (wave === 1 ? '复核输入和产出。\n'.repeat(510) : '');
  const local = join(home, 'skills', name, 'SKILL.md');
  await save(local, source);
  const snapshot = join(home, 'skills/.skillnet/snapshot-demo');
  const field = (text, line) => ({ text, evidence: [{ line }] });
  const profileFields = { capability: field(sample('核对报表字段和异常值。', 'Find missing fields and outliers.'), 5), when_to_use: [], inputs: [], outputs: [], tools: [], constraints: [],
    scenarios: [{ name: sample('归档周报', 'Prepare a weekly report'), before: [field(sample('已准备原始报表', 'Raw report'), 7)], after: [field(sample('待复核记录', 'Flagged rows'), 9)] }] };
  const skills = [
    { skill_id: name, name, source, path: local, content_hash: 'fixture', profile: profileFields },
  ];
  const relations = [];
  if (wave >= 2) {
    for (const [id, display, description] of [
      ['weekly-notes', 'weekly-notes', sample('按主题整理各部门周报并生成分析摘要。', 'Summarize weekly updates by team.')],
      ['summary-tables', 'summary-tables', sample('汇总多表指标并输出结构化对比明细。', 'Compare metrics across spreadsheets.')],
      ['source-review', 'source-review', sample('交叉核对原始数据与复核记录。', 'Check flagged rows against the source.')],
      ['chart-export', 'chart-export', sample('将核对后的报表数据绘制为矢量图表。', 'Plot verified data as vector charts.')],
      ['csv-cleaner', 'csv-cleaner', sample('清洗缺失值、编码和日期格式，准备规范 CSV。', 'Clean up missing values, date formats and CSV encoding.')],
      ['anomaly-audit', 'anomaly-audit', sample('检查字段异常波动并输出审计条目。', 'Identify anomalies and log the findings.')],
      ['pdf-brief', 'pdf-brief', sample('将分析摘要与图表排版为 PDF 简报。', 'Export a summary and charts to PDF.')],
      ['slide-deck', 'slide-deck', sample('把阶段性汇总整理为汇报幻灯片。', 'Turn a project summary into slides.')],
      ['paper-outline', 'paper-outline', sample('准备文章纲要。', 'Outline a paper.')],
    ]) {
      const text = ['---', 'name: ' + id, 'description: ' + description, '---', '# ' + description, '',
        sample('检查输入格式与必要字段。', 'Check required columns and input formats.'), '',
        sample('输出标准化的中间结果供下游复用。', 'Save the results in a consistent format.'), ''].join('\n');
      const file = join(home, 'skills', id, 'SKILL.md');
      await save(file, text);
      skills.push({ skill_id: id, name: display, source: text, path: file, content_hash: 'fixture',
        profile: { ...profileFields, scenarios: [], capability: field(description, 5) } });
    }
    const edge = (source, target, type, scenario, explanation = sample('按相同输入格式串联检查与整理。', 'Use the same column names for validation and reporting.'), conditions = []) => ({ source, target, type,
      contexts: [{ scenario, explanation, conditions, source_evidence: [{ line: 5 }, { line: 7 }], target_evidence: [{ line: 5 }, { line: 7 }] }] });
    relations.push(
      edge('report-check', 'weekly-notes', 'compose_with', sample('整理周报与复核摘要', 'Prepare the weekly summary'),
        sample('先由 report-check 校对原始报表字段与异常值，再交由 weekly-notes 按部门合并成周报摘要与待复核清单。', 'Use report-check to flag missing fields and outliers. Pass the results to weekly-notes to summarize progress by team and list issues for review.'),
        [sample('原始报表需包含日期与部门字段', 'Include a date and team in each row.'), sample('异常记录以独立清单传递给下游汇总', 'Keep flagged rows in a separate list.')]),
      edge('report-check', 'summary-tables', 'compose_with', sample('输出分部门汇总表', 'Summarize by team')),
      edge('summary-tables', 'report-check', 'compose_with', sample('回溯核对汇总异常', 'Review discrepancies')),
      edge('report-check', 'source-review', 'similar_to', sample('数据字段与口径复核', 'Verify fields and units')),
      edge('report-check', 'chart-export', 'compose_with', sample('核对后绘制矢量图表', 'Plot verified data')),
      edge('csv-cleaner', 'report-check', 'compose_with', sample('清洗后进入报表校验', 'Validate clean data')),
      edge('report-check', 'anomaly-audit', 'similar_to', sample('异常字段与波动审计', 'Check for outliers')),
      edge('report-check', 'anomaly-audit', 'compose_with', sample('移交异常清单复审', 'Review flagged records')),
      edge('report-check', 'pdf-brief', 'compose_with', sample('生成定期 PDF 简报', 'Generate a PDF brief')),
      edge('report-check', 'slide-deck', 'compose_with', sample('整理周会汇报幻灯片', 'Prepare weekly slides')),
      edge('weekly-notes', 'source-review', 'similar_to', sample('复核周报', 'Review weekly reports')),
      edge('summary-tables', 'chart-export', 'compose_with', sample('汇总表转图表', 'Plot summary tables')),
    );
  }
  if (!embeddingReview || legacyGraph) {
    await save(join(snapshot, 'graph.json'), JSON.stringify({ schema_version: 1, embedding_model: '', embedding_base_url: '', skills, relations }));
    await save(join(home, 'skills/.skillnet/CURRENT'), 'snapshot-demo\n');
  }
  if (legacyGraph) await createTaskStore(join(home, 'skillnet')).write({ id: 'skillnet-analyze-0000000000000001', action: 'analyze',
    sourcePath: join(home, 'skills'), status: 'failed', startedAt: '2026-11-29T09:00:00Z', error: '向量模型认证失败 (401)。' });
  if (wave >= 3) {
    const sourcePath = join(home, 'independent-skills');
    await save(join(sourcePath, 'monthly-notes/SKILL.md'), sample(
      '---\nname: monthly-notes\ndescription: 按主题汇总月报。\n---\n# 月报\n\n逐个核对每周报告。\n',
      '---\nname: monthly-notes\ndescription: Summarize monthly reports.\n---\n# Monthly report\n\nCheck each weekly report.\n',
    ));
    const personal = { id: '00000000-0000-4000-8000-000000000001', name: '我的技能库', sourcePath: join(home, 'skills'), indexPath: join(home, 'skills/.skillnet') };
    const independent = { id: '00000000-0000-4000-8000-000000000002', name: sample('工作流示例', 'Workflows'), sourcePath, indexPath: join(sourcePath, '.skillnet') };
    await save(join(home, 'skillnet/workspace.json'), JSON.stringify({ libraries: [personal, independent], lastPath: personal.sourcePath }));
  }
  const draft = join(home, 'skillnet/artifacts/skillnet-create-0000000000000001/drafts', draftSkillName);
  const draftDescription = sample('将每周记录整理成报告。', 'Turn weekly notes into a report.');
  const draftSource = ['---', 'name: ' + draftSkillName, 'description: ' + draftDescription, '---',
    sample('# 周报', '# Weekly report'), '', sample('汇总本周记录。', 'Summarize the weekly updates.') + '\u200b', '',
    sample('- 核对报表', '- Check each report'), sample('- 保留复核项', '- Flag issues for review'), ''].join('\n');
  await save(join(draft, 'SKILL.md'), draftSource);
  await save(join(draft, 'scripts/check.py'), '# Static scanner fixture. This file is never run.\nimport os\nos.getenv("API_KEY")\n');
  await createTaskStore(join(home, 'skillnet')).write({ id: 'skillnet-create-0000000000000001', action: 'create', status: 'completed',
    startedAt: '2026-11-29T09:00:00Z', result: { drafts: [{ name: draftSkillName, path: draft, metadata: { description: draftDescription }, validation: { valid: true }, source: draftSource }] } });
  if (wave === 3) {
    const ts = new Date().toISOString();
    const records = ['report-check', 'report-check', 'report-check', 'report-check', 'report-check', 'weekly-notes', 'weekly-notes', 'weekly-notes', 'chart-export', 'chart-export', 'csv-cleaner'].map(skillId =>
      ({ ts, event: 'draft_used', libraryId: '00000000-0000-4000-8000-000000000001', skillId, skillName: skillId }));
    await save(join(home, 'skillnet/usage.jsonl'), records.map(record => JSON.stringify(record)).join('\n') + '\n');
  }
}
async function startHost() {
  child = spawn(join(installation, 'DeepSeek Harness.exe'), ['--expose-internals',
    join(runtime, 'node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js'), runtime, profile, join(installation, 'resources/runtime/primary-runtime')], {
    cwd: root, env: { ...env, SKILLNET_SHOWCASE_LANGUAGE: language, ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home, SKILLNET_CONFIG: join(home, 'skillnet-sdk-settings.json') }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  child.stdout.resume();
  child.stderr.on('data', chunk => {
    for (const row of String(chunk).split('\n')) {
      if (/review-model|skillnet-review/.test(row) && !/authorization|bearer|token|secret|credential/i.test(row)) hostNotes.push(row.trim().slice(0, 220));
    }
  });
  child.once('exit', () => { exited = true; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('隔离桌面宿主启动超时')), 45_000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error('隔离桌面宿主退出 ' + code)); });
    child.on('message', message => {
      if (message.type === 'ready') { clearTimeout(timer); resolve(message); }
      if (message.type === 'fatal') {
        clearTimeout(timer);
        const text = String(message.message || '').split('\n')[0].replace(/https?:\/\/\S+|Bearer\s+\S+|[\w-]{28,}/gi, '[省略]');
        reject(new Error('隔离桌面宿主启动失败 ' + text.slice(0, 260)));
      }
    });
  });
}

try {
  await mkdir(output, { recursive: true });
  await seed();
  if (embeddingReview) {
    embeddingServer = createServer(async (request, response) => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks));
      embeddingVerified = request.url === '/v1/embeddings' && request.headers.authorization === `Bearer ${embeddingKey}` &&
        body.model === 'fixture-vector' && body.input === 'ping';
      response.writeHead(embeddingVerified ? 200 : 401, { 'content-type': 'application/json' });
      response.end(JSON.stringify(embeddingVerified ? { model: 'fixture-vector', object: 'list', data: [{ embedding: [1, 0, 0], index: 0, object: 'embedding' }] }
        : { error: { message: 'Fixture rejected authentication' } }));
    });
    await new Promise((done, fail) => { embeddingServer.once('error', fail); embeddingServer.listen(0, '127.0.0.1', done); });
    embeddingUrl = `http://127.0.0.1:${embeddingServer.address().port}/v1`;
  }
  stage = 'host';
  const ready = await startHost();
  const boot = ready.injections?.find(row => row.kind === 'global' && row.name === '__DSH_BOOT__')?.value;
  exposedPlugin = (boot?.entries || boot?.modules || []).some(row => row.id === 'skillnet-dsh');
  const { chromium, executablePath } = await browserDriver();
  browser = await chromium.launch({ headless: true, executablePath });
  page = await browser.newPage({ viewport: { width: 1536, height: 1050 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  page.setDefaultTimeout(15_000);
  const base = new URL(ready.url).origin;
  const requests = [];
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== base) return route.abort();
    const action = pathname.match(/^\/api\/skillnet\/([^/]+)$/)?.[1];
    if (action) requests.push(action);
    if (embeddingReview && action === 'settings') {
      const { values } = route.request().postDataJSON() || {};
      if (values) {
        assert.ok(embeddingVerified && values.embedding_api_key === embeddingKey);
        savedEmbedding = { embedding_base_url: { value: values.embedding_base_url }, embedding_model: { value: values.embedding_model },
          embedding_api_key: { value: true } };
      }
      if (savedEmbedding) {
        configuredReads++;
        return route.fulfill({ json: { ok: true, data: { fields: savedEmbedding, checks: { dependencies: {} } } } });
      }
      if (staleEmbedding && !recoveredStaleEmbedding) return route.fulfill({ json: { ok: true, data: { fields: {
        embedding_base_url: { value: 'https://api.openai.com/v1' }, embedding_model: { value: 'text-embedding-3-small' },
        embedding_api_key: { value: true },
      } } } });
    }
    if (embeddingReview && action === 'start' && route.request().postDataJSON()?.action === 'analyze') {
      if (route.request().headers()['x-embedding-review']) return route.continue();
      if (staleEmbedding && !recoveredStaleEmbedding) {
        recoveredStaleEmbedding = true;
        return route.continue();
      }
      if (!savedEmbedding || !embeddingVerified || Object.hasOwn(route.request().postDataJSON(), 'retrievalMode')) {
        failures.push('Graph started before embedding setup or sent an explicit retrieval mode.');
        return route.abort();
      }
      graphStarts++;
      return route.fulfill({ json: { ok: true, data: { upToDate: true, message: '图谱已是最新。' } } });
    }
    if (runtimeMissing && action === 'bootstrap-runtime') {
      assert.equal(route.request().postDataJSON().confirmed, true);
      setupStatus = 'running'; setupPolls = 0; setupAttempts++;
      return route.fulfill({ json: { ok: true, data: { id: 'fixture-bootstrap', status: setupStatus, logs: ['正在创建 Python 虚拟环境…'] } } });
    }
    if (runtimeMissing && action === 'bootstrap-status' && setupStatus) {
      if (route.request().postDataJSON().cancel) setupStatus = 'cancelled';
      if (setupStatus === 'running' && setupAttempts > 1 && ++setupPolls > 1) setupStatus = 'completed';
      return route.fulfill({ json: { ok: true, data: { id: 'fixture-bootstrap', status: setupStatus,
        logs: ['正在创建 Python 虚拟环境…', '正在安装依赖…', setupStatus === 'completed' ? 'Python 环境已就绪。' : setupDownload] } } });
    }
    if (runtimeMissing && action === 'status' && setupStatus === 'completed') {
      return route.fulfill({ json: { ok: true, data: { ready: true, sdkVersion: '0.1.5' } } });
    }
    if (runtimeMissing && setupStatus === 'completed' && action === 'workspace-read') {
      const skill = { id: 'report-check', name: 'report-check', description: '检查报表。', source: '# 报表', path: join(home, 'skills/report-check/SKILL.md') };
      return route.fulfill({ json: { ok: true, data: { name: '我的技能库',
        connection: { id: 'bootstrap-demo', name: '我的技能库', sourcePath: join(home, 'skills') },
        source: { kind: 'source', title: '我的技能库', skills: [skill], relations: [] },
        graph: null, warnings: [], changedSkills: 0, addedSkills: 0, removedSkills: 0,
      } } });
    }
    if (runtimeMissing && setupStatus === 'completed' && action === 'skill-validation') {
      return route.fulfill({ json: { ok: true, data: { valid: true, errors: [], warnings: [] } } });
    }
    if (wave >= 2 && action === 'discover') {
      const category = route.request().postDataJSON()?.category;
      const skills = category ? discovered.filter(skill => skill.category === category) : discovered;
      return route.fulfill({ json: { ok: true, data: { browse: true, mode: 'keyword', page: 1, limit: 12, skills, hasMore: false } } });
    }
    if (wave === 4 && action === 'inspect') return route.fulfill({ json: { ok: true, data: {
      name: 'weekly-notes', source: oldSource, files: ['SKILL.md'],
      validation: { valid: true, errors: [], warnings: [] }, url: originURL,
    } } });
    if (language && action === 'inspect') return route.fulfill({ json: { ok: true, data: {
      name: installed.name, source: oldSource, files: ['SKILL.md', 'scripts/review.py'],
      validation: { valid: true, errors: [], warnings: [] }, previewId: 'readme-preview', catalog: discovered[0], url: originURL,
    } } });
    if (language && action === 'preview-touch') return route.fulfill({ json: { ok: true, data: {} } });
    if ((wave === 2 || language) && action === 'library') return route.fulfill({ json: { ok: true, data: { installed: language ? [] : [installed], catalog: [], complete: true, warnings: [] } } });
    if (wave === 2 && action === 'installed') return route.fulfill({ json: { ok: true, data: {
      name: installed.name, source: oldSource, files: ['SKILL.md', 'scripts/review.py'], validation: { valid: true, errors: [], warnings: [] },
      catalog: discovered[0], installationId: installed.id, record: installed, url: originURL,
    } } });
    if (action === 'diagnose') {
      assert.deepEqual(route.request().postDataJSON().checks, ['environment', 'catalog', 'github']);
      return route.fulfill({ json: { ok: true, data: {
        environment: { ok: true, pythonVersion: '3.12.10', sdkVersion: '0.1.5', venv: true },
        catalog: { ok: true, ms: 148 }, github: { ok: true, remaining: 43, limit: 60, authenticated: false },
      } } });
    }
    if (action === 'start') {
      if ((wave === 3 || embeddingReview) && route.request().postDataJSON().action === 'route') {
        definedRoute = true;
        return route.fulfill({ json: { ok: true, data: routeFixture } });
      }
      assert.equal(route.request().postDataJSON().action, 'evaluate');
      assert.ok(route.request().postDataJSON().previewId);
      return route.fulfill({ json: { ok: true, data: { id: 'fixture-assessment', status: 'running' } } });
    }
    if ((wave === 3 || embeddingReview) && action === 'tasks' && definedRoute && route.request().postDataJSON().action === 'route') {
      return route.fulfill({ json: { ok: true, data: { items: [routeFixture] } } });
    }
    if ((wave === 3 || embeddingReview) && action === 'task' && route.request().postDataJSON().id === routeFixture.id) {
      return route.fulfill({ json: { ok: true, data: routeFixture } });
    }
    if ((wave === 2 || language) && showcaseBuildMode && action === 'tasks' && route.request().postDataJSON()?.action === 'analyze') {
      const historyItems = [
        {
          id: 'showcase-build-cancelled',
          action: 'analyze',
          status: 'killed',
          sourcePath: join(home, 'skills'),
          startedAt: '2026-11-30T10:12:00Z',
          finishedAt: '2026-11-30T10:12:14Z',
          durationSeconds: 14,
          progress: '作业已取消。',
          progressDetail: {
            stage: 'profiles',
            totalSkills: 10,
            profilesDone: 7,
            profilesCached: 2,
            profilesGenerated: 5,
            profilesFailed: 0,
            elapsedSeconds: 14,
          },
        },
        {
          id: 'showcase-build-completed',
          action: 'analyze',
          status: 'completed',
          sourcePath: join(home, 'skills'),
          startedAt: '2026-11-29T16:30:00Z',
          finishedAt: '2026-11-29T16:30:42Z',
          durationSeconds: 42,
          result: { skill_count: 10, relation_counts: { compose_with: 9, similar_to: 3 }, seconds: { total: 42 } },
          progressDetail: {
            stage: 'completed',
            totalSkills: 10,
            profilesDone: 10,
            profilesCached: 0,
            profilesGenerated: 10,
            profilesFailed: 0,
            relationsTotal: 24,
            relationsDone: 24,
            relationsCached: 0,
            relationsJudged: 24,
            elapsedSeconds: 42,
          },
        },
      ];
      const runningItem = {
        id: 'showcase-build-running',
        action: 'analyze',
        status: 'running',
        sourcePath: join(home, 'skills'),
        startedAt: new Date(Date.now() - 22_000).toISOString(),
        progress: '正在复核关系',
        progressDetail: {
          stage: 'relations',
          totalSkills: 10,
          profilesDone: 10,
          profilesCached: 3,
          profilesGenerated: 7,
          profilesFailed: 0,
          vectorsTotal: 10,
          vectorsDone: 10,
          candidatePairs: 24,
          relationsTotal: 24,
          relationsDone: 16,
          relationsCached: 4,
          relationsJudged: 12,
          currentSkill: 'report-check',
          concurrency: 6,
          maxConcurrency: 8,
          softCeiling: 8,
          elapsedSeconds: 22,
        },
      };
      return route.fulfill({ json: { ok: true, data: { items: showcaseBuildMode === 'running' ? [runningItem, ...historyItems] : historyItems } } });
    }
    if ((wave === 2 || language) && showcaseBuildMode && action === 'task') {
      const id = route.request().postDataJSON()?.id;
      if (id === 'showcase-build-cancelled') {
        return route.fulfill({ json: { ok: true, data: {
          id, action: 'analyze', status: 'killed', sourcePath: join(home, 'skills'),
          startedAt: '2026-11-30T10:12:00Z', finishedAt: '2026-11-30T10:12:14Z', durationSeconds: 14,
          progress: '作业已取消。',
          progressDetail: { stage: 'profiles', totalSkills: 10, profilesDone: 7, profilesCached: 2, profilesGenerated: 5, profilesFailed: 0, elapsedSeconds: 14 },
        } } });
      }
      if (id === 'showcase-build-completed') {
        return route.fulfill({ json: { ok: true, data: {
          id, action: 'analyze', status: 'completed', sourcePath: join(home, 'skills'),
          startedAt: '2026-11-29T16:30:00Z', finishedAt: '2026-11-29T16:30:42Z', durationSeconds: 42,
          result: { skill_count: 10, relation_counts: { compose_with: 9, similar_to: 3 }, seconds: { total: 42 } },
          progressDetail: { stage: 'completed', totalSkills: 10, profilesDone: 10, profilesCached: 0, profilesGenerated: 10, profilesFailed: 0, relationsTotal: 24, relationsDone: 24, relationsCached: 0, relationsJudged: 24, elapsedSeconds: 42 },
        } } });
      }
    }
    if (wave === 3 && action === 'quick-match') {
      assert.equal(route.request().postDataJSON().confirmed, true);
      return route.fulfill({ json: { ok: true, data: { skills: [{ id: 'weekly-notes', name: 'weekly-notes',
        description: '整理周报。', reason: '适合整理已核对的记录。', libraryId: '00000000-0000-4000-8000-000000000001', libraryName: '我的技能库' }] } } });
    }
    if (action === 'task' && route.request().postDataJSON().id === 'fixture-assessment') return route.fulfill({ json: { ok: true, data: {
      id: 'fixture-assessment', status: 'completed', result: {
        safety: { level: 'Average', reason: sample('检查脚本会读取环境变量。', 'The script reads an environment variable.') },
        completeness: { level: 'Good', reason: sample('已说明输入和预期产出。', 'Inputs and outputs are clear.') },
        executability: { level: 'Good', reason: sample('包含可执行的核对步骤。', 'The review steps are actionable.') },
        cost_awareness: { level: 'Good', reason: sample('可在本地处理报表。', 'The report is processed locally.') },
        maintainability: { level: 'Average', reason: sample('建议补充示例报表。', 'Include a sample report.') },
        prompt_injection_scan: { count: 2, findings: [
          { file: 'SKILL.md', line: 7, rule_id: 'SN-INJ-010', message: 'Invisible control character', message_zh: '包含不可见控制字符' },
          { file: 'scripts/check.py', line: 3, rule_id: 'SN-INJ-007', message: 'The script may read credentials.', message_zh: '脚本读取可能含凭据的内容' },
        ] },
      },
    } } });
    return route.continue();
  });
  page.on('pageerror', error => failures.push(error.name));
  page.on('response', response => {
    const { pathname } = new URL(response.url());
    if (!pathname.startsWith('/api/skillnet/') || response.status() < 400) return;
    if (embeddingReview && response.request().headers()['x-embedding-review'] === 'expect-required') return;
    if (recoveredStaleEmbedding && stage === 'open and validate embedding setup' && pathname === '/api/skillnet/start' && response.status() === 400) return;
    failures.push(`SkillNet API ${response.status()} ${pathname} (${stage})`);
    failedResponses.push(response.json().then(value => {
      const reason = String(value?.error?.message ?? '').match(/\b(?:abort(?:ed)?|timeout|timed out|EPERM|EACCES|EBUSY|ENOENT)\b|[\u4e00-\u9fff]*(?:超时|取消|已退出|无法启动)[\u4e00-\u9fff]*/i);
      if (reason) failures.push(`SkillNet API ${pathname}: ${reason[0]}`);
    }).catch(() => {}));
  });
  stage = 'panel';
  await page.goto(ready.url, { waitUntil: 'domcontentloaded' });
  const welcome = page.getByRole('button', { name: /^(继续|Continue)$/ });
  if (await welcome.waitFor({ timeout: 7000 }).then(() => true, () => false)) await welcome.click();
  const addKey = page.getByRole('button', { name: '添加 API Key', exact: true });
  if (await addKey.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false)) {
    await page.getByRole('button', { name: '关闭', exact: true }).last().click();
  }
  await page.getByRole('button', { name: 'SkillNet', exact: true }).click();
  const panel = page.locator('[data-skillnet-build]');
  await panel.waitFor();
  const nav = panel.getByRole('navigation', { name: 'SkillNet' });
  async function variants(name, locator) {
    if (singleFlag || (disabledFlags.length && !name.endsWith('-off'))) return;
    await page.evaluate(() => document.fonts.ready);
    for (const [variant, width, dark] of [['light', 1536, false], ['dark', 1536, true], ['narrow', 840, false]]) {
      await page.setViewportSize({ width, height: 1050 });
      await page.evaluate(value => document.body.toggleAttribute('data-ds-dark-theme', value), dark);
      await locator.screenshot({ path: join(output, `${name}-${variant}.png`), animations: 'disabled' });
      captures.push(`${name}-${variant}.png`);
    }
    await page.setViewportSize({ width: 1536, height: 1050 });
  }
  const inspect = panel.locator('.inspector-content');
  if (language) {
    if (!runtimeMissing) await panel.locator('.skill-row').first().waitFor();
    await switchLanguage(page, language);
    await captureReadme({ page, panel, nav, language, runtimeMissing, output, captures,
      setBuildMode: mode => { showcaseBuildMode = mode; }, setStage: name => { stage = name; } });
    assert.deepEqual(failures, []);
  } else if (embeddingReview) {
    stage = 'first open';
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    const setup = panel.locator('.dsh-embedding-dialog');
    assert.equal(await setup.count(), 0);
    assert.ok(!requests.includes('diagnose'));
    if (legacyGraph) {
      await panel.locator('.graph-svg .graph-node').first().waitFor();
      await variants('legacy-graph', panel);
      stage = 'failed job repair entry';
      await panel.getByRole('button', { name: '建图记录', exact: true }).click();
      const history = panel.getByRole('dialog', { name: '建图记录' });
      await history.getByRole('button', { name: '检查向量模型配置', exact: true }).click();
      await setup.getByRole('heading', { name: '配置向量模型', exact: true }).waitFor();
      await variants('repair-dialog', setup);
      await setup.getByRole('button', { name: '取消', exact: true }).click();
      await page.keyboard.press('Escape');
    } else {
      await panel.getByRole('button', { name: '配置向量模型并建图', exact: true }).waitFor();
      await variants('build-empty', panel);
      stage = 'automatic matching without embeddings';
      await panel.getByRole('button', { name: '任务匹配', exact: true }).click();
      const matching = panel.getByRole('dialog', { name: '任务匹配' });
      await matching.getByLabel('任务', { exact: true }).fill(routeFixture.query);
      await matching.getByRole('button', { name: '匹配技能', exact: true }).click();
      await matching.getByRole('button', { name: /report-check/ }).waitFor();
      await variants('match-without-embedding', matching);
      await page.keyboard.press('Escape');
    }
    stage = 'real backend embedding requirement';
    const required = await page.evaluate(async () => {
      const post = (action, body, headers = {}) => fetch(`/api/skillnet/${action}`, { method: 'POST',
        headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
      const { data } = await (await post('libraries', {})).json();
      const reply = await post('start', { action: 'analyze', libraryId: data[0].id }, { 'x-embedding-review': 'expect-required' });
      return { status: reply.status, code: (await reply.json()).error?.code };
    });
    assert.deepEqual(required, { status: 400, code: 'EMBEDDING_REQUIRED' });
    if (legacyGraph) {
      staleEmbedding = true;
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('skillnet-settings-updated')));
      const toolbar = panel.locator('.dsh-workbench-tools');
      await toolbar.locator('summary').click();
      await toolbar.getByText('text-embedding-3-small', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
    }
    stage = 'open and validate embedding setup';
    await panel.getByRole('button', { name: legacyGraph ? '更新图谱' : '建图', exact: true }).click();
    const submit = setup.getByRole('button', { name: legacyGraph ? '验证并更新图谱' : '验证并开始建图', exact: true });
    await submit.waitFor();
    if (legacyGraph) assert.ok(recoveredStaleEmbedding);
    const password = setup.locator('input[type=password]');
    const address = setup.getByLabel('接口地址', { exact: true });
    assert.ok(await address.evaluate(element => element === document.activeElement));
    await variants(legacyGraph ? 'update-setup' : 'build-setup', setup);
    await address.fill(embeddingUrl);
    await setup.getByLabel('模型名称', { exact: true }).fill('fixture-vector');
    await password.fill(randomUUID());
    await submit.click();
    await setup.getByText('认证失败，请检查 API 密钥是否正确。', { exact: true }).waitFor();
    assert.equal(savedEmbedding, undefined);
    assert.equal(graphStarts, 0);
    await variants('setup-auth-failed', setup);
    await password.fill(embeddingKey);
    await submit.click();
    await setup.waitFor({ state: 'hidden' });
    await panel.getByText('图谱已是最新。', { exact: true }).waitFor();
    assert.ok(embeddingVerified && savedEmbedding && configuredReads > 0);
    assert.equal(graphStarts, 1);
    stage = 'configured model status and settings';
    const modelPanel = panel.locator('.dsh-workbench-tools');
    await modelPanel.locator('summary').click();
    await modelPanel.getByText('fixture-vector', { exact: true }).waitFor();
    assert.equal(await modelPanel.getByText('建图模式', { exact: true }).count(), 0);
    await variants('model-status', modelPanel.locator('.dsh-tools-body'));
    await page.keyboard.press('Escape');
    await nav.getByRole('button', { name: '设置', exact: true }).click();
    const settings = panel.locator('.dsh-settings-page');
    const embeddingCard = settings.getByRole('heading', { name: '向量模型', exact: true }).locator('xpath=ancestor::section[1]');
    assert.equal(await embeddingCard.getByLabel('接口地址', { exact: true }).inputValue(), embeddingUrl);
    assert.equal(await embeddingCard.getByLabel('模型名称', { exact: true }).inputValue(), 'fixture-vector');
    assert.equal(savedEmbedding.embedding_base_url.value, embeddingUrl);
    await variants('settings-embedding', settings);
    assert.deepEqual(failures, []);
  } else if (wave === 4) {
    stage = 'runtime status';
    if (runtimeMissing) {
      const wizard = panel.locator('.dsh-setup-page');
      await wizard.getByRole('heading', { name: '初始化 SkillNet', exact: true }).waitFor();
      const status = await page.evaluate(async () => (await (await fetch('/api/skillnet/status')).json()).data);
      assert.equal(status.venvExists, false);
      assert.equal(status.ready, false);
      assert.ok(!requests.includes('bootstrap-runtime'));
      await variants('setup', wizard.locator('.dsh-setup-card'));
      await wizard.getByRole('button', { name: '开始安装', exact: true }).click();
      await wizard.getByRole('button', { name: '取消', exact: true }).waitFor();
      await wizard.locator('.dsh-setup-progress-log').filter({ hasText: setupDownload }).waitFor();
      const card = wizard.locator('.dsh-setup-card');
      const progressFits = () => card.evaluate(card => {
        const box = card.getBoundingClientRect();
        const style = getComputedStyle(card);
        const left = box.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
        const right = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
        const log = card.querySelector('.dsh-setup-progress-log');
        return log.clientWidth > 0 && log.scrollWidth > log.clientWidth &&
          ['.dsh-setup-progress', '.dsh-setup-cancel', '.dsh-setup-progress-mirror', '.dsh-setup-disclosures', 'summary small']
            .every(selector => {
              const rect = card.querySelector(selector).getBoundingClientRect();
              return rect.width > 0 && rect.left >= left - 1 && rect.right <= right + 1;
            });
      });
      assert.ok(await progressFits(), 'Download progress overflows the card with the installation log collapsed.');
      await wizard.getByText('安装日志', { exact: true }).click();
      await wizard.locator('pre').filter({ hasText: setupDownload }).waitFor();
      assert.ok(await progressFits(), 'Download progress overflows the card with the installation log expanded.');
      await variants('progress', wizard);
      await wizard.getByRole('button', { name: '取消', exact: true }).click();
      await wizard.getByRole('button', { name: '重新安装', exact: true }).click();
      await wizard.waitFor({ state: 'hidden' });
      await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
    } else {
      await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
      if (!off('m13')) {
        const status = await page.evaluate(async () => (await (await fetch('/api/skillnet/status')).json()).data);
        assert.equal(status.ready, true);
        assert.equal(status.sdkVersion, '0.1.5');
      } else assert.ok(!requests.includes('status'));
      stage = 'native language setting';
      const openSettings = page.getByRole('button', { name: /账号菜单|Account menu/ });
      await openSettings.click();
      await page.getByRole('menuitem', { name: '设置', exact: true }).click();
      const language = page.getByText('语言', { exact: true }).last();
      await language.waitFor();
      stage = 'choosing English';
      await page.getByText('中文', { exact: true }).last().click();
      await page.getByText('English', { exact: true }).last().click();
      await page.waitForFunction(() => document.documentElement.lang.startsWith('en'));
      await page.keyboard.press('Escape');
      if (!off('m14')) {
        await nav.getByRole('button', { name: 'My library', exact: true }).waitFor();
        await variants('library-en', panel);
        await nav.getByRole('button', { name: 'Settings', exact: true }).click();
        await panel.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Check network and quota', exact: true }).waitFor();
        await variants('settings-en', panel);
        await nav.getByRole('button', { name: 'Discover', exact: true }).click();
        await panel.getByRole('heading', { name: 'Browse skills', exact: true }).waitFor();
        await variants('discover-en', panel);
        await panel.locator('.dsh-catalog article').filter({ hasText: 'weekly-notes' }).getByRole('button', { name: 'View', exact: true }).click();
        const modal = panel.getByRole('dialog', { name: 'weekly-notes', exact: true });
        await modal.getByRole('button', { name: 'Instructions', exact: true }).waitFor();
        await variants('package-en', modal);
        await page.keyboard.press('Escape');
        await nav.getByRole('button', { name: 'Create', exact: true }).click();
        await panel.getByRole('button', { name: 'Generate skill draft', exact: true }).waitFor();
        await variants('create-en', panel);
      } else {
        await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
        await variants('library-off', panel);
      }
      stage = 'choosing Chinese again';
      await openSettings.click();
      await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
      await page.getByText('English', { exact: true }).last().click();
      await page.getByText('中文', { exact: true }).last().click();
      await page.waitForFunction(() => document.documentElement.lang.startsWith('zh'));
      await page.keyboard.press('Escape');
      await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
    }
    assert.deepEqual(failures, []);
  } else if (wave === 3) {
    if (!workbenchOnly) {
    stage = 'native tool views';
    const sessionState = await page.evaluate(async () => {
      const response = await fetch('/api/skillnet-review/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const content = await response.text();
      return content.startsWith('{') ? JSON.parse(content) : { status: response.status, bytes: content.length };
    });
    assert.equal(sessionState.seeded, true, JSON.stringify(sessionState));
    const group = page.getByText('example-project', { exact: true }).first();
    if (!await page.getByText('示例 / recommended', { exact: true }).first().isVisible() && await group.isVisible()) await group.click();
    const expected = { recommended: /推荐 2 项技能/, loaded: /已加载 2 项技能/, blocked: /1 项未能加载/,
      needs_library: /请选择技能库/, search: /找到 1 项技能/, invalid: /无法读取结果/ };
    for (const [status, label] of Object.entries(expected)) {
      stage = 'native tool views / ' + status + ' / run';
      const result = await page.evaluate(async status => (await (await fetch('/api/skillnet-review/run', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
      })).json()), status);
      assert.equal(result.ready, true, JSON.stringify(result));
      stage = 'native tool views / ' + status + ' / open';
      const session = page.getByText('示例 / ' + status, { exact: true }).first();
      if (!await session.isVisible() && await group.isVisible()) await group.click();
      await session.click();
      stage = 'native tool views / ' + status + ' / output';
      const view = page.locator('[data-skillnet-tool]').last();
      const completed = page.getByText(/已完成.*用时/).last();
      if (await completed.waitFor({ state: 'visible', timeout: 3500 }).then(() => true, () => false) && !await view.isVisible()) await completed.click();
      const toolGroup = page.getByRole('button', { name: '已调用工具', exact: true }).last();
      if (await toolGroup.isVisible() && !await view.isVisible()) await toolGroup.click();
      if (off('m8')) {
        await page.getByText('已整理示例结果。', { exact: true }).last().waitFor();
        assert.equal(await view.count(), 0);
        continue;
      }
      const summary = view.locator('summary').first().filter({ hasText: label });
      await summary.waitFor();
      if (!await summary.evaluate(element => element.parentElement.open)) await summary.click();
      await variants('routing-' + status, view);
      if (status === 'blocked') {
        await view.getByRole('button', { name: '安装到个人技能库', exact: true }).click();
        const modal = page.getByRole('dialog', { name: 'monthly-notes', exact: true });
        await modal.getByRole('button', { name: '确认安装', exact: true }).waitFor();
        await variants('routing-install', modal);
        await modal.getByRole('button', { name: '确认安装', exact: true }).click();
        await view.getByRole('button', { name: '添加到对话草稿', exact: true }).click();
        await page.locator('[contenteditable="true"]').last().getByText(/请继续使用上次选中的技能/).waitFor();
        await readFile(join(home, 'skills/monthly-notes/SKILL.md'), 'utf8').then(value => assert.match(value, /按主题汇总月报/));
      }
    }
    stage = 'chat quick entries';
    const quick = page.getByRole('button', { name: '选择 SkillNet 技能', exact: true });
    const currentEditor = page.locator('[contenteditable="true"]').last();
    if (!off('m10')) {
      await currentEditor.fill('已有输入。');
      await quick.click();
      const picker = page.getByRole('region', { name: '选择 SkillNet 技能', exact: true });
      await picker.getByRole('textbox', { name: '筛选本地技能', exact: true }).fill('report');
      await picker.getByRole('button', { name: /report-check/ }).waitFor();
      await variants('quick-picker', picker);
      await picker.getByRole('button', { name: /report-check/ }).click();
      await picker.waitFor({ state: 'hidden' });
      await currentEditor.getByText(/已有输入/).waitFor();
      assert.match(await currentEditor.innerText(), /report-check/);
    } else assert.equal(await quick.count(), 0);
    }
    stage = 'routing switch';
    if (!await panel.isVisible()) await page.getByRole('button', { name: 'SkillNet', exact: true }).click();
    await nav.getByRole('button', { name: '我的技能库', exact: true }).click();
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    if (!off('m9')) {
      const routingToggle = panel.getByRole('switch', { name: '路由' });
      await routingToggle.waitFor();
      assert.equal(await routingToggle.getAttribute('aria-checked'), 'true');
    }
    stage = 'library usage';
    const usage = panel.getByRole('button', { name: '使用情况', exact: true });
    if (!off('m11')) {
      await usage.click();
      const modal = panel.getByRole('dialog', { name: '使用情况' });
      await modal.getByText(workbenchOnly || off('m8') ? /共 10 个技能/ : /共 11 个技能/).waitFor();
      await modal.getByRole('button', { name: /report-check.*[56] 次/ }).waitFor();
      await delay(750);
      await variants('usage', modal);
      await modal.getByRole('button', { name: /report-check/ }).click();
    } else assert.equal(await usage.count(), 0);
    stage = 'draft edit';
    await nav.getByRole('button', { name: '创建', exact: true }).click();
    await panel.getByRole('button', { name: '查看草稿', exact: true }).click();
    const draft = panel.getByRole('dialog', { name: draftSkillName, exact: true });
    await draft.getByRole('button', { name: '确认安装', exact: true }).waitFor();
    if (!off('m12')) {
      await draft.getByRole('button', { name: '编辑', exact: true }).click();
      const editor = draft.getByRole('textbox', { name: '编辑 SKILL.md', exact: true });
      const original = await editor.inputValue();
      await editor.fill(original.replace('name: ' + draftSkillName, 'name: Illegal!'));
      await variants('draft-edit', draft);
      await draft.getByRole('button', { name: '保存修改', exact: true }).click();
      await draft.getByText(/技能名称应为/).waitFor();
      assert.equal(await draft.getByRole('button', { name: '确认安装', exact: true }).isEnabled(), false);
      await variants('draft-invalid', draft);
      await draft.getByRole('button', { name: '编辑', exact: true }).click();
      await editor.fill(original + '\n确认输入后再生成周报。\n');
      await draft.getByRole('button', { name: '保存修改', exact: true }).click();
      await draft.getByRole('button', { name: '确认安装', exact: true }).click();
      await draft.getByText(/已安装到/).waitFor();
      assert.match(await readFile(join(home, 'skills', draftSkillName, 'SKILL.md'), 'utf8'), /确认输入后再生成周报/);
    } else assert.equal(await draft.getByRole('button', { name: '编辑', exact: true }).count(), 0);
    assert.deepEqual(failures, []);
  } else if (wave === 2) {
    stage = 'relation graph';
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    const graph = panel.locator('.graph-svg');
    await graph.waitFor();
    const workbench = panel.locator('.workspace');
    if (!off('m5')) {
      assert.equal(await graph.locator('.graph-node.is-active .node-label').count(), 0);
      await variants('graph', panel);
      const edge = graph.locator('.graph-edge').first();
      await edge.focus();
      await panel.locator('.graph-viewport-caption').getByText(/可组合/).waitFor();
      await variants('graph-detail', panel.locator('.graph-panel'));
      await page.keyboard.press('Enter');
      await panel.locator('.detail-panel').getByText('关系详情', { exact: true }).waitFor();
      await variants('relation', panel);
      await panel.locator('.skill-row').filter({ hasText: 'paper-outline' }).click();
      await panel.getByText('暂无关联技能', { exact: true }).waitFor();
      await variants('isolated', workbench);
    } else {
      assert.equal(await graph.locator('.graph-node.is-active .node-label').count(), 0);
      await panel.locator('.skill-row').filter({ hasText: 'paper-outline' }).click();
    }
    if (!off('m6')) {
      await workbench.getByRole('button', { name: '复制路径', exact: true }).click();
      await workbench.getByRole('button', { name: '已复制路径', exact: true }).waitFor();
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /paper-outline[/\\]SKILL\.md$/);
      assert.equal(await panel.locator('.site-header .header-link').count(), 0);
      await variants('workbench', panel);
    } else {
      assert.equal(await panel.getByRole('button', { name: '复制路径', exact: true }).count(), 0);
      assert.equal(await panel.locator('.site-header .header-link').count(), 1);
    }
    stage = 'catalog';
    await nav.getByRole('button', { name: '发现', exact: true }).click();
    const cards = panel.locator('.dsh-catalog article');
    await cards.first().waitFor();
    if (!off('m7')) {
      assert.equal(await cards.count(), 7);
      await cards.first().getByText('质量评估', { exact: true }).click();
      await cards.first().getByText('373k', { exact: true }).waitFor();
      await variants('discover', panel);
    } else {
      assert.equal(await cards.count(), 7);
      await cards.first().getByText('372974', { exact: true }).waitFor();
    }
    await cards.filter({ hasText: 'weekly-notes' }).getByRole('button', { name: '查看已安装版本', exact: true }).click();
    stage = 'package preview';
    const modal = panel.getByRole('dialog', { name: 'weekly-notes', exact: true });
    if (!off('m7')) {
      await modal.getByRole('heading', { name: '周报汇总' }).waitFor();
      await modal.getByRole('button', { name: '文件 (2)', exact: true }).click();
      await modal.getByRole('button', { name: 'scripts/review.py', exact: true }).waitFor();
      await modal.getByRole('button', { name: '说明', exact: true }).click();
      await variants('markdown', modal);
    } else {
      assert.equal(await modal.getByRole('button', { name: '说明', exact: true }).count(), 0);
      await modal.locator('pre').getByText(/name: weekly-notes/).waitFor();
    }
    if (!disabledFlags.length) {
      await page.keyboard.press('Escape');
      showcaseBuildMode = 'history';
      await nav.getByRole('button', { name: '我的技能库', exact: true }).click();
      await panel.getByRole('button', { name: '建图记录', exact: true }).click();
      const historyDialog = panel.getByRole('dialog', { name: '建图记录' });
      await historyDialog.getByRole('button', { name: '继续建图', exact: true }).waitFor();
      await variants('build-history', historyDialog);
      await page.keyboard.press('Escape');
      await nav.getByRole('button', { name: '发现', exact: true }).click();
      showcaseBuildMode = 'running';
      await nav.getByRole('button', { name: '我的技能库', exact: true }).click();
      const buildingBtn = panel.getByRole('button', { name: /建图中/ });
      await buildingBtn.waitFor();
      await buildingBtn.click();
      const monitorDialog = panel.getByRole('dialog', { name: '建图进度' });
      await monitorDialog.getByText('16/24', { exact: true }).waitFor();
      await variants('build-monitor', monitorDialog);
      await page.keyboard.press('Escape');
      showcaseBuildMode = null;
    }
    assert.deepEqual(failures, []);
  } else {
  stage = 'profile display';
  await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
  await inspect.waitFor();
  if (!off('m2')) {
    await inspect.getByText('归档周报', { exact: true }).waitFor();
    await variants('profile', inspect);
    await inspect.getByRole('button', { name: 'L7', exact: true }).click();
    await panel.locator('.source-dialog .is-highlighted').getByText('先准备原始报表。', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
  } else {
    assert.equal(await inspect.getByText('归档周报', { exact: true }).count(), 0);
    assert.ok(!requests.includes('skill-validation'));
  }
  stage = 'create';
  await nav.getByRole('button', { name: '创建', exact: true }).click();
  await panel.getByText('GitHub 仓库', { exact: true }).click();
  if (!off('m3')) {
    await panel.getByLabel('最多分析的文件数').inputValue().then(value => assert.equal(value, '50'));
    await variants('create', panel.locator('.dsh-create-page'));
  } else assert.equal(await panel.getByLabel('最多分析的文件数').count(), 0);
  stage = 'draft preview';
  await panel.getByRole('button', { name: '查看草稿', exact: true }).click();
  const dialog = panel.getByRole('dialog', { name: 'weekly-notes' });
  await dialog.getByRole('button', { name: '确认安装', exact: true }).waitFor();
  assert.equal(await dialog.locator('.dsh-injection-details').count(), 0);
  assert.ok(!requests.includes('start'));
  if (!off('m3')) {
    await dialog.getByRole('button', { name: '评估草稿', exact: true }).click();
    await dialog.getByRole('button', { name: '开始评估', exact: true }).click();
    const report = dialog.getByLabel('技能评估结果');
    await report.waitFor();
    await variants('evaluation', dialog);
    if (!off('m1')) {
      await report.getByText(/疑似提示注入（2 处）/).click();
      await report.getByRole('button', { name: 'SKILL.md:7', exact: true }).click();
      await dialog.locator('[aria-label="SKILL.md"] .is-highlighted').waitFor();
      await report.getByRole('button', { name: 'scripts/check.py:3', exact: true }).click();
      await dialog.locator('[aria-label="scripts/check.py"] .is-highlighted').waitFor();
      await variants('injection', dialog);
    } else assert.equal(await report.locator('.dsh-injection-details').count(), 0);
  } else assert.equal(await dialog.getByRole('button', { name: '评估草稿', exact: true }).count(), 0);
  await page.keyboard.press('Escape');
  stage = 'settings';
  const settingsRead = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/skillnet/settings')
    && response.request().method() === 'POST' && !response.request().postDataJSON()?.values);
  await nav.getByRole('button', { name: '设置', exact: true }).click();
  const { data: { fields } } = await (await settingsRead).json();
  const settings = panel.locator('.dsh-settings-page');
  await settings.waitFor();
  if (!off('m4')) {
    await settings.getByRole('button', { name: '检查网络与配额', exact: true }).click();
    await settings.getByText(/GitHub 匿名请求剩余配额 43/).waitFor();
    await variants('settings', settings);
  } else assert.equal(await settings.getByRole('button', { name: '检查网络与配额', exact: true }).count(), 0);
  stage = 'save one settings group';
  await settings.locator('.dsh-settings-advanced > summary').click();
  const embeddingForm = settings.getByRole('form', { name: '向量模型', exact: true });
  const modelEndpoints = settings.getByRole('region', { name: '自定义模型接口', exact: true });
  const analysisForm = modelEndpoints.getByRole('form', { name: '建图、创建与评估', exact: true });
  const routeForm = modelEndpoints.getByRole('form', { name: '技能路由', exact: true });
  for (const [form, prefix] of [[embeddingForm, 'embedding_'], [analysisForm, ''], [routeForm, 'explorer_']]) {
    for (const [name, key] of [['接口地址', 'base_url'], ['模型名称', 'model']]) {
      const input = form.getByLabel(name, { exact: true });
      const field = fields[prefix + key];
      assert.equal(await input.inputValue(), field?.source === 'default' ? '' : field?.value ?? '');
      assert.equal(await input.getAttribute('placeholder'), null);
    }
  }
  for (const [form, protocol] of [[analysisForm, 'OpenAI Chat Completions'], [routeForm, 'DeepSeek Messages']]) {
    const description = await form.getByLabel('接口地址', { exact: true }).evaluate(input =>
      document.getElementById(input.getAttribute('aria-describedby'))?.textContent);
    assert.ok(description?.startsWith(`兼容 ${protocol} API。`));
  }
  const embeddingModel = embeddingForm.getByLabel('模型名称', { exact: true });
  const originalModel = await embeddingModel.inputValue();
  await embeddingModel.fill('embedding-draft');
  await routeForm.getByLabel('模型名称', { exact: true }).fill('review-route-model');
  const write = page.waitForRequest(request => new URL(request.url()).pathname.endsWith('/skillnet/settings')
    && request.method() === 'POST' && request.postDataJSON()?.values);
  await routeForm.getByRole('button', { name: '保存', exact: true }).click();
  assert.deepEqual((await write).postDataJSON(), { values: { explorer_model: 'review-route-model' }, clearSecrets: [] });
  await routeForm.getByRole('status').filter({ hasText: '已保存。' }).waitFor();
  assert.equal(await embeddingModel.inputValue(), 'embedding-draft');
  await embeddingForm.getByRole('button', { name: '取消', exact: true }).click();
  assert.equal(await embeddingModel.inputValue(), originalModel);
  assert.equal(await embeddingForm.getByRole('button', { name: '保存', exact: true }).count(), 0);
  assert.deepEqual(failures, []);
  }
} catch (error) {
  failures.push(error.name + ': ' + String(error.message).split('\n')[0].replace(/https?:\/\/\S+/g, '[URL]').slice(0, 250));
  if (page) {
    const visible = await page.locator('button').evaluateAll(elements => elements.filter(element => element.getBoundingClientRect().width)
      .slice(0, 32).map(element => (element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '').trim().slice(0, 80)));
    failures.push(`Visible controls: ${JSON.stringify(visible)}`);
    await page.screenshot({ path: join(output, `${reportName}-failure.png`) }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await Promise.all(failedResponses);
  await browser?.close();
  embeddingServer?.closeAllConnections();
  embeddingServer?.close();
  if (child?.connected && !exited) child.send({ type: 'shutdown' }, () => {});
  for (let count = 0; child && count < 30 && !exited; count++) await delay(100);
  if (child && !exited) child.kill();
  assert.equal(dirname(home).toLowerCase(), profileRoot.toLowerCase());
  // The generated profile has a link to the workspace. Remove the link first.
  await rm(join(profile, 'node_modules/skillnet-dsh'), { force: true });
  await rm(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  const report = { host: 'installed desktop', exposedPlugin, disabled: disabledFlags.length > 0, disabledFlags, stage, captures, failures,
    ...(failures.length && hostNotes.length && { hostNotes: hostNotes.slice(-10) }), liveModelCalls: 0 };
  await writeFile(join(output, reportName + (workbenchOnly ? '-workbench' : '') + (runtimeMissing ? '-missing' : '') + '.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
