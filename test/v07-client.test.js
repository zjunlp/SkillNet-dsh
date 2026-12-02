import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

async function component(file) {
  const client = fileURLToPath(new URL('../client/', import.meta.url));
  const { outputFiles } = await build({
    stdin: { contents: `export * from './${file}'; export { loadFeatures } from './features';`, resolveDir: client },
    loader: { '.css': 'text' }, bundle: true, write: false, platform: 'node', format: 'cjs', external: ['react', 'react-dom'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}

test('embedding presets recognize saved providers and leave unfamiliar endpoints editable', async () => {
  const { detectPreset, embeddingSummary, matchSavedPreset, safeEndpointHost, sameEmbeddingOrigin } = await component('embeddingPresets.ts');
  assert.equal(detectPreset('', ''), 'siliconflow');
  assert.equal(detectPreset('https://api.siliconflow.cn/v1/', 'BAAI/bge-m3'), 'siliconflow');
  assert.equal(detectPreset('https://api.openai.com/v1', 'text-embedding-3-small'), 'openai');
  assert.equal(detectPreset('http://localhost:11434/v1', 'bge-m3'), 'ollama');
  assert.equal(detectPreset('http://localhost:11434/v1', 'local-model'), 'custom');
  assert.equal(matchSavedPreset('', ''), null);
  assert.equal(matchSavedPreset('https://other.invalid/v1', 'BAAI/bge-m3'), 'custom');
  assert.equal(safeEndpointHost('https://user:secret@api.example.com/v1?token=123#frag'), 'api.example.com');
  assert.equal(safeEndpointHost('not-a-url?token=123'), '');
  assert.equal(embeddingSummary({ fields: { embedding_api_key: { value: 'never a raw key' } } }).configured, false);
  assert.equal(sameEmbeddingOrigin('https://api.openai.com/v1', 'https://api.openai.com/v2'), true);
  assert.equal(sameEmbeddingOrigin('https://api.openai.com/v1', 'https://api.siliconflow.cn/v1'), false);
});

test('embedding setup saves only after successful validation and keeps aborted drafts out of settings', async () => {
  const { EmbeddingSetupDialog, verifyAndSaveEmbedding } = await component('EmbeddingSetupDialog.tsx');
  const markup = renderToStaticMarkup(createElement(EmbeddingSetupDialog, { mode: 'update' }));
  assert.match(markup, /更新完成前仍可查看现有图谱/);
  assert.match(markup, /type="password"/);
  assert.match(markup, /验证并更新图谱/);
  const draft = { embedding_base_url: 'https://fixture.invalid/v1', embedding_model: 'fixture' };
  const calls = [];
  const controller = new AbortController();
  const run = (answer, signal = controller.signal) => verifyAndSaveEmbedding(draft, signal, () => calls.push('saving'), async (action, args) => {
    calls.push(action);
    assert.deepEqual(args, action === 'diagnose' ? { checks: ['embedding'], draft } : { values: draft });
    return action === 'diagnose' ? { embedding: answer } : {};
  });
  await assert.rejects(run({ ok: false, message: '诊断失败。' }), /诊断失败/);
  assert.deepEqual(calls.splice(0), ['diagnose']);
  await assert.rejects(run({ ok: true }, AbortSignal.abort()), { name: 'AbortError' });
  assert.deepEqual(calls.splice(0), ['diagnose']);
  const connected = await run({ ok: true, dimensions: 3, ms: 12 });
  assert.equal(connected.dimensions, 3);
  assert.deepEqual(calls, ['diagnose', 'saving', 'settings']);
});

test('M1 stays quiet on clean scans and exposes escaped finding locations and focused lines', async () => {
  const { InjectionDetails, PackageSource } = await component('InjectionDetails.tsx');
  const render = props => renderToStaticMarkup(createElement(InjectionDetails, props));
  assert.equal(render({ scan: { clean: true, count: 0, complete: true } }), '');
  assert.equal(render({ scan: { complete: false } }), '');
  const html = render({ onLocate() {}, scan: { count: 1, findings: [
    { file: 'scripts/fixture.py', line: 3, rule_id: 'SN-INJ-007', message_zh: '脚本读取配置', excerpt: '<fixture>' },
  ] } });
  assert.match(html, /<button[^>]*>scripts\/fixture.py:3<\/button>/);
  assert.match(html, /&lt;fixture&gt;/);
  const source = renderToStaticMarkup(createElement(PackageSource, { source: 'first\nsecond', file: 'SKILL.md', line: 2 }));
  assert.match(source, /is-highlighted[^>]*><span[^>]*>2<\/span>second/);
});

test('M2 renders profile evidence and warnings and hides both additions for clean or disabled state', async t => {
  const { ValidationDetails } = await component('ProfileDetails.tsx');
  const warning = renderToStaticMarkup(createElement(ValidationDetails, { value: { valid: true, errors: [], warnings: ['描述超过 500 字符'] } }));
  assert.match(warning, /结构校验（1）/);
  assert.match(warning, /描述超过 500 字符/);
  assert.equal(renderToStaticMarkup(createElement(ValidationDetails, { value: { valid: true, errors: [], warnings: [] } })), '');
  const { SkillInspector, loadFeatures } = await component('upstream/src/Inspectors.tsx');
  const skill = { id: 'demo', name: 'demo', source: 'first\nsecond', profile: { scenarios: [
    { name: '归档报告', before: [{ text: '已有草稿', evidence: [{ line: 1 }] }], after: [{ text: '待复核报告', evidence: [{ line: 2 }] }] },
  ] } };
  const view = () => renderToStaticMarkup(createElement(SkillInspector, { skill, dataset: { skills: [skill] }, related: [], onFocus() {} }));
  assert.match(view(), /使用场景[\s\S]*归档报告[\s\S]*已有草稿[\s\S]*>L1<[\s\S]*待复核报告[\s\S]*>L2</);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: { profileScenariosAndValidation: false } }));
  await loadFeatures();
  assert.doesNotMatch(view(), /归档报告|结构校验/);
});

