import { readFeatures } from '../features.js';
import { requiredEmbeddingFields } from '../analysis-embedding.js';

const embeddingFields = [...requiredEmbeddingFields, 'embedding_api_key'];
const endpoints = { api_key: 'base_url', embedding_api_key: 'embedding_base_url', explorer_api_key: 'explorer_base_url' };
const secrets = [...Object.keys(endpoints), 'github_token'];
const fields = ['base_url', 'model', 'embedding_base_url', 'embedding_model', 'explorer_base_url', 'explorer_model', 'github_mirror'];
const credential = key => `DSH_SKILLNET_${key.toUpperCase()}`;
const urlFields = new Set(['base_url', 'embedding_base_url', 'explorer_base_url', 'github_mirror']);
function validatedSettings(changes, keys) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('配置必须是对象。');
  return Object.fromEntries(Object.entries(changes).map(([key, value]) => {
    if (!keys.includes(key) || typeof value !== 'string') throw new Error('未知的配置字段。');
    if (value.length > 4096) throw new Error('配置值过长。');
    value = value.trim();
    if (urlFields.has(key) && value) {
      const url = URL.parse(value);
      if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('请填写不含凭据和查询参数的 HTTP(S) 地址。');
    }
    return [key, value];
  }).filter(([key, value]) => !secrets.includes(key) || value));
}

