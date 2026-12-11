import { cp, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { expectedSdkVersion, packageRoot, runtimePaths, versionedPythonCommands } from './runtime-paths.js';

export { expectedSdkVersion } from './runtime-paths.js';
const indexMirrors = {
  default: [
    { name: 'PyPI 官方源', url: 'https://pypi.org/simple' },
    { name: '阿里云镜像', url: 'https://mirrors.aliyun.com/pypi/simple' },
  ],
  aliyun: [
    { name: '阿里云镜像', url: 'https://mirrors.aliyun.com/pypi/simple' },
    { name: '清华镜像', url: 'https://pypi.tuna.tsinghua.edu.cn/simple' },
    { name: 'PyPI 官方源', url: 'https://pypi.org/simple' },
  ],
  tsinghua: [
    { name: '清华镜像', url: 'https://pypi.tuna.tsinghua.edu.cn/simple' },
    { name: '阿里云镜像', url: 'https://mirrors.aliyun.com/pypi/simple' },
    { name: 'PyPI 官方源', url: 'https://pypi.org/simple' },
  ],
};
const sanitizeDiagnostic = text => String(text || '')
  .replace(/https?:\/\/[^/\s@]+@/gi, 'https://***@')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 180);
const interpreter = `import importlib.metadata, json, sys, sysconfig
try:
    sdk = importlib.metadata.version("skillnet-ai")
    if sdk == "${expectedSdkVersion}":
        from skillnet_ai import SkillNetClient
        import fastapi, uvicorn, numpy
        from deepseek_harness import DeepSeekHarness
except Exception:
    sdk = None
print(json.dumps({"path": sys.executable, "version": ".".join(map(str, sys.version_info[:3])), "sdk": sdk, "site": sysconfig.get_path("purelib")}))`;

const supported = version => {
  const [major, minor] = String(version || '').split('.').map(Number);
  return major > 3 || major === 3 && minor >= 10;
};
const readinessTimeoutMs = process.platform === 'win32' ? 25_000 : 9_000;
const unconfirmedExit = 'PROCESS_EXIT_UNCONFIRMED';