test('M3 waits for confirmation before starting a staged model assessment', async () => {
  const { PreviewEvaluation } = await component('PreviewEvaluation.tsx');
  const props = { previewId: 'fixture', target: {}, draft: true, renderReport: () => null };
  const idle = renderToStaticMarkup(createElement(PreviewEvaluation, props));
  assert.match(idle, /评估草稿/);
  assert.doesNotMatch(idle, /开始评估/);
  const confirm = renderToStaticMarkup(createElement(PreviewEvaluation, { ...props, confirmInitially: true }));
  assert.match(confirm, /本次质量评估将使用所选模型[\s\S]*开始评估[\s\S]*返回/);
});

test('M4 displays only available results and removes diagnostic controls when disabled', async t => {
  const { DiagnosticResults } = await component('SettingsDiagnostics.tsx');
  assert.equal(renderToStaticMarkup(createElement(DiagnosticResults, { results: {} })), '');
  assert.match(renderToStaticMarkup(createElement(DiagnosticResults, { results: {
    catalog: { ok: true, ms: 31 }, github: { ok: true, limit: 60, remaining: 12, authenticated: false },
  } })), /目录服务正常（31 ms） · GitHub 匿名请求剩余配额 12 \/ 60/);
  const { Settings, loadFeatures } = await component('Settings.tsx');
  const html = () => renderToStaticMarkup(createElement(Settings, { active: true }));
  assert.match(html(), /检查网络与配额/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: { settingsDiagnostics: false } }));
  await loadFeatures();
  assert.doesNotMatch(html(), /检查网络与配额|测试连接/);
});

