export const requiredText = (value, name, limit = 100_000) => {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error(`${name}不能为空或超过长度限制。`);
  return value.trim();
};

export const vectorRouteIssue = data => {
  if (!data?.graph || data.analysisError) return '请先配置向量模型并建图，再运行向量路由。';
  if (data.graph.embedding_model === '') return '当前图谱不含向量索引，请更新图谱后重试。';
  if (data.pendingProfiles?.length) return '向量索引缺少部分技能画像，请在面板更新图谱后重新路由。';
  if (data.changedSkills || data.addedSkills || data.removedSkills) return '技能文件有变化，请先重新建图。';
  return null;
};

const requestedRouteCap = [
  /(?:最多|至多|不超过)\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(?:个|项|条)?\s*技能/giu,
  /(?:(?:最多|至多|不超过)\s*(?:推荐|返回|选出?|列出)|(?:推荐|返回|选出?|列出)\s*(?:最多|至多|不超过))\s*(\d+|[一二两三四五六七八九十]{1,3})\s*(?:个|项|条)(?=\s*(?:技能|[，。；、,.!?！？;]|$))/giu,
  /\b(?:at most|up to|no more than)\s+(\d+)\s+skills?\b/giu,
];
export function routeLimit(k, message) {
  const userText = (message?.content || []).filter(block => block.type === 'text').map(block => block.text).join('\n').normalize('NFKC');
  let limit = Math.max(1, Math.min(20, Math.trunc(Number(k)) || 5));
  for (const pattern of requestedRouteCap) {
    for (const [, raw] of userText.matchAll(pattern)) {
      const digits = '零一二三四五六七八九';
      const chinese = raw.replaceAll('两', '二');
      const [tens, ones] = chinese.split('十');
      const cap = /^\d+$/.test(raw) ? Number(raw) : ones === undefined ? digits.indexOf(tens)
        : (tens ? digits.indexOf(tens) : 1) * 10 + (ones ? digits.indexOf(ones) : 0);
      if (cap >= 1) limit = Math.min(limit, cap);
    }
  }
  return limit;
}
