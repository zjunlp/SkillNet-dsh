import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createWorkspaceSettings } from '../src/workspace/settings.js';
import { createMutationQueue } from '../src/storage.js';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { englishText } from '../src/localize.js';
import zh from '../locale/zh.json' with { type: 'json' };
import en from '../locale/en.json' with { type: 'json' };

// Use the same JSX factory as the shipped panel, including the imported graph UI.
async function desktopComponents() {
  const root = fileURLToPath(new URL('../client/', import.meta.url));
  const { outputFiles } = await build({
    stdin: { resolveDir: root, contents: [
      'i18n', 'api', 'Settings', 'BuildProgress', 'TaskList', 'SetupWizard', 'UsageDialog', 'chat/ToolView',
      'EvaluationReport', 'upstream/src/GraphView', 'catalogPresentation', 'InjectionDetails',
    ].map(file => "export * from './" + file + "';").join('\n') },
    loader: { '.css': 'text' }, bundle: true, write: false, platform: 'node', format: 'cjs',
    tsconfigRaw: { compilerOptions: { jsx: 'react' } }, external: ['react', 'react-dom'],
    jsxFactory: 'skillnetElement', jsxFragment: 'React.Fragment', inject: [root + 'react-shim.ts'],
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  return module.exports;
}

const chinese = /[\u3400-\u9fff]/;
const render = (component, props) => renderToStaticMarkup(createElement(component, props));

test('dictionaries have matching labels and placeholders, including validation and progress', () => {
  assert.deepEqual(new Set(Object.keys(en.ui)), new Set(Object.keys(zh.ui)));
  for (const [key, translation] of Object.entries(en.ui)) {
    assert.ok(translation.trim(), key);
    assert.doesNotMatch(translation, chinese, key);
    const placeholders = text => new Set(text.match(/\{\d+\}/g) || []);
    assert.deepEqual(placeholders(translation), placeholders(key), key);
  }
  const examples = [
    '正在评估技能', '正在判断关系：report-check、weekly-notes', '正在复核剩余 3 对候选：a、b',
    '正在批量判断关系：summary（4 个候选）', '模型请求过密，等待 5 秒后2 并发重试',
    '已处理 3 / 7 · 正在评估 report-check', '共 3 项 · 已评估 1 · 失败 1 · 跳过 0 · 待评估 1',
    '向量模型维度已改变，正在重算缓存', '技能库「我的技能库」', '来源：report-check',
    '已读取 briefing.pdf，仅保留前 50,000 字符', '已保存的进度', '本次仅复核 3 对关系，共耗时 5 s。',
    '正在自动切换至阿里云镜像重试安装…', '技能未通过结构校验：YAML 元数据区未闭合。',
    '关键词检索服务拒绝访问，请检查访问权限。', '语义检索响应超时，请稍后重试。',
    '已跳过 1 个无法读取的技能，图谱不完整。', '关闭批量评估', '正在提取画像：report-check',
    '任务不存在或不属于当前会话。\n技能文件有变化，请先重新建图。',
  ];
  for (const example of examples) assert.doesNotMatch(englishText(example), chinese, example);
  assert.equal(englishText('技能库「设置」'), 'Library “设置”');
});

test('plugin language stays independent and applies to requests until the user resumes following DSH', async t => {
  const ui = await desktopComponents();
  let active = 'zh-CN', onChange, lastLocale, fail = false;
  const stop = ui.followHostLocale({ getSnapshot: () => ({ active }), subscribe: fn => { onChange = fn; return () => {}; } });
  t.after(stop);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    lastLocale = options.headers['x-skillnet-locale'];
    if (fail) return Response.json({ ok: false, error: { message: 'Write failed' } }, { status: 400 });
    return Response.json({ ok: true, data: JSON.parse(options.body) });
  });
  const checked = () => render(ui.Settings, { active: true }).match(/aria-pressed="true"[^>]*>([^<]+)/)?.[1];
  assert.equal(checked(), '跟随 DSH');
  ui.restoreLanguagePreference('en');
  assert.equal(checked(), 'English');
  await ui.api('start', {});
  assert.equal(lastLocale, 'en-US');
  active = 'en-US'; onChange();
  await ui.chooseLanguage('zh');
  assert.equal(checked(), '中文');
  await ui.api('start', {});
  assert.equal(lastLocale, 'zh-CN');
  active = 'zh-CN'; onChange();
  active = 'en-US'; onChange();
  assert.equal(checked(), '中文');
  fail = true;
  await assert.rejects(ui.chooseLanguage('auto'), /Write failed/);
  assert.equal(checked(), '中文');
  fail = false;
  await ui.chooseLanguage('auto');
  assert.equal(checked(), 'Follow DSH');
  active = 'zh-CN'; onChange();
  assert.equal(checked(), '跟随 DSH');
  await ui.chooseLanguage('en');
  ui.restoreLanguagePreference('zh');
  assert.equal(checked(), 'English');
});