test('M5 wraps CJK labels, bounds zoom and groups up to 60 skills with isolated skills last', async () => {
  const { graphLabel, zoomGraph, initialViewport, allGraphLayout } = await component('graphLayout.ts');
  const label = graphLabel({ name: '用于自动整理各部门季度报告并生成分析摘要的技能' });
  assert.equal(label.length, 2);
  assert.ok(label[0].length <= 9 && label[1].endsWith('…'));
  assert.equal(zoomGraph(initialViewport, 20, { x: 30, y: 0 }).scale, 2.2);
  assert.equal(zoomGraph(initialViewport, 0.1, { x: 0, y: 0 }).scale, 0.6);
  const skills = Array.from({ length: 75 }, (_, index) => ({ id: String(index) }));
  const result = allGraphLayout({ skills, relations: [{ source: '4', target: '5' }, { source: '0', target: '1' }] }, '5');
  assert.deepEqual(result.skills.slice(0, 4).map(skill => skill.id), ['5', '4', '0', '1']);
  assert.equal(result.positions.size, 60);
  assert.ok(result.positions.get('2').y > result.isolationLabelY);
});

test('M5 describes an empty relation graph and restores the original view when disabled', async t => {
  const { GraphView, loadFeatures } = await component('upstream/src/GraphView.tsx');
  const skills = [{ id: 'main', name: 'main' }, { id: 'other', name: 'other' }];
  const view = () => renderToStaticMarkup(createElement(GraphView, { dataset: { skills, relations: [] }, depth: 1, selectedSkillId: 'main' }));
  assert.match(view(), /暂无关联技能/);
  assert.doesNotMatch(view(), /查看技能：other/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: { enhancedGraphView: false } }));
  await loadFeatures();
  assert.doesNotMatch(view(), /暂无关联技能|graph-viewport-actions/);
  assert.match(view(), /查看技能：other/);
});

test('M6 adds the full path tooltip and semantic text styling only when enabled', async t => {
  const { SkillPath, EvaluationLevel, loadFeatures } = await component('WorkbenchPolish.tsx');
  const path = () => renderToStaticMarkup(createElement(SkillPath, { path: '/example/skills/fixture/SKILL.md' }));
  const level = () => renderToStaticMarkup(createElement(EvaluationLevel, { value: { level: 'Poor' } }));
  assert.match(path(), /title="\/example\/skills\/fixture\/SKILL.md".*复制路径/);
  assert.match(level(), /data-level="Poor">较弱/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: { workbenchPolish: false } }));
  await loadFeatures();
  assert.doesNotMatch(path(), /title=|复制路径/);
  assert.equal(level(), '<span>较弱</span>');
});

