import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { writeJsonAtomic } from './storage.js';

export const validTaskId = id => typeof id === 'string' && /^skillnet-(analyze|route|create|evaluate|evaluate-batch)-[0-9a-f]+$/.test(id);
const validRevision = revision => typeof revision === 'string' && /^[0-9a-f]{32}$/.test(revision);

export function createTaskStore(root) {
  const summaries = new Map();
  const resultRevisions = new Map();
  const pending = new Map();
  let loading;
  let damaged = 0;
  let sorted;
  async function atomic(folder, id, value) {
    const directory = join(root, folder);
    await mkdir(directory, { recursive: true });
    await writeJsonAtomic(join(directory, id + '.json'), value);
  }
  const resultDocument = (id, revision) => revision ? `${id}.${revision}` : id;
  const removeResult = (id, revision) => unlink(join(root, 'results', resultDocument(id, revision) + '.json')).catch(() => {});
  function serialize(id, operation) {
    const next = (pending.get(id) ?? Promise.resolve()).then(operation);
    const queued = next.catch(() => {});
    pending.set(id, queued);
    return next.finally(() => { if (pending.get(id) === queued) pending.delete(id); });
  }
  async function persist(record) {
    const { result, ...summary } = record;
    const previous = resultRevisions.get(record.id);
    let revision = previous;
    // The summary is the publication point. A replacement result must not
    // overwrite the file an already-published summary still points to.
    if (result !== undefined) {
      const batch = record.action === 'evaluate-batch';
      // Keep batch checkpoints versioned so the legacy file is free for the
      // final result, which older readers open without a revision reference.
      const useRevision = batch
        ? previous === '' || ['running', 'stopping'].includes(record.status)
        : previous !== undefined;
      revision = useRevision ? randomUUID().replaceAll('-', '') : '';
      await atomic('results', resultDocument(record.id, revision), result);
      if (batch) summary.resultAvailable = true;
    }
    try {
      await atomic('tasks', record.id, revision ? { ...summary, resultRevision: revision } : summary);
    } catch (error) {
      if (result !== undefined) await removeResult(record.id, revision);
      throw error;
    }
    if (revision !== undefined) resultRevisions.set(record.id, revision);
    summaries.set(record.id, summary);
    sorted = undefined;
    if (previous && revision !== previous) await removeResult(record.id, previous);
  }
  async function write(record) {
    if (!validTaskId(record.id)) throw new Error('任务编号无效。');
    const snapshot = structuredClone(record);
    await serialize(snapshot.id, async () => {
      // A writer can replace an existing result before history has ever been
      // opened. Read just that record without freezing the initial history scan.
      if (snapshot.result !== undefined && !summaries.has(snapshot.id)) {
        try {
          const prior = JSON.parse(await readFile(join(root, 'tasks', snapshot.id + '.json'), 'utf8'));
          if (prior.resultRevision !== undefined && !validRevision(prior.resultRevision)) {
            throw new Error('原作业结果引用无效，已保留原记录。');
          }
          resultRevisions.set(snapshot.id, prior.resultRevision ?? '');
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      await persist(snapshot);
    });
  }
  async function interrupt(id, update) {
    await load();
    return serialize(id, async () => {
      const current = summaries.get(id);
      if (!current || !['running', 'stopping'].includes(current.status)) return current;
      return persist(update({ ...current }));
    });
  }
  async function load() {
    if (!loading) loading = (async () => {
      let files;
      try { files = await readdir(join(root, 'tasks')); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
      for (const file of files.filter(name => name.endsWith('.json'))) {
        try {
          const { resultRevision, ...record } = JSON.parse(await readFile(join(root, 'tasks', file), 'utf8'));
          if (!validTaskId(record.id) || file !== `${record.id}.json` || typeof record.startedAt !== 'string') throw new Error('Invalid task metadata');
          // Migrate old records once. Subsequent lists never open large results.
          await serialize(record.id, async () => {
            if (summaries.has(record.id)) return;
            if (Object.hasOwn(record, 'result')) await persist(record);
            else {
              if (resultRevision !== undefined && !validRevision(resultRevision)) throw new Error('Invalid result reference');
              if (resultRevision || record.status === 'completed' || record.resultAvailable) resultRevisions.set(record.id, resultRevision ?? '');
              summaries.set(record.id, record);
            }
          });
        } catch { damaged++; }
      }
      sorted = undefined;
    })().catch(error => { loading = undefined; throw error; });
    await loading;
  }
  async function get(id, owner, withResult = true) {
    if (!validTaskId(id)) throw new Error('任务编号无效。');
    await load();
    return serialize(id, async () => {
      const record = summaries.get(id);
      if (!record || owner && record.owner && record.owner !== owner) {
        throw Object.assign(new Error('任务不存在或不属于当前会话。'), { code: 'TASK_NOT_FOUND' });
      }
      const value = { ...record };
      if (withResult && (record.status === 'completed' || record.action === 'evaluate-batch' && record.resultAvailable)) {
        try { value.result = JSON.parse(await readFile(join(root, 'results', resultDocument(id, resultRevisions.get(id)) + '.json'), 'utf8')); }
        catch { value.resultError = '结果文件无法读取，其他作业不受影响。'; }
      }
      return value;
    });
  }
  async function ordered() {
    await load();
    return sorted ||= [...summaries.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
  function matchesLibrary(task, path, id) {
    if (id && task.libraryId) return task.libraryId === id;
    return path ? task.sourcePath === path : !id;
  }
  async function list(args = {}, owner) {
    const filtered = (await ordered()).filter(task => (!owner || !task.owner || task.owner === owner) && matchesLibrary(task, args.sourcePath, args.libraryId) && (!args.action || task.action === args.action) && (!args.skillId || task.skillId === args.skillId) && (!args.status || task.status === args.status));
    const offset = Math.max(0, Number(args.offset) || 0);
    const limit = Math.max(1, Math.min(100, Number(args.limit) || 30));
    return { items: filtered.slice(offset, offset + limit).map(task => ({ ...task })), total: filtered.length, offset, limit, hasMore: offset + limit < filtered.length, damaged };
  }
  async function evaluationsBySkill(sourcePath, libraryId) {
    const bySkill = new Map();
    for (const task of await ordered()) {
      if (task.action !== 'evaluate' || task.status !== 'completed' || !matchesLibrary(task, sourcePath, libraryId)) continue;
      if (!bySkill.has(task.skillId)) bySkill.set(task.skillId, []);
      bySkill.get(task.skillId).push(task);
    }
    return bySkill;
  }
  return { write, interrupt, get, list, evaluationsBySkill };
}