test('the language preference shares the settings queue without sending it to the SDK', async () => {
  let data = { model: 'fixture', features: { m4: false } };
  const state = { read: async () => structuredClone(data), save: async (_, value) => { data = value; }, serial: createMutationQueue() };
  const settings = createWorkspaceSettings({ credentials: { resolve: () => null } }, request => request, '', state, {});
  await assert.rejects(settings.setLanguage('unknown'), /插件语言/);
  await Promise.all([settings.setLanguage('en'), settings.routingConfig({ enabled: false })]);
  assert.deepEqual(data, { model: 'fixture', features: { m4: false }, ui_language: 'en', routing_enabled: false });
  const request = await settings.configured({ action: 'settings' });
  assert.equal(request._settings.ui_language, undefined);
  await settings.setLanguage('auto');
  assert.deepEqual(data, { model: 'fixture', features: { m4: false }, routing_enabled: false });
});

test('desktop locale switches translate labels, accessible names and reports while preserving source material', async () => {
  const ui = await desktopComponents();
  let active = 'zh-CN';
  let onChange;
  const stop = ui.followHostLocale({ getSnapshot: () => ({ active }), subscribe: fn => { onChange = fn; return () => {}; } });
  try {
    const graph = { selectedSkillId: 'check', depth: 1, dataset: {
      skills: [{ id: 'check', name: 'check' }, { id: 'notes', name: 'notes' }],
      relations: [{ id: 'pair', source: 'check', target: 'notes', type: 'compose_with', contexts: [] }],
    } };
    const task = { status: 'running', progressDetail: { stage: 'relations', profilesDone: 8, totalSkills: 8,
      profilesGenerated: 5, profilesCached: 3, profilesFailed: 0, relationsDone: 3,
      relationsTotal: 10, relationsJudged: 3, concurrency: 2, rateLimitWaitSec: 4, elapsedSeconds: 76 } };
    const report = { task: { result: { safety: { level: 'Average', reason: 'Reason' }, prompt_injection_scan: {
      count: 1, findings: [{ file: 'SKILL.md', line: 5, rule_id: 'SN-INJ-002', message: 'Review the instructions', message_zh: '试图指定评估结果' }],
    } } } };
    assert.match(render(ui.GraphView, graph), /check 可组合 notes/);
    assert.match(render(ui.EvaluationReport, report), /试图指定评估结果/);
    assert.equal(ui.categoryLabel('Research'), '科研');
    active = 'en-GB'; onChange();
    assert.equal(ui.translateUI(ui.categoryLabel('Productivity')), 'Productivity');
    assert.equal(ui.categoryLabel('Custom label'), 'Custom label');
    const markup = [
      render(ui.GraphView, graph),
      render(ui.BuildProgressDialog, { open: true, libraryName: '我的技能库', task }),
      render(ui.BuildProgressBar, { task }),
      render(ui.SkippedSources, { items: [{ id: 'missing', message: '所选路径不是目录。' }] }),
      render(ui.SetupWizard, { report: { canInstall: true, ready: false } }),
      render(ui.EvaluationReport, report),
      render(ui.UsageOverview, { result: { total: 1, graphed: 1, evaluated: 1, frequent: [{ name: 'check', id: 'check', count: 4 }], unused: [] } }),
      render(ui.ChatToolView, { tool: 'skillnet_route', block: { kind: 'result', meta: { skillnetRoute: {
        library: { name: '我的技能库' }, status: 'blocked', skills: [{ name: 'check', skill_id: 'check' }],
        blocked: [{ skillId: 'check', message: '需安装到个人库。' }],
      } } } }),
    ].join('\n');
    assert.doesNotMatch(markup, chinese, markup.match(/.{0,20}[\u3400-\u9fff].{0,40}/g)?.join('\n'));
    assert.match(markup, /aria-label="check Works with notes"/);
    assert.match(markup, /Review the instructions/);
    assert.match(markup, /Install this skill in your personal library/);
    assert.match(render(ui.PackageSource, { file: 'SKILL.md', source: '设置\n创建\n保存修改' }), /设置[\s\S]*创建[\s\S]*保存修改/);
    assert.match(render(ui.EvaluationReport, { task: { result: { safety: { reason: '保存修改' } } } }), /保存修改/);
    active = 'zh'; onChange();
    assert.match(render(ui.GraphView, graph), /check 可组合 notes/);
  } finally {
    stop();
  }
});
