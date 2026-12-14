// Screenshot the real plugin in an isolated, locally seeded DeepSeek Harness desktop.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import en from '../locale/en.json' with { type: 'json' };

const readmeViews = [
  { capture: 'relation', asset: 'skill-graph' },
  { capture: 'route', asset: 'chat-routing' },
];
const themes = ['light', 'dark'];
const editions = [
  { language: 'en', directory: 'en', readme: 'README.md' },
  { language: 'zh', directory: 'zh-CN', readme: 'README_zh.md' },
];

// Validate both editions before replacing the published screenshots.
export async function publishReadme(root, run) {
  const files = [];
  for (const { language, directory, readme } of editions) {
    const dir = 'docs/screenshots/' + directory;
    const markdown = await readFile(join(root, readme), 'utf8');
    const references = new Set(Array.from(
      markdown.matchAll(/(?:src|srcset)="\.\/(docs\/screenshots\/[^"]+)"/g), match => match[1],
    ));
    const screenshots = readmeViews.flatMap(({ capture, asset }) => themes.map(theme => ({
      source: `${capture}-${theme}.png`,
      target: `${dir}/${asset}-${theme}.png`,
    })));
    assert.deepEqual(references, new Set(screenshots.map(({ target }) => target)), readme + ' screenshot references');

    await run(['--readme=' + language]);
    const archive = join(root, '.dev/showcase', language);
    const report = JSON.parse(await readFile(join(archive, 'capture.json'), 'utf8'));
    assert.deepEqual(report.failures, []);
    for (const { source, target } of screenshots) {
      assert.ok(report.captures.includes(source), 'Missing ' + language + ' screenshot: ' + source);
      files.push({ target, png: await readFile(join(archive, source)) });
    }
  }
  for (const { target, png } of files) {
    const path = join(root, target);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, png);
  }
  console.log('Saved ' + files.length + ' localized 2× screenshots.');
}

export async function switchLanguage(page, language) {
  const active = await page.evaluate(() => document.documentElement.lang);
  if (active.startsWith(language)) return;
  await page.getByRole('button', { name: /账号菜单|Account menu/ }).click();
  await page.getByRole('menuitem', { name: /^(设置|Settings)$/ }).click();
  const english = language === 'en';
  await page.getByText(english ? '中文' : 'English', { exact: true }).last().click();
  await page.getByText(english ? 'English' : '中文', { exact: true }).last().click();
  await page.waitForFunction(lang => document.documentElement.lang.startsWith(lang), language);
  await page.keyboard.press('Escape');
}

