export interface EmbeddingPreset {
  id: 'siliconflow' | 'openai' | 'ollama' | 'custom'
  label: string
  badge?: string
  baseUrl: string
  model: string
  keyPlaceholder: string
  consoleUrl?: string
  consoleLabel?: string
  guideTitle?: string
  steps?: readonly string[]
}

export const embeddingPresets: readonly EmbeddingPreset[] = [
  {
    id: 'siliconflow',
    label: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'BAAI/bge-m3',
    keyPlaceholder: '输入硅基流动 API 密钥',
    consoleUrl: 'https://cloud.siliconflow.cn',
    consoleLabel: '打开硅基流动控制台',
    guideTitle: '获取 API 密钥',
    steps: [
      '在硅基流动控制台的「API 密钥」页面创建密钥。',
      '复制密钥并粘贴到下方的「API 密钥」字段。',
    ],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'text-embedding-3-small',
    keyPlaceholder: '输入 OpenAI API 密钥',
  },
  {
    id: 'ollama',
    label: 'Ollama',
    badge: '本地',
    baseUrl: 'http://localhost:11434/v1',
    model: 'bge-m3',
    keyPlaceholder: '本地 Ollama 可留空',
  },
  {
    id: 'custom',
    label: '自定义',
    baseUrl: '',
    model: '',
    keyPlaceholder: '输入服务提供商的 API 密钥',
  },
]

export function detectPreset(baseUrl: string, model: string) {
  const endpoint = baseUrl.trim().replace(/\/+$/, '')
  if (!endpoint && !model.trim()) return 'siliconflow'
  return embeddingPresets.find(preset => preset.baseUrl === endpoint && preset.model === model.trim())?.id ?? 'custom'
}

export function matchSavedPreset(baseUrl: string, model: string): EmbeddingPreset['id'] | null {
  const endpoint = baseUrl.trim().replace(/\/+$/, '')
  if (!endpoint && !model.trim()) return null
  return embeddingPresets.find(preset => preset.baseUrl === endpoint && preset.model === model.trim())?.id ?? 'custom'
}

export function safeEndpointHost(baseUrl: string) {
  const trimmed = baseUrl.trim()
  if (!trimmed) return ''
  const parsed = URL.parse(trimmed)
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) return ''
  return parsed.host
}

export type EmbeddingSummary = { baseUrl: string, model: string, hasKey: boolean, configured: boolean }
export const settingsUpdated = 'skillnet-settings-updated'

export function embeddingSummary(settings: { fields?: Record<string, { value?: unknown }> } | null): EmbeddingSummary {
  const fields = settings?.fields
  const baseUrl = typeof fields?.embedding_base_url?.value === 'string' ? fields.embedding_base_url.value : ''
  const model = typeof fields?.embedding_model?.value === 'string' ? fields.embedding_model.value : ''
  const hasKey = fields?.embedding_api_key?.value === true
  return { baseUrl, model, hasKey, configured: Boolean(baseUrl && model && hasKey) }
}

export function sameEmbeddingOrigin(first: string, second: string) {
  if (!first || !second) return false
  const current = URL.parse(first)
  return !!current && current.origin === URL.parse(second)?.origin
}
