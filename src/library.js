import { cp, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { samePath } from './library-paths.js';
import { createMutationQueue, readConfigObject, writeJsonAtomic } from './storage.js';
import { validWorkspaceState } from './workspace/state.js';
import { createPreviewCache } from './preview-cache.js';
import { resolveDshHome } from './runtime-paths.js';

const validId = value => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const validName = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const validOrigin = origin => validId(origin?.libraryId) && typeof origin.skillId === 'string' && origin.skillId.length > 0;
const exists = async path => { try { return await lstat(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };

async function sourcePackageVersion(expectedPath, signal) {
  signal?.throwIfAborted();
  if (typeof expectedPath !== 'string' || !isAbsolute(expectedPath) || !samePath(expectedPath, join(dirname(expectedPath), 'SKILL.md'))) {
    throw new Error('技能包指令路径无效。');
  }
  const root = dirname(expectedPath);
  if (!samePath(await realpath(root), root) || !(await lstat(expectedPath)).isFile()) {
    throw new Error('技能包路径已改变或包含链接。');
  }
  const manifest = createHash('sha256').update('skillnet-package-v1\n');
  async function visit(path, relative) {
    signal?.throwIfAborted();
    const info = await lstat(path);
    if (info.isDirectory() && !info.isSymbolicLink()) {
      manifest.update(JSON.stringify(['directory', relative]) + '\n');
      for (const name of (await readdir(path)).sort()) {
        await visit(join(path, name), relative ? relative + '/' + name : name);
      }
      return;
    }
    if (!info.isFile()) throw new Error('技能包含有链接或非普通文件。');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path, { signal })) hash.update(chunk);
    const digest = hash.digest('hex');
    manifest.update(JSON.stringify(['file', relative, digest]) + '\n');
  }
  await visit(root, '');
  signal?.throwIfAborted();
  return manifest.digest('hex');
}

async function matchesPackage(path, version, signal) {
  try { return await sourcePackageVersion(path, signal) === version; }
  catch { signal?.throwIfAborted(); return false; }
}

function libraryFolderName(name) {
  const safe = name.normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-').replace(/[ .]+$/, '') || '技能库';
  const reserved = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[1-9¹²³])$/i;
  return reserved.test(safe.split('.', 1)[0].trimEnd()) ? '_' + safe : safe;
}

export async function managedLibraryInfo(home, path, expectedId) {
  const folder = dirname(path);
  // New connections only discover managed folders under DSH home. A relocated
  // connection must match its previously registered manifest ID.
  if (!expectedId) {
    if (!samePath(path, join(folder, 'skills'))) return null;
    const base = await realpath(home).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    });
    if (!base || !samePath(dirname(folder), join(base, 'skillnet', 'libraries'))) return null;
  }
  const manifest = join(folder, 'library.json');
  const info = await exists(manifest);
  if (info) {
    if (!info.isFile()) throw new Error('独立技能库记录无效。');
    const { id, name } = JSON.parse(await readFile(manifest, 'utf8'));
    if (!validId(id) || typeof name !== 'string' || !name.trim()) throw new Error('独立技能库记录无效。');
    return expectedId && id !== expectedId ? null : { id, name };
  }
  // Libraries created before named folders store the ID in the directory name.
  const id = basename(folder);
  const previousName = join(folder, 'name.txt');
  if (!validId(id) || (expectedId && id !== expectedId) || !(await exists(previousName))?.isFile()) return null;
  return { id, name: await readFile(previousName, 'utf8') };
}

export async function projectRoot(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('请选择项目的绝对目录路径。');
  let current = await realpath(path);
  if (!(await lstat(current)).isDirectory()) throw new Error('项目路径必须是文件夹。');
  const fallback = current;
  while (true) {
    if (await exists(join(current, '.git'))) return current;
    const parent = dirname(current);
    if (parent === current) return fallback;
    current = parent;
  }
}

