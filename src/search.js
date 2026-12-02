import defaults from './search-defaults.json' with { type: 'json' };

function searchStatus(error) {
  const status = Number(error?.status ?? error?.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 600) return status;
  const message = String(error?.message || error);
  const match = message.match(/(?:\b(?:http|status(?: code)?)\s*[:=]?\s*|^|failed:\s*)([45]\d\d)\b|\b([45]\d\d)\s+(?:Client|Server|Bad Gateway|Service Unavailable|Gateway Timeout)\b/i);
  return Number(match?.[1] ?? match?.[2]);
}

function searchFailure(error, mode) {
  const message = String(error?.message || error);
  const label = mode === 'vector' ? '语义检索' : '关键词检索';
  const status = searchStatus(error);
  if ([401, 403].includes(status)) return `${label}服务拒绝访问，请检查访问权限。`;
  if (status === 429) return `${label}请求过于频繁，请稍后重试。`;
  if ([408, 504].includes(status) || /time.?out|timed out|超时/i.test(`${error?.name || ''} ${error?.code || ''} ${message}`)) return `${label}响应超时，请稍后重试。`;
  if ([500, 502, 503].includes(status)) return `${label}服务暂时不可用，请稍后重试。`;
  if (/connection|connect|network|offline|ENOTFOUND|ECONN|网络|连接/i.test(message)) return `无法连接${label}服务，请检查网络后重试。`;
  return `${label}未完成，请稍后重试。`;
}

export function createSearch(run) {
  return async (args, signal) => {
    const q = typeof args.q === 'string' ? args.q.trim() : '';
    if (!q || q.length > 4000) throw new Error('请输入不超过 4000 字的检索任务。');
    const mode = args.mode ?? defaults.mode;
    if (mode !== 'keyword' && mode !== 'vector') throw new Error('请选择关键词或语义检索方式。');
    const sort = args.sort_by ?? defaults.sort_by;
    if (mode === 'vector' && sort !== 'relevance') throw new Error('星标和最近更新排序仅适用于关键词检索。');
    const limit = Math.max(1, Math.min(defaults.max_limit[mode], Number(args.limit) || defaults.limit));
    const minStars = args.min_stars || 0;
    const options = mode === 'keyword'
      ? { page: args.page || 1, min_stars: minStars, sort_by: sort }
      : { threshold: args.threshold ?? defaults.threshold };
    signal?.throwIfAborted();
    try {
      const result = await run({ action: 'search', q, mode, limit, category: args.category, ...options }, signal);
      // The public vector endpoint accepts category and threshold, but not a star filter.
      if (mode === 'vector' && minStars > 0) {
        return { ...result, skills: result.skills.filter(skill => Number(skill.stars ?? 0) >= minStars) };
      }
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      throw new Error(searchFailure(error, mode), { cause: error });
    }
  };
}
