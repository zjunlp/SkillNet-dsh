export const embeddingHelp = '使用兼容 OpenAI Embeddings API 的服务构建技能关系图。'
export const optionalEmbeddingKey = '服务无需认证时可留空。'
export const savedKeyPlaceholder = '留空使用已保存的密钥'

export type EmbeddingSummary = { baseUrl: string, model: string, hasKey: boolean, configured: boolean }
export const settingsUpdated = 'skillnet-settings-updated'

export function embeddingSummary(settings: { fields?: Record<string, { value?: unknown }> } | null): EmbeddingSummary {
  const fields = settings?.fields
  const baseUrl = typeof fields?.embedding_base_url?.value === 'string' ? fields.embedding_base_url.value : ''
  const model = typeof fields?.embedding_model?.value === 'string' ? fields.embedding_model.value : ''
  const hasKey = fields?.embedding_api_key?.value === true
  return { baseUrl, model, hasKey, configured: Boolean(baseUrl && model) }
}

export function sameEmbeddingOrigin(first: string, second: string) {
  if (!first || !second) return false
  const current = URL.parse(first)
  return !!current && current.origin === URL.parse(second)?.origin
}