test('M7 renders text markdown while escaping raw HTML and unsafe URL schemes', async () => {
  const { MarkdownPreview } = await component('MarkdownPreview.tsx');
  const html = renderToStaticMarkup(createElement(MarkdownPreview, { source: [
    '---', 'name: fixture', '---', '# Report', '', '- **Review**', '',
    '<script>window.fixture()</script><img onerror="fixture()">',
    '[Read](https://example.com/read) [Bad](javascript:fixture)',
  ].join('\n') }));
  assert.match(html, /<h2>Report<\/h2>.*<li><strong translate="no">Review<\/strong><\/li>/);
  assert.match(html, /&lt;script&gt;.*&lt;img/);
  assert.match(html, /href="https:\/\/example.com\/read"[^>]+rel="noreferrer"/);
  assert.doesNotMatch(html, /<script|<img|href="javascript:|name: fixture/);
});

test('M7 bounds repository repetition and formats star counts', async () => {
  const { starLabel, foldRepositories } = await component('catalogPresentation.ts');
  const skills = ['a/x/one', 'a/x/two', 'a/X/three', 'b/y/other'].map(path => ({ skill_url: 'https://github.com/' + path }));
  assert.deepEqual(foldRepositories(skills, new Set()).visible, [skills[0], skills[1], skills[3]]);
  assert.deepEqual(foldRepositories(skills, new Set(['a/x'])).visible, skills);
  assert.equal(starLabel(372974), '373k');
  assert.equal(starLabel(1200), '1.2k');
  assert.equal(starLabel(800), '800');
});

test('keyword pagination keeps server pages intact and uses exact totals when available', async () => {
  const { catalogPage } = await component('catalogPresentation.ts');
  const first = { mode: 'keyword', limit: 18, page: 1, skills: Array(18).fill({}) };
  const pages = changes => catalogPage({ ...first, ...changes }).pagination;
  assert.equal(catalogPage({ ...first, page: 2, total: 36 }).skills, first.skills);
  assert.deepEqual(pages({ total: 516993 }), { label: '第 1 / 28,722 页', previous: null, hasNext: true });
  assert.deepEqual(pages({ total: 36, page: 2 }), { label: '第 2 / 2 页', previous: 1, hasNext: false });
  for (const total of [0, 2, 18]) assert.equal(pages({ total, skills: Array(total).fill({}) }), undefined);
  assert.deepEqual(pages({}), { label: '第 1 页', previous: null, hasNext: true });
  assert.deepEqual(pages({ page: 2, skills: [] }), { label: '第 2 页', previous: 1, hasNext: false });
  assert.deepEqual(pages({ page: 7, total: 19, skills: [] }), { label: '第 7 页', previous: 2, hasNext: false });
});

test('semantic pagination splits one ranked response into 18-item pages using the returned matches', async () => {
  const { catalogPage } = await component('catalogPresentation.ts');
  for (const count of [0, 1, 18, 19, 36, 51, 100]) {
    const skills = Array.from({ length: count }, (_, index) => `skill-${index + 1}`);
    const pages = Math.max(1, Math.ceil(count / 18));
    const seen = [];
    for (let page = 1; page <= pages; page++) {
      const view = catalogPage({ mode: 'vector', skills, page, limit: 100 });
      assert.equal(view.skills.length, Math.min(18, count - seen.length));
      seen.push(...view.skills);
      assert.deepEqual(view.pagination, pages === 1 ? undefined : {
        label: `第 ${page} / ${pages} 页`, previous: page > 1 ? page - 1 : null, hasNext: page < pages,
      });
    }
    assert.deepEqual(seen, skills);
  }
});

test('M8 accepts the native settled tool block, displays route states, and falls back on malformed output', async () => {
  const { ChatToolView, readToolView } = await component('chat/ToolView.tsx');
  const props = { tool: 'skillnet_route', context: {}, css: '', sessionId: 'session-fixture' };
  const block = result => ({ kind: 'tool-call', content: [{ type: 'text', text: JSON.stringify(result) }] });
  assert.equal(readToolView(props.tool, { phase: 'preparing' }).loading, true);
  assert.equal(readToolView(props.tool, { block: { argsRaw: '{}' } }).loading, true);
  for (const [status, summary] of [['recommended', /推荐 1 项/], ['loaded', /已加载 1 项/], ['blocked', /1 项未能加载/], ['needs_library', /请选择技能库/]]) {
    const value = { status, library: { id: 'lib', name: '测试库' }, resumeId: 'fixture', skills: [{ skill_id: 'demo', name: 'demo' }],
      blocked: status === 'blocked' ? [{ skillId: 'demo', canInstallToPersonal: true }] : [] };
    const html = renderToStaticMarkup(createElement(ChatToolView, { ...props, phase: 'started', block: block(value) }));
    assert.match(html, summary);
    if (status === 'blocked') assert.match(html, /安装到个人技能库/);
    if (status === 'recommended') assert.match(html, /添加到对话草稿/);
  }
  const library = { id: 'reports', name: '报表分析' };
  const direct = { status: 'loaded', library, skills: [{ skill_id: 'demo', name: 'demo', reason: '核对报表口径。', libraryId: library.id }],
    loaded: [{ skillId: 'demo', library, loadMode: 'direct' }] };
  const render = value => renderToStaticMarkup(createElement(ChatToolView, { ...props, block: block(value) }));
  assert.match(render(direct), /已加载 1 项技能[\s\S]*<strong>demo<\/strong>[\s\S]*<small translate="no">核对报表口径。<\/small>/);
  assert.doesNotMatch(render(direct), /跨库直载|安装到个人技能库/);
  assert.match(render({ ...direct, library: null, libraryScope: 'combine', libraries: [library] }), /<strong>demo<\/strong><span class="dsh-skillnet-tool-lib">报表分析<\/span>/);
  const spilled = { ...block(direct), meta: { skillnetRoute: direct }, content: [{ type: 'text', text: 'Long tool output saved to file.' }] };
  assert.match(renderToStaticMarkup(createElement(ChatToolView, { ...props, block: spilled })), /已加载 1 项技能[\s\S]*<small translate="no">核对报表口径。<\/small>/);
  const invalid = renderToStaticMarkup(createElement(ChatToolView, { ...props, block: block({ nonsense: true }) }));
  assert.match(invalid, /无法读取结果/);
  assert.match(invalid, /查看原始数据/);
});

test('M9 keeps the selected order, bounds multi-select, and only highlights supplied graph nodes', async () => {
  const { pickGraphSkill } = await component('GraphCompose.tsx');
  const original = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(pickGraphSkill(original, 'f'), original);
  assert.deepEqual(pickGraphSkill(original, 'b'), ['a', 'c', 'd', 'e']);
  assert.deepEqual(pickGraphSkill(['b'], 'a'), ['b', 'a']);
  const { GraphView } = await component('upstream/src/GraphView.tsx');
  const skills = ['a', 'b', 'c'].map(id => ({ id, name: id }));
  const html = renderToStaticMarkup(createElement(GraphView, { dataset: { skills, relations: [] }, selectedSkillId: 'a', depth: 1, highlighted: ['b'] }));
  assert.match(html, /graph-node[^"]*is-located[^"]*"[^>]*aria-label="查看技能：b"/);
  assert.doesNotMatch(html, /查看技能：c/);
});

test('M10 filters local skill names and descriptions without a model', async () => {
  const { filterQuickSkills } = await component('chat/QuickSkills.tsx');
  const a = { name: 'report-check', description: '核对报表' };
  const b = { name: 'paper-outline', description: '准备论文结构' };
  assert.deepEqual(filterQuickSkills([a, b], 'REPORT'), [a]);
  assert.deepEqual(filterQuickSkills([a, b], '论文'), [b]);
  assert.deepEqual(filterQuickSkills([a, b], 'missing'), []);
});

test('M11 usage overview shows a plain empty state and links to recorded skills', async () => {
  const { UsageOverview } = await component('UsageDialog.tsx');
  const result = { total: 2, graphed: 1, evaluated: 0, recorded: false, frequent: [], unused: [], pairs: [] };
  const render = current => renderToStaticMarkup(createElement(UsageOverview, { result: current }));
  assert.match(render(result), /共 2 个技能[^<]*已建图 1[^<]*已评估 0/);
  assert.match(render(result), /暂无技能活动记录/);
  const html = render({ ...result, recorded: true, frequent: [{ id: 'fixture', name: 'Fixture', count: 3 }] });
  assert.match(html, /被推荐、被加载或加入对话草稿/);
  assert.match(html, /<button[^>]*><span translate="no">Fixture<\/span><small>3 次<\/small>/);
  assert.doesNotMatch(html, /暂无技能活动记录/);
});

test('M12 editor presents the current source and waits for changed text', async () => {
  const { DraftEditor } = await component('DraftEditor.tsx');
  const html = renderToStaticMarkup(createElement(DraftEditor, { source: '# Local edit\n', busy: false }));
  assert.match(html, /<textarea[^>]*># Local edit/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>保存修改/);
});

test('M13 wizard describes missing dependencies and its gate skips the status request when disabled', async t => {
  const { SetupWizard, runtimeReport } = await component('SetupWizard.tsx');
  const render = changes => renderToStaticMarkup(createElement(SetupWizard, { report: {
    ready: false, canInstall: false, ...changes,
  } }));
  for (const pythonVersion of [null, '3.9.6']) {
    const missing = render({ pythonVersion, reason: '未检测到可用的 Python 环境。',
      guidance: 'SkillNet 需要 Python 3.10 或更高版本。安装或更新 Python 后，点击「重新检测」。' });
    assert.match(missing, /初始化 SkillNet/);
    assert.match(missing, /<strong>未检测到可用的 Python 环境。<\/strong>/);
    assert.match(missing, /<small>SkillNet 需要 Python 3\.10 或更高版本。安装或更新 Python 后，点击「重新检测」。<\/small>/);
    assert.doesNotMatch(missing, /3\.9\.6|uv|开始安装|下载源|<a |代理|手动指定/);
  }
  const ready = render({ canInstall: true, reason: '需要安装 SkillNet Python 依赖。' });
  assert.match(ready, /开始安装/);
  assert.match(ready, /国内镜像/);
  assert.doesNotMatch(ready, /重新检测|uv|代理/);
  const configured = render({ reason: '指定的环境中未检测到可用的 SkillNet SDK 0.1.5。' });
  assert.match(configured, /未检测到可用的 SkillNet SDK 0\.1\.5/);
  assert.doesNotMatch(configured, /未检测到可用的 Python|安装或更新 Python|开始安装/);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(url);
    return Response.json({ ok: true, data: { runtimeBootstrapWizard: false } });
  });
  assert.equal(await runtimeReport(), null);
  assert.deepEqual(calls, ['api/skillnet/features']);
});

test('M14 follows DSH locale changes and leaves editor values and source lines intact', async t => {
  const { followHostLocale, translateUI, skillnetElement, loadFeatures } = await component('i18n.ts');
  let language = 'zh';
  let listener;
  let registered;
  const ctx = {
    getSnapshot: () => ({ active: language }),
    subscribe: next => { listener = next; return () => { listener = undefined; }; },
    register: (name, values) => { registered = { name, values }; },
  };
  const stop = followHostLocale(ctx);
  assert.equal(registered.name, 'skillnet');
  assert.equal(registered.values.en['准备 Python 环境'], 'Set up Python');
  assert.equal(translateUI('我的技能库'), '我的技能库');
  language = 'en-US'; listener();
  assert.equal(translateUI('我的技能库'), 'My library');
  assert.equal(translateUI('疑似提示注入（2 处）'), 'Possible prompt injection (2)');
  assert.equal(translateUI('SkillNet · 示例库 · 推荐 2 项技能'), 'SkillNet · 示例库 · Skills recommended: 2');
  assert.equal(translateUI('8 行'), '8 lines');
  assert.equal(translateUI('已复用 4，本次分析 2，待重试 1'), 'Reused: 4, analyzed: 2, to retry: 1');
  assert.equal(translateUI('可更新至 v0.7.1（当前版本 v0.7.0）。'), 'Version v0.7.1 is available. Current version: v0.7.0.');
  assert.equal(translateUI('此技能将从「设置」添加到对话草稿，已有输入将保留。'), 'This skill will be added from “设置” to the conversation draft. Your existing text will be kept.');
  assert.equal(translateUI('任务过程与结果'), 'Task steps and outcome');
  assert.deepEqual(new Set(Object.keys(registered.values.en)), new Set(Object.keys(registered.values.zh)));
  for (const [key, value] of Object.entries(registered.values.en)) {
    assert.deepEqual(new Set(value.match(/\{\d+\}/g)), new Set(key.match(/\{\d+\}/g)), key);
  }
  assert.equal(translateUI('第 1 / 28,722 页'), 'Page 1 of 28,722');
  assert.deepEqual(skillnetElement('button', { 'aria-label': '保存修改' }, '保存修改').props, { 'aria-label': 'Save changes', children: 'Save changes' });
  assert.equal(skillnetElement('span', { translate: 'no' }, '保存修改').props.children, '保存修改');
  assert.equal(skillnetElement('textarea', { value: '创建', placeholder: '描述任务' }).props.value, '创建');
  language = 'zh'; listener();
  assert.equal(translateUI('我的技能库'), '我的技能库');
  stop();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, data: { i18nFollowHost: false } }));
  await loadFeatures();
  language = 'en';
  assert.equal(followHostLocale(ctx), undefined);
  assert.equal(translateUI('我的技能库'), '我的技能库');
});