export async function captureReadme({ page, panel, nav, language, runtimeMissing, output, captures, setBuildMode, setStage }) {
  const english = language === 'en';
  const ui = key => {
    if (english) assert.ok(en.ui[key], 'Missing English translation: ' + key);
    return english ? en.ui[key] : key;
  };
  const button = (element, label) => element.getByRole('button', { name: ui(label), exact: true });
  const go = label => button(nav, label).click();
  const close = () => page.keyboard.press('Escape');
  const untranslated = [];
  await page.setViewportSize({ width: 1760, height: 1050 });
  page.setDefaultTimeout(25_000);

  async function capture(name, locator, leftEdge = locator) {
    setStage(name);
    await locator.waitFor();
    await page.mouse.move(1, 1);
    await page.evaluate(() => document.fonts.ready);
    for (const theme of themes) {
      await page.evaluate(dark => document.body.toggleAttribute('data-ds-dark-theme', dark), theme === 'dark');
      await delay(350);
      const file = name + '-' + theme + '.png';
      const box = await locator.boundingBox();
      assert.ok(box, 'Screenshot area is missing: ' + name);
      const path = join(output, file);
      let width = box.width;
      let png;
      if (leftEdge === locator) {
        png = await locator.screenshot({ path, animations: 'disabled', scale: 'device' });
      } else {
        const left = await leftEdge.boundingBox();
        assert.ok(left && left.x >= box.x, 'Screenshot crop is missing: ' + name);
        width -= left.x - box.x;
        const scroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
        png = await page.screenshot({
          path, animations: 'disabled', scale: 'device',
          clip: { x: left.x + scroll.x, y: box.y + scroll.y, width, height: box.height },
        });
      }
      assert.ok(Math.abs(png.readUInt32BE(16) - width * 2) <= 4 &&
        Math.abs(png.readUInt32BE(20) - box.height * 2) <= 4, 'Expected a native 2× screenshot: ' + file);
      captures.push(file);
    }
    const copy = await locator.evaluate(element => [
      element.innerText,
      ...Array.from(element.querySelectorAll('[placeholder]')).filter(input => input.getClientRects().length && !input.value)
        .map(input => input.placeholder),
    ].join('\n'));
    if (english) {
      const han = copy.split('\n').filter(line => /\p{Script=Han}/u.test(line));
      if (han.length) untranslated.push([name, ...han]);
    } else assert.match(copy, /\p{Script=Han}/u, name);
    console.log(language, name, '2×');
  }

  if (runtimeMissing) {
    await panel.getByRole('heading', { name: ui('初始化 SkillNet'), exact: true }).waitFor();
    await capture('setup', panel.locator('.dsh-setup-card'));
  } else {
    setStage('discover');
    await go('发现');
    const weekly = panel.locator('.dsh-catalog article').filter({ hasText: 'weekly-notes' });
    await button(weekly, '查看').waitFor();
    await weekly.getByText(ui('质量评估'), { exact: true }).click();
    await capture('discover', panel);
    await button(weekly, '查看').click();
    const preview = panel.getByRole('dialog', { name: 'weekly-notes', exact: true });
    await preview.getByRole('heading', { name: english ? 'Weekly summary' : '周报汇总' }).waitFor();
    await button(preview, '确认安装').waitFor();
    await capture('package', preview);
    await close();

    setStage('create');
    await go('创建');
    const create = panel.locator('.dsh-create-page');
    await create.getByText(ui('GitHub 仓库'), { exact: true }).click();
    await create.locator('input[type=url]').fill('https://github.com/example/reports');
    await button(create, '查看草稿').waitFor();
    await capture('create', create);
    await button(create, '查看草稿').click();
    const dialog = panel.getByRole('dialog', { name: 'weekly-notes' });
    await button(dialog, '评估草稿').click();
    await button(dialog, '开始评估').click();
    await dialog.locator('.dsh-evaluation-report').waitFor();
    await capture('evaluation', dialog);
    // Save the source-line jump for the video without adding an extra README asset.
    await dialog.locator('.dsh-injection-details summary').click();
    await dialog.getByRole('button', { name: 'SKILL.md:7', exact: true }).click();
    await dialog.locator('[aria-label="SKILL.md"] .is-highlighted').waitFor();
    await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme'));
    await delay(350);
    await dialog.screenshot({ path: join(output, 'injection-light.png'), animations: 'disabled', scale: 'device' });
    await close();

    setStage('settings');
    await go('设置');
    const settings = panel.locator('.dsh-settings-page');
    await button(settings, '检查网络与配额').click();
    await settings.locator('.dsh-diagnostic-results').waitFor();
    await capture('settings', settings);

    // Change only the plugin, then restore the host setting before the next shot.
    setStage('plugin language');
    const choices = settings.locator('.dsh-language');
    const hostLanguage = await page.evaluate(() => document.documentElement.lang);
    const current = choices.getByRole('button', { pressed: true });
    assert.equal(await current.innerText(), ui('跟随 DSH'));
    await button(choices, english ? '中文' : '英文').click();
    await nav.getByRole('button', { name: english ? '设置' : 'Settings', exact: true }).waitFor();
    assert.equal(await current.innerText(), english ? '中文' : 'English');
    assert.equal(await page.evaluate(() => document.documentElement.lang), hostLanguage);
    await choices.getByRole('button', { name: english ? '跟随 DSH' : 'Follow DSH', exact: true }).click();
    await button(nav, '设置').waitFor();
    assert.equal(await current.innerText(), ui('跟随 DSH'));
    setStage('library');
    await go('我的技能库');
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    const edge = panel.locator('.graph-svg .graph-edge').first();
    await edge.waitFor({ state: 'attached' });
    await capture('library', panel);
    await edge.focus();
    await page.keyboard.press('Enter');
    await panel.locator('.relation-inspector').waitFor();
    await capture('relation', panel.locator('.workspace'), panel.locator('.graph-panel'));
    await button(panel, '使用情况').click();
    const usage = panel.locator('.dsh-usage-dialog');
    await usage.locator('.dsh-usage-bars').waitFor();
    await delay(800);
    await capture('usage', usage);
    await close();

    setStage('build history');
    await go('发现');
    setBuildMode('history');
    await go('我的技能库');
    await button(panel, '建图记录').click();
    const history = panel.getByRole('dialog', { name: ui('建图记录') });
    await history.locator('.dsh-build-timeline').waitFor();
    await capture('build-history', history);
    await close();
    await go('发现');
    setBuildMode('running');
    await go('我的技能库');
    await panel.locator('.dsh-graph-action[data-running=true]').click();
    const monitor = panel.locator('.dsh-build-dialog');
    await monitor.getByText('16/24', { exact: true }).waitFor();
    await capture('build-monitor', monitor);
    await close();
    setBuildMode(null);

    setStage('route');
    const session = page.getByText(english ? 'Demo / loaded' : '示例 / loaded', { exact: true }).first();
    const group = page.getByText('example-project', { exact: true }).first();

    const result = await page.evaluate(async () => (await (await fetch('/api/skillnet-review/run', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'loaded' }),
    })).json()));
    assert.equal(result.ready, true);
    setStage('show example conversation');
    if (!await session.isVisible() && await group.isVisible()) await group.click();
    await session.click();
    setStage('expand routing card');
    const view = page.locator('[data-skillnet-tool]').last();
    const completed = page.getByRole('button', { name: /已完成.*用时|Completed in / }).last();
    if (await completed.waitFor({ timeout: 3500 }).then(() => true, () => false) && !await view.isVisible()) await completed.click();
    const toolGroup = page.getByRole('button', { name: /^(已调用工具|Called tools)$/ }).last();
    if (await toolGroup.isVisible() && !await view.isVisible()) await toolGroup.click();
    const summary = view.locator('summary').first();
    await summary.waitFor();
    if (!await summary.evaluate(element => element.parentElement.open)) await summary.click();
    await view.locator('strong').filter({ hasText: 'monthly-notes' }).waitFor();
    await capture('route', view);

    setStage('quick picker');
    await button(page, '选择 SkillNet 技能').click();
    const picker = page.getByRole('region', { name: ui('选择 SkillNet 技能'), exact: true });
    await picker.getByRole('textbox').fill('notes');
    await picker.getByRole('button', { name: /weekly-notes/ }).waitFor();
    await picker.getByRole('button', { name: /monthly-notes/ }).waitFor();
    await capture('quick-picker', picker);
  }
  assert.deepEqual(untranslated, [], 'Untranslated UI: ' + JSON.stringify(untranslated));
}
