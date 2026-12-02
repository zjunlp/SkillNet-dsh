const labels = {
  embedding_base_url: '向量模型地址',
  embedding_model: '向量模型名称',
};

export const requiredEmbeddingFields = Object.keys(labels);

export function analysisMode(mode) {
  if (mode === 'model') throw new Error('建图仅支持自动或向量检索模式。');
  if (mode !== undefined && !['auto', 'vector'].includes(mode)) throw new Error('建图使用向量检索。');
  return 'vector';
}

export function requireEmbedding(fields = {}) {
  const missing = requiredEmbeddingFields.filter(key => !fields[key]?.value);
  if (missing.length) {
    const error = new Error(`建图需要先配置向量模型（缺少：${missing.map(key => labels[key]).join('、')}）。`);
    error.code = 'EMBEDDING_REQUIRED';
    throw error;
  }
}