test('RoutingSwitch renders default enabled/disabled states with hover info tooltip', async () => {
  const { RoutingSwitch } = await component('RoutingSwitch.tsx');
  const on = renderToStaticMarkup(createElement(RoutingSwitch, { enabled: true, onToggle() {} }));
  assert.match(on, /role="switch"[^>]*aria-checked="true"/);
  assert.match(on, /data-enabled="true"/);
  assert.match(on, /<span class="dsh-routing-label">路由<\/span>/);
  assert.match(on, /aria-label="关于技能路由"/);
  assert.match(on, /role="tooltip"[\s\S]*技能路由[\s\S]*SkillNet 根据当前任务选择技能库并匹配技能。你也可以指定技能库，或让它跨库组合技能。<\/span>/);
  assert.doesNotMatch(on, /·|自动路由/);
  const off = renderToStaticMarkup(createElement(RoutingSwitch, { enabled: false, onToggle() {} }));
  assert.match(off, /role="switch"[^>]*aria-checked="false"/);
  assert.match(off, /data-enabled="false"/);
});

test('BuildProgress formats durations, calculates stage percentages, and renders live monitor views', async () => {
  const { formatBuildDuration, buildProgressPercent, summarizeBuildTask, BuildProgressBar, BuildProgressDialog } = await component('BuildProgress.tsx');
  assert.equal(formatBuildDuration(42), '42 秒');
  assert.equal(formatBuildDuration(120), '2 分钟');
  assert.equal(formatBuildDuration(135), '2 分 15 秒');
  assert.equal(formatBuildDuration(3660), '1 小时 1 分');

  assert.equal(buildProgressPercent({ stage: 'planning', totalSkills: 100, profilesDone: 0, profilesCached: 0, profilesGenerated: 0, profilesFailed: 0 }), 5);
  assert.equal(buildProgressPercent({ stage: 'profiles', totalSkills: 100, profilesDone: 50, profilesCached: 20, profilesGenerated: 30, profilesFailed: 0 }), 28);
  assert.equal(buildProgressPercent({ stage: 'relations', totalSkills: 100, profilesDone: 100, profilesCached: 50, profilesGenerated: 50, profilesFailed: 0, relationsTotal: 40, relationsDone: 20 }), 80);
  assert.equal(buildProgressPercent({ stage: 'completed', totalSkills: 100, profilesDone: 100, profilesCached: 50, profilesGenerated: 50, profilesFailed: 0 }), 100);

  const killedSummary = summarizeBuildTask({
    status: 'killed',
    durationSeconds: 75,
    progressDetail: { stage: 'killed', totalSkills: 200, profilesDone: 120, profilesCached: 40, profilesGenerated: 80, profilesFailed: 0 },
  });
  assert.equal(killedSummary.durationText, '1 分 15 秒');
  assert.match(killedSummary.progressText, /已分析 120\/200/);
  assert.match(killedSummary.progressText, /进度已保存/);

  const runningTask = {
    id: 'task-1',
    status: 'running',
    startedAt: new Date(Date.now() - 15_000).toISOString(),
    progressDetail: {
      stage: 'profiles',
      totalSkills: 600,
      profilesDone: 240,
      profilesCached: 100,
      profilesGenerated: 140,
      profilesFailed: 0,
      currentSkill: 'variance-analysis',
      concurrency: 6,
      maxConcurrency: 8,
      rateLimitWaitSec: 12,
      elapsedSeconds: 15,
    },
  };
  const bar = renderToStaticMarkup(createElement(BuildProgressBar, { task: runningTask, onExpand() {}, onCancel() {} }));
  assert.match(bar, /分析技能/);
  assert.match(bar, /240\/600/);
  assert.match(bar, /variance-analysis/);
  assert.match(bar, /6 并发/);
  assert.match(bar, /12 秒后重试/);
  assert.doesNotMatch(bar, /·/);

  const dialog = renderToStaticMarkup(createElement(BuildProgressDialog, { open: true, libraryName: '学术绘图', task: runningTask, onClose() {}, onCancel() {} }));
  assert.match(dialog, /建图进度/);
  assert.match(dialog, /学术绘图/);
  assert.match(dialog, /6 \/ 8/);
  assert.match(dialog, /已复用 100，本次分析 140/);
  assert.match(dialog, /服务繁忙，12 秒后继续/);
  assert.match(dialog, /进度会自动保存/);
  assert.doesNotMatch(dialog, /·/);
});

