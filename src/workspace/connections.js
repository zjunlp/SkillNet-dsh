import { constants } from 'node:fs';
import { access, mkdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { managedLibraryInfo } from '../library.js';
import { matchesPath, pathKey } from '../library-paths.js';
import { requiredText } from './requests.js';

const personalLibraryName = '我的技能库';
const legacyPersonalLibraryName = 'DSH 个人技能库';
const libraryNameKey = name => name.trim().normalize('NFC').toLowerCase();

export function createLibraryConnections(library, configured, { read, save, serial }, { locks, evaluationBatches }) {
  const normalizePersonalLibrary = item => item && !item.managed && matchesPath(item.sourcePath, join(library.home, 'skills')) && item.name === legacyPersonalLibraryName
    ? { ...item, name: personalLibraryName } : item;
  const workspaceState = async () => {
    const state = await read('workspace.json', { libraries: [] });
    return { ...state, libraries: (state.libraries || []).map(normalizePersonalLibrary) };
  };
  async function connectionIssue(item) {
    const path = item.sourcePath;
    try {
      if (!(await stat(path)).isDirectory()) return '目录已移动或不存在';
      if (!matchesPath(await realpath(path), path)) return '目录指向已改变';
      await access(path, constants.R_OK | constants.X_OK);
      if (item.managed && (await managedLibraryInfo(library.home, path, item.id))?.id !== item.id) return '托管库标识已改变';
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) return '目录已移动或不存在';
      if (['EACCES', 'EPERM'].includes(error.code)) return '没有权限读取目录';
      return error instanceof SyntaxError ? '独立技能库记录无效。' : error.message;
    }
  }
  async function inspectConnections(items) {
    return Promise.all(items.map(async item => {
      const issue = await connectionIssue(item);
      return issue ? { ...item, issue } : item;
    }));
  }
  async function connectPath(state, args, signal, select, reconnecting) {
    if (!isAbsolute(args.sourcePath || '')) throw new Error('请填写技能库的绝对路径。');
    let sourcePath;
    try { sourcePath = await realpath(args.sourcePath); }
    catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code)) throw new Error('目录已移动或不存在', { cause: error });
      throw error;
    }
    const existing = state.libraries.find(item => matchesPath(item.sourcePath, sourcePath));
    if (reconnecting && existing && existing.id !== reconnecting.id) throw new Error('该目录已连接到其他技能库。');
    const previous = reconnecting || existing;
    const managed = await managedLibraryInfo(library.home, sourcePath, previous?.managed ? previous.id : undefined);
    if (previous?.managed && managed?.id !== previous.id) throw new Error('请选择原托管库的技能目录，并保留上一级的技能库标识文件。');
    if (managed && state.libraries.some(item => item.id === managed.id && item.id !== previous?.id)) {
      throw new Error('该托管库已有连接，请在技能库面板重新连接。');
    }
    if (reconnecting) {
      if (managed && managed.id !== reconnecting.id) throw new Error('该目录属于其他托管技能库。');
      const personal = join(library.home, 'skills');
      if (matchesPath(reconnecting.sourcePath, personal) !== matchesPath(sourcePath, personal)) throw new Error('个人技能库使用 DSH 的固定目录，请恢复原位置。');
    }
    const explicit = Object.hasOwn(args, 'indexPath');
    const defaultIndex = join(sourcePath, '.skillnet');
    // The default is an analysis output location, not an existing input folder.
    // Older clients also send this saved path back when reopening a fresh library.
    const customIndex = explicit && args.indexPath && !matchesPath(args.indexPath, defaultIndex);
    let indexPath = previous?.indexPath || defaultIndex;
    if (reconnecting && previous.indexPath) {
      const offset = relative(previous.sourcePath, previous.indexPath);
      if (offset !== '..' && !offset.startsWith('..' + sep) && !isAbsolute(offset)) indexPath = join(sourcePath, offset);
    }
    if (explicit) indexPath = customIndex ? await realpath(args.indexPath) : defaultIndex;
    const { snapshotRevision, ...data } = await configured({ action: 'local-library', sourcePath, indexPath: matchesPath(indexPath, defaultIndex) ? undefined : indexPath }, signal);
    if (customIndex && (!data.graph || data.analysisError)) throw new Error(data.analysisError || '此目录中没有可用的分析结果。');
    let analysisRevision = snapshotRevision ? `${indexPath}/${snapshotRevision}` : null;
    if (!analysisRevision && data.graph && !data.analysisError) {
      try { analysisRevision = `${indexPath}/${(await readFile(join(indexPath, 'CURRENT'), 'utf8')).trim()}`; }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        // Imported flat indexes have no CURRENT pointer.
        try { analysisRevision = `${indexPath}/graph.json:${(await stat(join(indexPath, 'graph.json'))).mtimeMs}`; }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    }
    const name = managed?.name || previous?.name || (matchesPath(sourcePath, join(library.home, 'skills')) ? personalLibraryName : basename(sourcePath));
    const item = { id: managed?.id || previous?.id || randomUUID(), name, sourcePath, indexPath, ...(managed && { managed: true }) };
    state.libraries = [...state.libraries.filter(x => x.id !== item.id && x.id !== previous?.id), item];
    if (select || (reconnecting && matchesPath(state.lastPath, reconnecting.sourcePath))) state.lastPath = sourcePath;
    await save('workspace.json', state);
    return { ...data, analysisRevision, connection: item };
  }
  function connect(args, signal) {
    return serial(async () => connectPath(await workspaceState(), args, signal, true));
  }
  async function listLibraries() { return inspectConnections((await workspaceState()).libraries); }
  function reconnect(args, signal) {
    return serial(async () => {
      const state = await workspaceState();
      const item = state.libraries.find(entry => entry.id === args.libraryId);
      if (!item || !matchesPath(item.sourcePath, args.previousPath)) throw new Error('技能库连接已改变，请刷新后重试。');
      if (locks.has(pathKey(item.indexPath)) || evaluationBatches.has(pathKey(item.sourcePath))) throw new Error('请等待技能库作业结束后重新连接。');
      return connectPath(state, { sourcePath: args.sourcePath }, signal, false, item);
    });
  }
  function createNamed(args, signal) {
    return serial(async () => {
      const name = requiredText(args.name, '技能库名称', 60).normalize('NFC');
      const state = await workspaceState();
      if ([personalLibraryName, ...state.libraries.map(item => item.name)].some(existing => existing.normalize('NFC').toLowerCase() === name.toLowerCase())) {
        throw new Error('已有同名技能库，请换一个名称。');
      }
      signal?.throwIfAborted();
      const sourcePath = await library.createManaged(name);
      return connectPath(state, { sourcePath }, undefined, true);
    });
  }
  async function installTargets() {
    const state = await workspaceState();
    const managed = (await inspectConnections(state.libraries.filter(item => item.managed))).filter(item => !item.issue);
    return {
      targets: [{ id: '', name: personalLibraryName, sourcePath: join(library.home, 'skills') }, ...managed],
      currentId: managed.find(item => matchesPath(item.sourcePath, state.lastPath))?.id || '',
    };
  }
  function install(args, signal) {
    return serial(async () => {
      if (args.scope && args.scope !== 'user') throw new Error('请选择个人技能库或独立技能库。');
      const target = args.libraryId ? await selected({ libraryId: args.libraryId }) : null;
      if (target && !target.managed) throw new Error('请选择在 SkillNet 新建的技能库。');
      const result = await library.install({
        previewId: args.previewId,
        scope: target ? 'managed' : 'user',
        managedId: target?.id,
        sourcePath: target?.sourcePath,
      }, signal);
      try {
        const data = await connectPath(await workspaceState(), { sourcePath: dirname(result.path) }, undefined, false);
        result.connection = data.connection;
      } catch (error) { result.connectionWarning = error.message; }
      return { ...result, libraryName: target?.name || personalLibraryName };
    });
  }
  async function forget(args) {
    return serial(async () => {
      const state = await read('workspace.json', { libraries: [] });
      const removed = state.libraries.filter(item => item.id === args.libraryId || matchesPath(item.sourcePath, args.sourcePath || ''));
      state.libraries = state.libraries.filter(item => !removed.includes(item));
      if (removed.some(item => matchesPath(item.sourcePath, state.lastPath))) state.lastPath = null;
      await save('workspace.json', state);
      return { removed: true };
    });
  }
  async function selected(args) {
    const items = (await workspaceState()).libraries;
    let requested = args.sourcePath;
    if (!args.libraryId && typeof requested === 'string') {
      if (!items.some(item => matchesPath(item.sourcePath, requested))) {
        try { requested = await realpath(requested); } catch { throw new Error('请先在 SkillNet 面板连接这个技能库。'); }
      }
    }
    const item = items.find(x => args.libraryId ? x.id === args.libraryId : typeof requested === 'string' && matchesPath(x.sourcePath, requested));
    if (!item) throw new Error('请先在 SkillNet 面板连接这个技能库。');
    const issue = await connectionIssue(item);
    if (issue) throw new Error(item.name + '：' + issue + '。请重新连接。');
    return item;
  }
  async function conversationLibrary(args, signal) {
    const id = args.libraryId === undefined ? undefined : requiredText(args.libraryId, '技能库 ID');
    const name = args.libraryName === undefined ? undefined : libraryNameKey(requiredText(args.libraryName, '技能库名称'));
    if (!id && !name) {
      return serial(async () => {
        const state = await workspaceState();
        if (state.libraries.length) {
          const all = await inspectConnections(state.libraries);
          const libraries = all.filter(item => !item.issue);
          if (libraries.length === 1) return { item: libraries[0] };
          if (!libraries.length) throw new Error('已连接的技能库目录均不可用，请在技能库面板重新连接。');
          return { libraries, reason: 'library_required' };
        }
        return { item: (await connectPath(state, await createDefault(), signal, false)).connection };
      });
    }
    const libraries = await listLibraries();
    if (id) {
      const item = libraries.find(value => value.id === id);
      if (!item) return { libraries, reason: 'unknown_library_id' };
      if (name && libraryNameKey(item.name) !== name) return { libraries, reason: 'library_conflict' };
      return { item };
    }
    const matches = libraries.filter(item => libraryNameKey(item.name) === name);
    if (matches.length === 1) return { item: matches[0] };
    return matches.length ? { libraries: matches, reason: 'ambiguous_library' } : { libraries, reason: 'unknown_library_name' };
  }
  async function createDefault() {
    const sourcePath = join(library.home, 'skills');
    await mkdir(sourcePath, { recursive: true });
    return { sourcePath };
  }
  async function config() {
    const lastPath = (await read('workspace.json', {})).lastPath;
    return lastPath ? { sourcePath: lastPath } : createDefault();
  }

  return {
    listLibraries, connect, reconnect, forget, createDefault, createNamed, installTargets, install, config,
    workspaceState, selected, conversationLibrary, connectionIssue, inspectConnections,
  };
}