export function createWorkspaceSettings(ctx, run, home, { read, save, serial }, { onRoutingChanged }) {
  // SDK defaults can come from its config file or the host environment.
  async function endpointChange(stored, changes, signal) {
    const switched = new Set();
    const origins = {};
    let defaults;
    for (const [key, address] of Object.entries(endpoints)) {
      if (!changes || !(address in changes || key in changes)) continue;
      if (!stored[address] || changes[address] === '') {
        defaults ??= (await run({ action: 'settings', _settings: {} }, signal)).fields;
      }
      const previous = stored[address] || defaults?.[address]?.value;
      const next = Object.hasOwn(changes, address) ? changes[address] || defaults?.[address]?.value : previous;
      origins[key] = URL.parse(next || '')?.origin ?? null;
      const previousOrigin = stored.credentialOrigins?.[key] ?? URL.parse(previous || '')?.origin ?? null;
      if (previousOrigin !== origins[key]) switched.add(key);
    }
    return { switched, origins };
  }

  // Read the address and its credential together while settings writes are serialized.
  function snapshot(keys, draft, signal) {
    return serial(async () => {
      const stored = await read('settings.json', {});
      const { switched } = await endpointChange(stored, draft, signal);
      const result = {};
      for (const key of keys) {
        if (draft && Object.hasOwn(draft, key)) result[key] = draft[key];
        else if (switched.has(key) || stored.credentialOrigins?.[key] === null ||
          (key === 'embedding_api_key' && stored.embedding_anonymous)) result[key] = '';
        else if (secrets.includes(key)) {
          const found = await ctx.credentials.resolve(credential(key));
          if (found) {
            result[key] = found.value;
            // A key-only profile follows the SDK address. Recheck it in the worker on every use.
            if (stored.credentialOrigins?.[key] && !stored[endpoints[key]]) {
              (result._credential_origins ??= {})[key] = stored.credentialOrigins[key];
            }
          }
        } else if (Object.hasOwn(stored, key)) result[key] = stored[key];
      }
      return result;
    });
  }
  async function configured(request, signal, invokeHost, onProgress) {
    if (request.action === 'evaluate') {
      const { injectionDetails } = await readFeatures(home);
      if (!injectionDetails) request = { ...request, injectionDetails };
    }
    if (['local-library', 'check', 'validate', 'discover', 'search'].includes(request.action)) return run(request, signal);
    if (request.action === 'source-status') {
      const found = await ctx.credentials.resolve(credential('github_token'));
      return run({ ...request, _settings: found ? { github_token: found.value } : {} }, signal);
    }
    const settings = { ...await snapshot([...fields, ...secrets]), explorer_backend: 'dsh' };
    if (request._host_model || request.action === 'analysis-step' || (request.action === 'analysis-plan' && request.modelSelection)) { delete settings.api_key; delete settings.explorer_api_key; }
    const { evaluationSdkModel, ...payload } = request;
    if (evaluationSdkModel) {
      const expected = evaluationSdkModel;
      if (settings.model !== expected.model || settings.base_url !== expected.baseUrl) {
        const { fields } = await run({ action: 'settings', _settings: settings }, signal);
        if (fields.model?.value !== expected.model || fields.base_url?.value !== expected.baseUrl) {
          throw new Error('自定义分析模型配置已改变，请恢复本批次使用的模型名称和接口地址。');
        }
      }
    }
    return run({ ...payload, _settings: settings }, signal, invokeHost, onProgress);
  }
  // Keep UI preferences out of SDK fields and credential resolution.
  async function setLanguage(mode) {
    if (!['auto', 'zh', 'en'].includes(mode)) throw new Error('请选择有效的插件语言。');
    return serial(async () => {
      const settings = await read('settings.json', {});
      if (mode === 'auto') delete settings.ui_language;
      else settings.ui_language = mode;
      await save('settings.json', settings);
      return mode;
    });
  }
  async function routingConfig(args = {}) {
    if (!Object.hasOwn(args, 'enabled')) return { enabled: (await read('settings.json', {})).routing_enabled !== false };
    const { enabled } = args;
    if (typeof enabled !== 'boolean') throw new Error('enabled 必须是布尔值。');
    return serial(async () => {
      const settings = await read('settings.json', {});
      if (settings.routing_enabled !== enabled) {
        await save('settings.json', { ...settings, routing_enabled: enabled });
      }
      await onRoutingChanged?.(enabled);
      return { enabled };
    });
  }
  async function settings(args = {}, signal) {
    if (args.values || args.clearSecrets?.length) await serial(async () => {
      const changes = validatedSettings(args.values ?? {}, [...fields, ...secrets]);
      const values = await read('settings.json', {});
      const { switched, origins } = await endpointChange(values, changes, signal);
      const clear = new Set(args.clearSecrets || []);
      for (const key of Object.keys(endpoints)) {
        if (changes[key] && !clear.has(key) && !origins[key]) throw new Error('保存 API 密钥前，请填写对应的模型接口地址。');
      }
      for (const key of switched) if (!changes[key]) clear.add(key);
      for (const [key, value] of Object.entries(changes)) {
        if (fields.includes(key)) {
          if (value) values[key] = value; else delete values[key];
        }
      }
      const bindings = { ...values.credentialOrigins };
      if (values.embedding_anonymous) bindings.embedding_api_key = null;
      delete values.embedding_anonymous;
      for (const key of clear) if (Object.hasOwn(endpoints, key)) bindings[key] = null;
      values.credentialOrigins = bindings;
      // Credentials and settings have separate stores. Block every changed origin
      // before replacing a credential, including saves that change several groups.
      if (Array.from(switched).some(key => changes[key] && !clear.has(key))) {
        const blocked = { ...bindings };
        for (const key of switched) blocked[key] = null;
        await save('settings.json', { ...values, credentialOrigins: blocked });
      }
      for (const key of Object.keys(endpoints)) {
        if (changes[key] && !clear.has(key)) bindings[key] = origins[key];
      }
      for (const key of secrets) if (changes[key] && !clear.has(key)) await ctx.credentials.set(credential(key), changes[key]);
      await save('settings.json', values);
      for (const key of clear) if (secrets.includes(key)) await ctx.credentials.unset(credential(key));
    });
    return configured({ action: 'settings' }, signal);
  }
  async function diagnose(args, signal) {
    const allowed = ['environment', 'catalog', 'github', 'embedding', 'llm'];
    const checks = args.checks ?? allowed.slice(0, 3);
    if (!Array.isArray(checks) || checks.length > allowed.length || !checks.every(check => allowed.includes(check))) {
      throw new Error('所选检查项无效。');
    }
    const embeddingOnly = checks.length === 1 && checks[0] === 'embedding';
    if (args.draft !== undefined && !embeddingOnly) throw new Error('仅向量连接测试支持临时配置。');
    const draft = args.draft === undefined ? undefined : validatedSettings(args.draft, embeddingFields);
    if (!draft && !(await readFeatures(home)).settingsDiagnostics) return null;
    const keys = [
      ...(checks.includes('github') ? ['github_token'] : []),
      ...(checks.includes('embedding') ? embeddingFields : []),
      ...(checks.includes('llm') ? ['api_key', 'base_url', 'model'] : []),
    ];
    const settings = await snapshot(keys, draft, signal);
    return run({ action: 'diagnose', checks: [...new Set(checks)], _settings: settings }, signal);
  }
  return { configured, routingConfig, setLanguage, settings, diagnose };
}