test('PluginUpdate renders nav pill and Settings card across update states', async () => {
  const { PluginUpdateNavPill, PluginUpdateCard } = await component('PluginUpdate.tsx');
  const base = {
    packageName: 'skillnet-dsh',
    currentVersion: '0.7.0',
    latestVersion: '0.7.0',
    targetVersion: null,
    installKind: 'npm',
    compatibility: { status: 'not_needed', hostVersion: '0.2.2-rc.5', requiredDsh: null },
    lastCheckedAt: '2026-12-01T00:00:00Z',
    stale: false,
    canApply: false,
    requiresRestart: false,
    canReload: false,
    reason: null,
    job: null,
  };
  // Up to date: nav pill stays hidden, Settings card shows current version and check button.
  assert.equal(renderToStaticMarkup(createElement(PluginUpdateNavPill, { stateOverride: { ...base, status: 'up_to_date' } })), '');
  const upToDateCard = renderToStaticMarkup(createElement(PluginUpdateCard, { stateOverride: { ...base, status: 'up_to_date' } }));
  assert.match(upToDateCard, /已是最新/);
  assert.match(upToDateCard, /检查更新/);
  assert.doesNotMatch(upToDateCard, /·/);

  // Available update: nav pill appears and Settings card offers one-click update.
  const availableState = {
    ...base,
    status: 'available',
    latestVersion: '0.7.1',
    targetVersion: '0.7.1',
    compatibility: { status: 'compatible', hostVersion: '0.2.2-rc.5', requiredDsh: null },
    canApply: true,
  };
  const pill = renderToStaticMarkup(createElement(PluginUpdateNavPill, { stateOverride: availableState }));
  assert.match(pill, /更新 v0\.7\.1/);
  const availableCard = renderToStaticMarkup(createElement(PluginUpdateCard, { stateOverride: availableState }));
  assert.match(availableCard, /立即更新/);
  assert.match(availableCard, /可更新至 v0\.7\.1/);
  assert.doesNotMatch(availableCard, /·/);

  // Restart required: shows restart prompt and hides update button.
  const restartState = {
    ...availableState,
    status: 'restart_required',
    canApply: false,
    requiresRestart: true,
    job: { id: 'j1', fromVersion: '0.7.0', targetVersion: '0.7.1', phase: 'installed', message: null, error: null, rollback: null },
  };
  assert.match(renderToStaticMarkup(createElement(PluginUpdateNavPill, { stateOverride: restartState })), /重启 DSH 生效/);
  assert.match(renderToStaticMarkup(createElement(PluginUpdateCard, { stateOverride: restartState })), /退出并重新打开 DeepSeek Harness/);

  // Failed with rollback restored: shows error, rollback reassurance and retry button.
  const failedState = {
    ...availableState,
    status: 'failed',
    job: { id: 'j2', fromVersion: '0.7.0', targetVersion: '0.7.1', phase: 'failed', message: null, error: { code: 'HOST_UPDATE_FAILED', message: '下载失败' }, rollback: 'restored' },
  };
  const failedCard = renderToStaticMarkup(createElement(PluginUpdateCard, { stateOverride: failedState }));
  assert.match(failedCard, /下载失败/);
  assert.match(failedCard, /已自动恢复至原版本 v0\.7\.0/);
  assert.match(failedCard, /重试更新/);
});
