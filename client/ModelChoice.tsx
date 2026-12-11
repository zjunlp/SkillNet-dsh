import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { Select } from './Select'

export type ModelTarget = { sessionId?: string, modelSource?: string }
export type ModelContexts = {
  default?: { model: string }
  sessions: { sessionId: string, title: string, selection?: { model: string } }[]
}
export const customAnalysisModel = '自定义分析模型'

export function ModelChoice({ value, onChange, onLoad, showRefresh = true }: { value: ModelTarget, onChange: (value: ModelTarget) => void, onLoad?: (contexts: ModelContexts) => void, showRefresh?: boolean }) {
  const [contexts, setContexts] = useState<ModelContexts | null>(null)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  async function load() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    try {
      const data = await api('model-context', {}, AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]))
      if (controller.signal.aborted) return
      if (!Array.isArray(data?.sessions)) throw new Error('无法读取模型列表。')
      const contexts: ModelContexts = {
        default: typeof data.default?.model === 'string' ? data.default : undefined,
        sessions: data.sessions.flatMap((item: any) => typeof item?.sessionId === 'string' ? [{
          sessionId: item.sessionId,
          title: typeof item.title === 'string' ? item.title : item.sessionId,
          selection: typeof item.selection?.model === 'string' ? item.selection : undefined,
        }] : []),
      }
      setContexts(contexts); onLoad?.(contexts); setError('')
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '无法读取模型列表。')
    } finally {
      if (request.current === controller) request.current = null
    }
  }
  useEffect(() => { void load(); return () => request.current?.abort() }, [])
  const model = contexts?.default
  const session = value.sessionId && contexts?.sessions.find(item => item.sessionId === value.sessionId)
  const title = value.modelSource === 'sdk' ? customAnalysisModel : session ? `${session.title}${session.selection ? ` / ${session.selection.model}` : ''}` : `DSH 默认模型${model ? ` / ${model.model}` : ''}`
  return <div className="dsh-model-choice"><label className="collection-control dsh-model-label"><span>使用模型</span><Select aria-label="使用模型" title={title} value={value.modelSource === 'sdk' ? 'sdk' : value.sessionId || ''} onValueChange={value => onChange(value === 'sdk' ? { modelSource: 'sdk' } : { sessionId: value || undefined })}>
    <option value="">DSH 默认模型{model ? ` / ${model.model}` : ''}</option>
    {contexts?.sessions.map(item => <option key={item.sessionId} value={item.sessionId}>{item.title}{item.selection ? ` / ${item.selection.model}` : ''}</option>)}
    <option value="sdk">{customAnalysisModel}</option>
  </Select></label>{showRefresh && <button type="button" onClick={() => void load()}>刷新对话</button>}{error && <span role="alert">{error}</span>}</div>
}
