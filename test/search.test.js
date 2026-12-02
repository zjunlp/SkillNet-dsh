import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSearch } from '../src/search.js';

test('omitting the mode runs one keyword search with the original query and preserves the catalog page', async () => {
  const requests = [];
  const page = { skills: [], total: 18, page: 3, limit: 5 };
  const search = createSearch(async request => { requests.push(request); return page; });
  assert.deepEqual(await search({ q: '  PDF处理 ', category: 'Development', page: 3, min_stars: 12 }), page);
  assert.deepEqual(requests, [{ action: 'search', q: 'PDF处理', mode: 'keyword', limit: 5, category: 'Development',
    page: 3, min_stars: 12, sort_by: 'relevance' }]);
});

test('semantic search uses the chosen threshold once and retains similarity order for short result lists', async () => {
  const ranked = [{ skill_name: 'first', stars: 20 }, { skill_name: 'second', stars: 2000 }];
  for (const threshold of [undefined, 0.9, 0]) {
    const calls = [];
    const search = createSearch(async request => { calls.push(request); return { skills: ranked, limit: request.limit }; });
    const result = await search({ q: '提取表格', mode: 'vector', limit: 18, threshold });
    assert.deepEqual(result.skills, ranked);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].limit, 18);
    assert.equal(calls[0].threshold, threshold ?? 0.7);
  }
});

test('explicit semantic star filters preserve order and unsupported search modes and sorts make no request', async () => {
  const ranked = [{ stars: 0 }, { stars: 20 }, { stars: 300 }];
  let calls = 0;
  const search = createSearch(async () => { calls++; return { skills: ranked }; });
  assert.deepEqual((await search({ q: 'PDF', mode: 'vector', min_stars: 10 })).skills, ranked.slice(1));
  await assert.rejects(search({ q: 'PDF', mode: 'auto' }), /检索方式/);
  for (const sort_by of ['recent', 'stars']) {
    await assert.rejects(search({ q: 'PDF', mode: 'vector', sort_by }), /关键词/);
  }
  assert.equal(calls, 1);
});

test('semantic and keyword requests respect their respective catalog limits', async () => {
  const search = createSearch(async request => request);
  for (const [mode, maximum] of [['keyword', 50], ['vector', 100]]) {
    assert.equal((await search({ q: 'PDF', mode, limit: 101 })).limit, maximum);
    assert.equal((await search({ q: 'PDF', mode })).limit, 5);
  }
});

test('explicit search distinguishes access and rate failures while keeping raw details out of the public message', async () => {
  for (const [code, expected] of [[403, /访问权限/], [429, /频繁/], [504, /响应超时/]]) {
    const failure = new Error(`${code} Server Error for url: https://example.test/search?q=private-fixture`);
    const search = createSearch(async () => { throw failure; });
    await assert.rejects(search({ q: 'pdf', mode: 'keyword' }), error => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /https?:|private-fixture/);
      assert.equal(error.cause, failure);
      return true;
    });
  }
});

test('search cancellation is preserved instead of becoming a service warning', async () => {
  const controller = new AbortController();
  const stopped = new Error('fixture cancellation');
  const search = createSearch(async () => { controller.abort(stopped); throw new Error('504 timeout'); });
  await assert.rejects(search({ q: 'pdf', mode: 'vector' }, controller.signal), error => error === stopped);
});