// Create only known child directories; reject junctions/symlinks at publish boundaries.
async function directory(base, ...parts) {
  await mkdir(base, { recursive: true });
  let current = await realpath(base);
  for (const part of parts) {
    current = join(current, part);
    await mkdir(current, { recursive: true });
    const stat = await lstat(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error(`技能目录不能是链接或普通文件：${current}`);
  }
  return current;
}

export function createLibrary(run, skills, config = {}) {
  const home = resolveDshHome(config);
  const data = join(home, 'skillnet');
  const mutate = createMutationQueue();
  const previews = createPreviewCache(home, mutate);
  async function createManaged(name) {
    const id = randomUUID();
    const root = await directory(home, 'skillnet', 'libraries');
    const base = libraryFolderName(name);
    let folder = join(root, base);
    for (let suffix = 2; ; suffix++) {
      try { await mkdir(folder); break; }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        folder = join(root, base + '-' + suffix);
      }
    }
    const path = join(folder, 'skills');
    try {
      await mkdir(path);
      await writeFile(join(folder, 'library.json'), JSON.stringify({ id, name }, null, 2), { flag: 'wx' });
      return path;
    } catch (error) {
      await rmdir(path).catch(() => {});
      await rmdir(folder).catch(() => {});
      throw error;
    }
  }
  async function managedPath(id, path) {
    if (!validId(id) || typeof path !== 'string' || !isAbsolute(path)) throw new Error('独立技能库标识无效。');
    if (!samePath(await realpath(path), path) || !(await lstat(path)).isDirectory() ||
      (await managedLibraryInfo(home, path, id))?.id !== id) {
      throw new Error('独立技能库的目录已改变，请重新连接。');
    }
    return path;
  }
  async function save(kind, id, value) {
    const root = await directory(home, 'skillnet', kind);
    await writeJsonAtomic(join(root, id + '.json'), value, 2);
  }
  async function load(kind, id) {
    if (!validId(id)) throw new Error('技能记录无效，请重新打开详情。');
    try { return JSON.parse(await readFile(join(data, kind, `${id}.json`), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') throw new Error('技能记录不存在，请重新预览。'); throw error; }
  }
  async function installationFiles() {
    try { return (await readdir(join(data, 'installations'))).filter(name => name.endsWith('.json')); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }
  async function trackedInstallations(path, signal) {
    const matches = [];
    for (const file of await installationFiles()) {
      signal?.throwIfAborted();
      const id = file.slice(0, -5);
      const record = await load('installations', id).catch(() => null);
      if (record?.id === id && record.state === 'installed' &&
        typeof record.path === 'string' && isAbsolute(record.path) && samePath(record.path, path)) {
        matches.push(record);
      }
    }
    return matches;
  }
  async function personalOrigins(path, name, origin, signal) {
    return (await trackedInstallations(path, signal)).filter(record =>
      record.scope === 'user' && !record.operation && record.name === name &&
      record.origin?.libraryId === origin.libraryId && record.origin?.skillId === origin.skillId);
  }
  async function recordPath(record) {
    if (!validName(record.name)) throw new Error('无效的技能名称。');
    const root = await installRoot(record.scope === 'project'
      ? { ...record, projectRoot: await projectRoot(record.projectRoot) }
      : record);
    const path = join(root, record.name);
    if (!samePath(path, record.path)) throw new Error('安装记录与实际目录不一致，已停止操作。');
    const info = await exists(path);
    if (info?.isSymbolicLink()) throw new Error('技能目录已被替换为链接，已停止操作。');
    return path;
  }
  async function removedPath(record) {
    const root = record.scope === 'project'
      ? await directory(await projectRoot(record.projectRoot), '.dsh', 'skillnet-removed', record.id)
      : await directory(home, 'skillnet', 'removed', record.id);
    return join(root, record.name);
  }
  // Older installations may have stopped between the two update renames.
  async function updatePaths(record, previewId) {
    if (!validId(record.id) || !validId(previewId)) throw new Error('更新预览标识无效。');
    const root = record.scope === 'project'
      ? await directory(await projectRoot(record.projectRoot), '.dsh', 'skillnet-versions', record.id, previewId)
      : await directory(home, 'skillnet', 'versions', record.id, previewId);
    return { backup: join(root, record.name), incoming: join(root, '.incoming') };
  }
  function updatedRecord(record, update, backup) {
    return { ...record, description: update.description, packageVersion: update.remoteVersion,
      updatedAt: update.updatedAt, backupPath: backup };
  }
  async function reconcileUpdate(record, path) {
    const { operation, pendingUpdate: update, ...previous } = record;
    const warning = '技能更新尚未恢复。已保留现有文件与旧版本备份，请先检查路径冲突。';
    if (!validId(update?.previewId)) return { ...record, recoveryWarning: warning };
    const { backup, incoming } = await updatePaths(record, update.previewId);
    const current = await exists(path);
    const saved = await exists(backup);
    const blocked = { ...record, backupPath: backup, recoveryWarning: warning };
    const flat = join(dirname(path), record.name + '.md');
    if (await exists(flat)) return blocked;
    let settled = previous;
    if (saved) {
      if (!await matchesPackage(join(backup, 'SKILL.md'), update.currentVersion)) return blocked;
      if (!current) await rename(backup, path);
      else if (await matchesPackage(join(path, 'SKILL.md'), update.remoteVersion)) {
        settled = updatedRecord(previous, update, backup);
      } else return blocked;
    } else if (!await matchesPackage(join(path, 'SKILL.md'), update.currentVersion)) {
      return blocked;
    }
    await save('installations', record.id, settled);
    await rm(incoming, { recursive: true, force: true }).catch(() => {});
    return settled;
  }
  async function managedConnections() {
    const state = await readConfigObject(join(data, 'workspace.json'), {}, validWorkspaceState);
    return new Map((state.libraries || []).filter(item => item.managed).map(item => [item.id, item.sourcePath]));
  }
  async function reconcile(record, connections) {
    let relocated = false;
    if (record.scope === 'managed') {
      const root = (connections || await managedConnections()).get(record.managedId);
      if (root && !samePath(root, dirname(record.path))) {
        record = { ...record, path: join(root, record.name) };
        relocated = true;
      }
    }
    const path = await recordPath(record);
    if (relocated) await save('installations', record.id, record);
    if (record.operation === 'update') return reconcileUpdate(record, path);
    const backup = await removedPath(record);
    const original = await exists(path);
    const removed = await exists(backup);
    if (removed?.isSymbolicLink()) throw new Error('技能备份目录已被替换为链接。');
    let state = record.state;
    // The backup path belongs exclusively to this installation. Resolve both
    // journalled operations and interruptions left by versions before 0.4.
    if (!original && removed && state === 'installed') state = 'removed';
    if (original && !removed && state === 'removed') state = 'installed';
    if (original && removed && record.operation) return { ...record, recoveryWarning: '原目录和备份同时存在，请检查冲突；两个副本均已保留。' };
    if (state !== record.state || record.operation) {
      const { operation, ...settled } = record;
      record = { ...settled, state, recoveredAt: new Date().toISOString() };
      await save('installations', record.id, record);
    }
    return record;
  }
  const installation = id => mutate(async () => reconcile(await load('installations', id)));
  async function native(name, cwd, signal, expected, scope) {
    const found = await skills.get(name, { cwd: cwd || undefined, signal, scope });
    return {
      available: Boolean(found),
      effective: Boolean(found && (!expected || found.path && samePath(found.path, join(expected, 'SKILL.md')))),
      path: found?.path || null,
      source: found?.source || null,
      modelInvocable: found?.invocation?.modelInvocable ?? false,
      userInvocable: found?.invocation?.userInvocable ?? false,
    };
  }
  async function verify(record, signal, wait = false, cwd, scope) {
    const lookupCwd = cwd || record.projectRoot;
    let value;
    for (let attempt = 0; attempt < (wait ? 12 : 1); attempt++) {
      signal?.throwIfAborted();
      value = await native(record.name, lookupCwd, signal, record.path, scope);
      if (value.effective) break;
      if (wait) await setTimeout(150, undefined, { signal });
    }
    return value;
  }
  async function resolveRouteSkill({ libraryId, skillId, name, expectedPath, cwd, scope, signal, invocation = 'modelInvocable' }) {
    signal?.throwIfAborted();
    const entry = await skills.get(name, { cwd, scope, signal });
    signal?.throwIfAborted();
    const blocked = code => ({ entry: entry ?? null, effectivePath: null, code });
    if (!entry) return blocked('native_missing');
    if (!['modelInvocable', 'userInvocable'].includes(invocation) || !entry.invocation?.[invocation]) {
      return blocked('native_not_invocable');
    }
    if (typeof entry.path !== 'string' || !isAbsolute(entry.path) ||
      typeof expectedPath !== 'string' || !isAbsolute(expectedPath)) return blocked('native_path_mismatch');
    const found = effectivePath => ({ entry, effectivePath, code: null });
    if (samePath(entry.path, expectedPath)) return found(expectedPath);
    if (!validName(name) || !validOrigin({ libraryId, skillId })) return blocked('native_path_mismatch');
    const base = await realpath(home).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const personal = base && join(base, 'skills', name);
    if (!personal || !samePath(entry.path, join(personal, 'SKILL.md'))) return blocked('native_path_mismatch');
    const records = await personalOrigins(personal, name, { libraryId, skillId }, signal);
    if (!records.length) return blocked('installed_copy_unverified');
    const version = await sourcePackageVersion(expectedPath, signal).catch(() => {
      signal?.throwIfAborted();
      return null;
    });
    if (!version || !records.some(record => record.origin.version === version) || !await matchesPackage(entry.path, version, signal)) {
      return blocked('installed_copy_stale');
    }
    return found(entry.path);
  }
  async function prepare(args, signal) {
    const id = randomUUID();
    const root = await directory(home, 'skillnet', 'staging', id);
    try {
      const detail = await run({ action: 'inspect', url: args.url, target_dir: root }, signal);
      if (!validName(detail.name) || !detail.validation.valid) throw new Error('技能未通过官方结构校验。');
      const catalog = args.catalog?.skill_url === args.url ? Object.fromEntries(['repo_name', 'stars', 'category', 'evaluation'].filter(key => args.catalog[key] !== undefined).map(key => [key, args.catalog[key]])) : null;
      const record = { id, url: args.url, name: detail.name, catalog, preparedAt: new Date().toISOString() };
      await save('previews', id, record);
      return { ...detail, catalog, previewId: id };
    } catch (error) { await rm(root, { recursive: true, force: true }); throw error; }
  }
  async function installRoot({ scope, managedId, sourcePath, path, projectRoot: project }) {
    if (scope === 'user') return directory(home, 'skills');
    if (scope === 'project') return directory(project, '.dsh', 'skills');
    return managedPath(managedId, sourcePath ?? (path && dirname(path)));
  }
  async function stagedPackage(id, signal) {
    const record = await load('previews', id);
    if (record.id !== id || !validName(record.name)) throw new Error('技能预览无效，请重新预览。');
    const path = join(await realpath(home), 'skillnet', 'staging', id, record.name);
    signal?.throwIfAborted();
    if (!samePath(path, await realpath(path)) || !(await lstat(path)).isDirectory()) {
      throw new Error('技能预览目录已改变，请重新预览。');
    }
    return { path, record };
  }
  async function install(args, signal) {
    return mutate(async () => {
      signal?.throwIfAborted();
      const { path: source, record: preview } = await stagedPackage(args.previewId, signal);
      await previews.touch(args.previewId);
      if (!['user', 'project', 'managed'].includes(args.scope)) throw new Error('请选择技能安装位置。');
      const project = args.scope === 'project' ? await projectRoot(args.projectPath) : null;
      const parent = await installRoot({ scope: args.scope, projectRoot: project, managedId: args.managedId, sourcePath: args.sourcePath });
      const destination = join(parent, preview.name);
      let origin;
      if (preview.origin) {
        const { libraryId, skillId, version, sourcePath } = preview.origin;
        if (!validOrigin(preview.origin) || !await matchesPackage(sourcePath, version, signal) ||
          !await matchesPackage(join(source, 'SKILL.md'), version, signal)) {
          throw new Error('来源技能或预览中的技能包已改变，请重新预览。');
        }
        origin = { libraryId, skillId, version };
      }
      const flat = join(parent, `${preview.name}.md`);
      if (await exists(flat)) throw new Error(`同名技能已存在，未覆盖：${flat}`);
      if (await exists(destination)) {
        if (origin && args.scope === 'user') {
          const records = await personalOrigins(destination, preview.name, origin, signal);
          const reusable = records.find(record => record.origin.version === origin.version);
          if (reusable && await matchesPackage(join(destination, 'SKILL.md'), origin.version, signal)) {
            return { ...reusable, reused: true, native: await verify(reusable, signal, true) };
          }
        }
        throw new Error(`同名技能已存在，未覆盖：${destination}`);
      }
      const detail = await run({ action: 'check', path: source }, signal);
      if (!detail.validation.valid) throw new Error(detail.validation.errors.join('\n'));
      signal?.throwIfAborted();
      const record = { id: randomUUID(), name: detail.name, description: detail.metadata.description, catalog: preview.catalog, url: preview.url, path: destination, projectRoot: project, scope: args.scope, ...(args.scope === 'managed' && { managedId: args.managedId }), ...(origin && { origin }), installedAt: new Date().toISOString(), state: 'installed' };
      const pending = join(parent, `.skillnet-pending-${record.id}`);
      try {
        await cp(source, pending, { recursive: true, errorOnExist: true, force: false });
        if (origin && (!await matchesPackage(join(pending, 'SKILL.md'), origin.version, signal) ||
          !await matchesPackage(preview.origin.sourcePath, origin.version, signal))) {
          throw new Error('来源技能或预览中的技能包已改变，请重新预览。');
        }
        signal?.throwIfAborted();
        if (await exists(destination) || await exists(flat)) throw new Error('安装期间出现同名技能，已保留现有文件。');
        await rename(pending, destination);
        try { await save('installations', record.id, record); }
        catch (error) { await rename(destination, pending); throw error; }
      } finally { await rm(pending, { recursive: true, force: true }); }
      // Publication has completed; cancellation must not hide the committed result.
      return { ...record, native: await verify(record, undefined, record.scope !== 'managed') };
    });
  }
  async function records() {
    const records = [], warnings = [];
    let connections;
    for (const name of await installationFiles()) {
      try {
        const record = await load('installations', name.slice(0, -5));
        if (record.scope === 'managed') connections ??= await managedConnections();
        records.push(await reconcile(record, connections));
      }
      catch { warnings.push(`安装记录无法读取：${name}`); }
    }
    return { records, warnings };
  }
  async function list(args = {}, signal, scope) {
    const { records: all, warnings } = await mutate(records);
    const installed = await Promise.all(all.map(async record => {
      const existsAsPackage = record.state === 'installed' && (await exists(record.path))?.isDirectory() &&
        (await exists(join(record.path, 'SKILL.md')))?.isFile();
      return { ...record, exists: Boolean(existsAsPackage), native: existsAsPackage ? await verify(record, signal, false, args.cwd, scope) : null };
    }));
    const snapshot = await skills.snapshot({ cwd: args.cwd || undefined, signal, scope });
    return { installed: installed.sort((a, b) => String(b.installedAt ?? '').localeCompare(String(a.installedAt ?? ''))), catalog: snapshot.skills, complete: snapshot.complete, home, warnings };
  }
  async function inspectInstalled(args, signal) {
    const record = await installation(args.id);
    if (record.state !== 'installed') throw new Error('技能已卸载，可在「已移除技能」中恢复。');
    const path = await recordPath(record);
    return { ...await run({ action: 'check', path }, signal), catalog: record.catalog, url: record.url, installationId: record.id, native: await verify(record, signal), record };
  }
  async function file(args, signal) {
    if (args.previewId) {
      const release = await previews.retain(args.previewId);
      try { return await readPackageFile((await stagedPackage(args.previewId, signal)).path, args, signal); }
      finally { release(); }
    }
    const record = await installation(args.id);
    if (record.state !== 'installed') throw new Error('技能已移除，请先恢复。');
    return readPackageFile(await recordPath(record), args, signal);
  }
  async function readPackageFile(path, args, signal) {
    const invalid = () => new Error('请选择技能包内的文件。');
    if (typeof args.file !== 'string' || !args.file || args.file.includes('\0')) throw invalid();
    signal?.throwIfAborted();
    const root = await realpath(path);
    const target = await realpath(resolve(root, args.file)).catch(error => {
      if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(error.code)) throw invalid();
      throw error;
    });
    const location = relative(root, target);
    if (!location || location === '..' || location.startsWith('..' + sep) || isAbsolute(location) || !(await stat(target)).isFile()) throw invalid();
    const limit = 256 * 1024;
    const buffer = Buffer.alloc(limit + 1);
    const handle = await open(target, 'r');
    let length = 0;
    try {
      while (length < buffer.length) {
        signal?.throwIfAborted();
        const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
    } finally { await handle.close(); }
    signal?.throwIfAborted();
    const truncated = length > limit;
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, Math.min(length, limit)), { stream: truncated });
    }
    catch { return { file: args.file, binary: true, text: '', truncated }; }
    return text.includes('\0') ? { file: args.file, binary: true, text: '', truncated } : { file: args.file, binary: false, text, truncated };
  }
  async function remove(args) {
    return mutate(async () => {
      const record = await reconcile(await load('installations', args.id));
      if (record.operation === 'update') throw new Error(record.recoveryWarning);
      if (record.state !== 'installed') throw new Error('技能已移除。');
      const path = await recordPath(record);
      const target = await removedPath(record);
      if (await exists(target)) throw new Error('备份目录已有内容，已保留两个副本，请先检查冲突。');
      await save('installations', record.id, { ...record, operation: 'remove' });
      await rename(path, target);
      const removed = { ...record, state: 'removed', removedAt: new Date().toISOString() };
      try { await save('installations', record.id, removed); }
      catch (error) { await rename(target, path); throw error; }
      return removed;
    });
  }
  async function restore(args, signal) {
    return mutate(async () => {
      const record = await reconcile(await load('installations', args.id));
      if (record.state !== 'removed') throw new Error('技能尚未移除。');
      const path = await recordPath(record);
      if (await exists(path) || await exists(join(dirname(path), `${record.name}.md`))) throw new Error('同名技能已存在，恢复不会覆盖现有文件。');
      const source = await removedPath(record);
      await save('installations', record.id, { ...record, operation: 'restore' });
      await rename(source, path);
      const restored = { ...record, state: 'installed' };
      try { await save('installations', record.id, restored); }
      catch (error) { await rename(path, source); throw error; }
      return { ...restored, native: await verify(restored, signal, true) };
    });
  }
  async function prepareLocal(path, signal, origin, { draft = false } = {}) {
    signal?.throwIfAborted();
    const checked = origin ? null : await run({ action: 'check', path }, signal);
    const name = checked?.name ?? basename(path);
    if (!validName(name) || (!draft && checked && !checked.validation.valid)) throw new Error('草稿未通过官方结构校验。');
    if (origin && (!validOrigin(origin) || origin.skillId !== name)) throw new Error('来源技能标识无效。');
    const sourcePath = join(path, 'SKILL.md');
    const provenance = origin && {
      libraryId: origin.libraryId, skillId: origin.skillId,
      sourcePath, version: await sourcePackageVersion(sourcePath, signal),
    };
    const id = randomUUID();
    const root = await directory(home, 'skillnet', 'staging', id);
    try {
      const staged = join(root, name);
      await cp(path, staged, { recursive: true, dereference: false });
      if (provenance && !await matchesPackage(join(staged, 'SKILL.md'), provenance.version, signal)) {
        throw new Error('来源技能包在预览期间已改变，请重新预览。');
      }
      const detail = checked || await run({ action: 'check', path: staged }, signal);
      if (detail.name !== name || (!draft && !detail.validation.valid)) throw new Error('来源技能未通过官方结构校验。');
      signal?.throwIfAborted();
      await save('previews', id, { id, url: null, name, catalog: null, preparedAt: new Date().toISOString(),
        ...(provenance && { origin: provenance }), ...(draft && { draft }) });
      return { ...detail, previewId: id, ...(draft && { draft }) };
    } catch (error) { await rm(root, { recursive: true, force: true }); throw error; }
  }
  async function readDraft(id, signal) {
    const { path, record } = await stagedPackage(id, signal);
    if (!record.draft) throw new Error('草稿记录无效。');
    return { ...await run({ action: 'check', path }, signal), previewId: id, draft: true };
  }
  function editDraft(args, signal) {
    return mutate(async () => {
      if (typeof args.source !== 'string' || Buffer.byteLength(args.source) > 256 * 1024 || args.source.includes('\0')) {
        throw new Error('草稿须为 256 KiB 以内的文本。');
      }
      const { path, record } = await stagedPackage(args.previewId, signal);
      if (!record.draft) throw new Error('只能编辑创建页生成的草稿。');
      const target = join(path, 'SKILL.md');
      if (!samePath(await realpath(target), target) || !(await lstat(target)).isFile()) throw new Error('草稿源码路径已改变。');
      if (args.originalSource !== undefined) {
        // Match the Python reader's UTF-8 BOM and universal newline handling.
        const current = (await readFile(target, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        if (args.originalSource !== current) throw new Error('草稿已被其他窗口修改。请复制当前编辑内容，重新打开草稿后再保存。');
      }
      const temporary = join(path, `.skillnet-edit-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, args.source, { encoding: 'utf8', flag: 'wx' });
        signal?.throwIfAborted();
        await rename(temporary, target);
      } finally { await rm(temporary, { force: true }); }
      const detail = await run({ action: 'check', path }, signal);
      return { ...detail, previewId: record.id, draft: true };
    });
  }
  return { home, previews, createManaged, prepare, prepareLocal, readDraft, stagedPackage, sourcePackageVersion, resolveRouteSkill, install, list, inspectInstalled, file, editDraft,
    remove, restore,
    verify: async (args, signal) => verify(await installation(args.id), signal, true, args.cwd) };
}