export function createRuntimeSetup(subprocess, config = {}, { root = packageRoot, onReady = async () => {} } = {}) {
  const paths = runtimePaths(config, root);
  const observations = new Set();
  let job, checking, detected;

  async function command(argv, signal, onProgress) {
    const executable = await subprocess.resolveExecutable(argv[0], undefined, signal);
    if (!executable) throw new Error('未找到所需程序。');
    signal.throwIfAborted();
    const handle = subprocess.spawn({ argv: [executable, ...argv.slice(1)], cwd: root, signal,
      env: { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', PIP_DISABLE_PIP_VERSION_CHECK: '1' },
      stdio: { stdin: 'ignore', stdout: onProgress ? 'pipe' : { maxBytes: 8192 }, stderr: onProgress ? 'pipe' : 'ignore' }, graceMs: 500 });
    const errors = [];
    const readers = onProgress ? [handle.stdout, handle.stderr].filter(Boolean).map(input => {
      const reader = createInterface({ input, crlfDelay: Infinity });
      reader.on('error', () => {});
      reader.on('line', line => {
        const message = line.match(/^(Collecting|Downloading|Installing|Installed|Resolved|Prepared)\s+([A-Za-z0-9._-]{1,80})(?:\s+packages?)?\b/i);
        if (message) onProgress(`${message[1]} ${message[2]}`);
        else if (/^\s*(?:ERROR:|error:|×|Caused by:|No matching distribution|Could not find a version|WARNING:.*(?:403|404|ProxyError|SSLError|timed out))/i.test(line)) {
          const clean = sanitizeDiagnostic(line);
          if (clean) {
            errors.push(clean);
            if (errors.length > 4) errors.shift();
          }
        }
      });
      return reader;
    }) : [];
    const closed = readers.map(reader => once(reader, 'close').catch(() => {}));
    let settled = false;
    try {
      const result = await handle.done;
      settled = true;
      signal.throwIfAborted();
      if (closed.length) await Promise.race([Promise.all(closed), new Promise(resolve => setTimeout(resolve, 300))]);
      if (result?.exitCode !== 0) {
        const detail = errors.at(-1);
        const err = new Error(detail ? `依赖命令执行失败：${detail}` : '依赖命令执行失败。');
        if (detail) err.detail = detail;
        throw err;
      }
      return onProgress ? '' : handle.collected.stdout.readFrom(0).text;
    } finally {
      for (const reader of readers) reader.close();
      if (!settled || signal.aborted) {
        try { await handle.terminate?.(); } catch { /* The host can already be stopping the process. */ }
      }
      try { await handle.waitForExit?.(); }
      catch (cause) {
        throw Object.assign(new Error('无法确认 Python 子进程已退出，已保留本次环境目录。', { cause }), { code: unconfirmedExit });
      }
    }
  }
  async function probe(argv, caller) {
    const deadline = AbortSignal.timeout(readinessTimeoutMs);
    const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
    try { return JSON.parse(await command([...argv, '-c', interpreter], signal)); }
    catch (error) {
      if (error.code === unconfirmedExit) throw error;
      caller?.throwIfAborted();
      return deadline.aborted ? { timedOut: true } : null;
    }
  }
  async function uvAvailable(signal) {
    try {
      const uv = await subprocess.resolveExecutable('uv', undefined, signal);
      return Boolean(uv);
    } catch { signal?.throwIfAborted(); return false; }
  }
  const ready = info => supported(info?.version) && info?.sdk === expectedSdkVersion;
  async function select(candidates, signal) {
    let available, timedOut;
    for (const candidate of candidates) {
      const info = await probe(candidate.command, signal);
      if (ready(info)) return { candidate, info, available: info };
      if (info?.timedOut) {
        if (candidate.source !== 'system') timedOut ??= candidate;
        continue;
      }
      if (candidate.source === 'override' || candidate.source === 'system' && (!available || !supported(available.version))) {
        available = info ?? available;
      }
    }
    if (candidates[0].source !== 'override' && !supported(available?.version)) {
      for (const command of await versionedPythonCommands()) {
        const info = await probe(command, signal);
        if (ready(info)) return { candidate: { source: 'system', command }, info, available: info };
        if (supported(info?.version)) { available = info; break; }
      }
    }
    return { candidate: null, info: null, available, timedOut };
  }
  async function resolvePython(signal) {
    const candidates = paths.candidates();
    const key = JSON.stringify(candidates);
    if (detected?.key === key) return detected.python;
    const { info, available, timedOut } = await select(candidates, signal);
    const python = info?.path ?? timedOut?.command[0] ?? available?.path ?? candidates[0].command[0];
    if (info) detected = { key, python };
    return python;
  }
  async function detect(signal) {
    const candidates = paths.candidates();
    const override = candidates[0].source === 'override';
    const venvExists = candidates.some(({ source }) => source === 'persistent' || source === 'legacy');
    const [{ info, available, timedOut }, uvFound] = await Promise.all([select(candidates, signal), uvAvailable(signal)]);
    detected = info ? { key: JSON.stringify(candidates), python: info.path } : undefined;
    const canInstall = !override && !timedOut && (supported(available?.version) || uvFound);
    let reason, guidance;
    if (!info) {
      if (timedOut) {
        reason = '现有 Python 环境检测超时。';
        guidance = '已保留现有 Python 环境，请稍等后点击「重新检测」。';
      } else if (override && supported(available?.version)) {
        reason = '指定的 Python 环境缺少可用的 SkillNet 依赖。';
        guidance = `请在该环境中安装 skillnet-ai[ui,graph,dsh]==${expectedSdkVersion}，然后点击「重新检测」。`;
      }
      else if (!canInstall) {
        reason = '未检测到可用的 Python 环境。';
        guidance = 'SkillNet 需要 Python 3.10 或更高版本。安装或更新 Python 后，点击「重新检测」。';
      }
      else reason = '需要安装 SkillNet Python 依赖。';
    }
    return { ready: Boolean(info), canInstall, pythonFound: available?.path ?? null, pythonVersion: available?.version ?? null, uvFound, venvExists,
      sdkVersion: (info ?? available)?.sdk ?? null, expectedSdkVersion, ...(reason && { reason }), ...(guidance && { guidance }), overridden: override };
  }
  function status(signal) {
    const work = detect(signal);
    observations.add(work);
    void work.then(() => observations.delete(work), () => observations.delete(work));
    return work;
  }
  function view(current) {
    if (!current) return null;
    const { id, status, logs, error } = current;
    return { id, status, logs: [...logs], ...(error && { error }) };
  }
  async function start(args) {
    if (args.confirmed !== true) throw new Error('请先确认安装依赖。');
    const mirrors = Object.hasOwn(indexMirrors, args.mirror ?? 'default') ? indexMirrors[args.mirror ?? 'default'] : null;
    if (!mirrors) throw new Error('请选择可用的镜像。');
    if (job?.status === 'running' || job?.status === 'cancelling') return view(job);
    if (checking) return checking;
    checking = (async () => {
      const current = { id: randomUUID(), status: 'running', logs: [], controller: new AbortController() };
      const timeout = AbortSignal.timeout(20 * 60_000);
      const signal = AbortSignal.any([current.controller.signal, timeout]);
      const log = line => { current.logs.push(line); if (current.logs.length > 50) current.logs.shift(); };
      const before = await detect(signal);
      if (!before.ready && !before.canInstall) throw new Error(before.guidance ?? before.reason);
      job = current;
      current.done = (async () => {
        let generation, lastInstallError, published = false;
        try {
          if (!before.ready) {
            generation = await paths.newGeneration();
            let useUv = before.uvFound;
            log('正在创建 Python 虚拟环境…');
            if (useUv) {
              try {
                await command(['uv', 'venv', generation.venv, '--python', supported(before.pythonVersion) ? before.pythonFound : '3.12'], signal, log);
              } catch (error) {
                if (signal.aborted || error.code === unconfirmedExit || !supported(before.pythonVersion)) throw error;
                log('uv 未能创建环境，改用系统 Python 重试。');
                await generation.discard();
                generation = await paths.newGeneration();
                useUv = false;
              }
            }
            if (!useUv) await command([before.pythonFound, '-m', 'venv', generation.venv], signal, log);
            const local = generation.python;
            const install = useUv ? ['uv', 'pip', 'install', '--python', local] : [local, '-m', 'pip', 'install'];
            for (let index = 0; index < mirrors.length; index++) {
              const source = mirrors[index];
              log(index === 0 ? `正在安装依赖（${source.name}）…` : `正在自动切换至${source.name}重试安装…`);
              try {
                await command([...install, '--index-url', source.url, '-r', join(root, 'requirements.txt')], signal, log);
                lastInstallError = null;
                break;
              } catch (error) {
                if (signal.aborted || error.code === unconfirmedExit) throw error;
                lastInstallError = error;
                if (error?.detail) log(`安装失败（${source.name}）：${error.detail}`);
              }
            }
            if (lastInstallError) throw lastInstallError;
            log('正在验证 SkillNet SDK 和依赖组件…');
            let checked = await probe([local], signal);
            if (checked?.timedOut) {
              log('首次启动 Python 超时，正在重新检测已安装的环境。');
              checked = await probe([local], signal);
            }
            if (!ready(checked)) {
              if (checked?.timedOut) throw Object.assign(new Error('本次依赖已安装，但 Python 验证连续超时，已保留该环境。'), { code: 'RUNTIME_PROBE_TIMEOUT' });
              log('未能加载所需版本的 SkillNet SDK 或依赖组件。');
              throw new Error('SkillNet 依赖校验未通过。');
            }
            signal.throwIfAborted();
            await generation.publish();
            published = true;
            await onReady();
          }
          current.status = 'completed';
          log('Python 环境已就绪。');
        } catch (error) {
          if (!published && ![unconfirmedExit, 'RUNTIME_PROBE_TIMEOUT'].includes(error.code)) await generation?.discard().catch(() => {});
          detected = undefined;
          current.status = current.controller.signal.aborted ? 'cancelled' : 'failed';
          current.error = [unconfirmedExit, 'RUNTIME_PROBE_TIMEOUT'].includes(error.code) ? error.message
            : timeout.aborted ? '安装超时，请查看安装日志后重试。'
            : current.status === 'cancelled' ? '已取消安装。'
            : error === lastInstallError ? '已尝试所有下载源，依赖仍未安装成功。请查看安装日志，如遇连接错误，可切换下载源或检查代理。'
            : '安装未完成。请查看安装日志后重试。';
          if (current.status === 'failed' && error?.detail && !current.logs.some(line => line.includes(error.detail))) {
            log(`错误详情：${error.detail}`);
          }
          log(current.error);
        }
      })();
      return view(job);
    })();
    try { return await checking; } finally { checking = undefined; }
  }
  function progress(args = {}) {
    if (args.id && job?.id !== args.id) return null;
    if (args.cancel === true && args.id && job?.status === 'running') {
      job.status = 'cancelling';
      job.controller.abort();
    }
    return view(job);
  }
  function busy() {
    return Boolean(checking || ['running', 'cancelling'].includes(job?.status));
  }
  async function prepareForUpdate() {
    await Promise.allSettled(observations);
    const signal = AbortSignal.timeout(180_000);
    const candidates = paths.candidates();
    if (candidates[0].source === 'override') {
      const override = await probe(candidates[0].command, signal);
      const configured = override?.path || candidates[0].command[0];
      const path = await realpath(configured).catch(() => null);
      if ((isAbsolute(configured) && !outside(resolve(root), configured)) ||
          (path && !outside(await realpath(root), path))) throw new Error('手动配置的 Python 位于插件目录内。');
      return;
    }
    const { candidate, info, timedOut } = await select(candidates, signal);
    if (timedOut?.source === 'legacy') throw new Error('旧版 Python 环境检测超时，请重新检测后再更新插件。');
    if (candidate?.source !== 'legacy') return;
    const generation = await paths.newGeneration();
    try {
      // Build launchers at their final location. Only the installed libraries
      // are copied, since venv scripts embed the old absolute path.
      await command([info.path, '-m', 'venv', '--without-pip', generation.venv], signal);
      const target = await probe([generation.python], signal);
      if (!target?.site) throw new Error('无法验证新建的 Python 环境，请重新检测后再更新插件。');
      const sourceSite = await realpath(info.site);
      const targetSite = await realpath(target.site);
      if (outside(await realpath(join(root, '.venv')), sourceSite) || outside(await realpath(generation.venv), targetSite)) {
        throw new Error('Python 依赖目录超出虚拟环境。');
      }
      await cp(sourceSite, targetSite, { recursive: true, verbatimSymlinks: true });
      if (!ready(await probe([generation.python], signal))) throw new Error('迁移后的 SkillNet SDK 未通过校验。');
      signal.throwIfAborted();
      await generation.publish();
    } catch (error) {
      if (error.code !== unconfirmedExit) await generation.discard().catch(() => {});
      throw error;
    }
  }
  return { status, start, progress, resolvePython, busy, prepareForUpdate, async dispose() {
    await checking?.catch(() => {});
    if (job?.status === 'running') job.controller.abort();
    await job?.done;
  } };
}

function outside(base, path) {
  const from = relative(base, path);
  return from === '..' || from.startsWith(`..${sep}`) || isAbsolute(from);
}
