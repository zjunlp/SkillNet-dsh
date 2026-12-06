import { lstat, opendir, readFile, realpath, rm, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { samePath } from './library-paths.js';

const day = 86_400_000;
const previewId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const optional = operation => operation.catch(error => {
  if (error.code === 'ENOENT') return null;
  throw error;
});

export function createPreviewCache(home, mutate) {
  const active = new Map();
  // Only operate under the host's real data directory. A replaced parent must
  // never redirect a timestamp change or a recursive removal into a library.
  async function folder(name) {
    const base = await optional(realpath(home));
    if (!base) return null;
    const path = join(base, 'skillnet', name);
    const actual = await optional(realpath(path));
    if (actual && !samePath(path, actual)) throw new Error('预览缓存目录包含链接。');
    return actual;
  }
  async function touch(id) {
    if (typeof id !== 'string' || !previewId.test(id)) throw new Error('技能记录无效，请重新打开详情。');
    const root = await folder('previews');
    const path = root && join(root, id + '.json');
    if (!path || !(await optional(lstat(path)))?.isFile()) throw new Error('技能记录不存在，请重新预览。');
    const now = new Date();
    await utimes(path, now, now);
  }
  function retain(id) {
    return mutate(async () => {
      await touch(id);
      active.set(id, (active.get(id) || 0) + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const count = active.get(id) - 1;
        if (count) active.set(id, count);
        else active.delete(id);
      };
    });
  }
  async function prune(onError) {
    const previews = await folder('previews');
    if (!previews) return;
    const cutoff = Date.now() - 7 * day;
    for await (const entry of await opendir(previews)) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = entry.name.slice(0, -5);
      if (!previewId.test(id)) continue;
      try {
        await mutate(async () => {
          if (active.has(id) || await folder('previews') !== previews) return;
          const metadata = join(previews, entry.name);
          const info = await optional(lstat(metadata));
          if (!info?.isFile() || info.mtimeMs >= cutoff) return;
          const record = JSON.parse(await readFile(metadata, 'utf8'));
          // Older local previews without provenance may contain a user's draft.
          const catalog = typeof record?.url === 'string' && record.url.length > 0;
          const local = previewId.test(record?.origin?.libraryId) && record.origin.skillId === record.name;
          if (record?.id !== id || record.draft || !(catalog || local)) return;
          const staging = await folder('staging');
          if (staging) {
            const path = join(staging, id);
            const staged = await optional(lstat(path));
            if (staged && !staged.isDirectory()) return;
            if (staged) await rm(path, { recursive: true });
          }
          await rm(metadata);
        });
      } catch (error) { onError(error); }
    }
  }
  function maintain(onError) {
    let sweep;
    const start = () => { sweep ??= prune(onError).catch(onError).finally(() => { sweep = undefined; }); };
    const timer = setInterval(start, day).unref();
    start();
    return async () => { clearInterval(timer); await sweep; };
  }
  return { touch, renew: id => mutate(() => touch(id)), retain, prune, maintain };
}
