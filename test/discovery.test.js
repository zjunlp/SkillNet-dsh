import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pythonExecutable } from '../src/backend.js';

function worker(request, proxy) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonExecutable(), [fileURLToPath(new URL('../python/worker.py', import.meta.url))], {
      env: { ...process.env, http_proxy: proxy, no_proxy: '', NO_PROXY: '', SKILLNET_API_URL: 'http://unused.example',
        PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.setEncoding('utf8'); child.stdout.on('data', chunk => { output += chunk; }); child.stderr.resume();
    child.on('error', reject);
    child.on('close', () => { try { resolve(JSON.parse(output)); } catch (error) { reject(error); } });
    child.stdin.end(JSON.stringify(request) + '\n');
  });
}

test('catalog browsing uses the official keyword API without a task or model, and service failure remains an error', async t => {
  const calls = [];
  let success = true;
  let meta = { page: 2, total: 13 };
  const record = { skill_name: 'fixture', skill_url: 'https://github.com/owner/repo/tree/main/fixture', repo_name: 'owner/repo', stars: 23 };
  const server = createServer((request, response) => {
    calls.push(new URL(request.url, 'http://localhost'));
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ success, data: [record], meta }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const run = request => worker(request, `http://127.0.0.1:${server.address().port}`);
  const input = { action: 'discover', page: 2, q: 'ignored', mode: 'vector', limit: 50 };
  const result = await run(input);
  assert.equal(result.ok, true);
  assert.equal(result.data.browse, true);
  assert.equal(result.data.page, 2);
  assert.equal(result.data.limit, 12);
  assert.equal(result.data.total, 13);
  assert.equal(result.data.skills[0].repo_name, 'owner/repo');
  assert.equal(calls[0].pathname, '/v1/search');
  assert.equal(calls[0].hostname, 'api-skillnet.openkg.cn');
  assert.equal(calls[0].searchParams.get('q'), '');
  assert.equal(calls[0].searchParams.get('mode'), 'keyword');
  assert.equal(calls[0].searchParams.get('sort_by'), 'stars');
  assert.equal(calls[0].searchParams.get('page'), '2');
  const keyword = { ...input, action: 'search', q: 'fixture', mode: 'keyword', page: 2, limit: 1, category: 'Development', min_stars: 10 };
  meta = { total: 2 };
  assert.equal((await run(keyword)).data.total, 2);
  assert.equal(calls[1].searchParams.get('category'), 'Development');
  assert.equal(calls[1].searchParams.get('min_stars'), '10');
  for (const legacyMeta of [{ page: 2 }, { total: null }, { total: 0 }, undefined]) {
    meta = legacyMeta;
    const legacy = await run(keyword);
    assert.equal(legacy.ok, true);
    assert.equal(legacy.data.total, undefined);
    assert.equal(legacy.data.skills.length, 1);
  }
  assert.equal(calls.length, 6);
  success = false;
  assert.equal((await run(input)).ok, false);
  const before = calls.length;
  assert.equal((await run({ ...input, action: 'search', q: '' })).ok, false);
  assert.equal(calls.length, before);
});
