import { useEffect, useState } from 'react'
import { api } from './api'
import { Select } from './Select'

export type ModelTarget = { sessionId?: string, modelSource?: string }

export function ModelChoice({ value, onChange, onLoad, showRefresh = true }: { value: ModelTarget, onChange: (value: ModelTarget) => void, onLoad?: (contexts: any) => void, showRefresh?: boolean }) {
  const [contexts, setContexts] = useState<any>(null)
  const [error, setError] = useState('')
  async function load() { try { const value = await api('model-context'); setContexts(value); onLoad?.(value); setError('') } catch (e: any) { setError(e.message) } }
  useEffect(() => { void load() }, [])
  const model = contexts?.default
  const selected = value.modelSource === 'sdk' ? '独立 API（高级）' : value.sessionId ? contexts?.sessions.find((item: any) => item.sessionId === value.sessionId) : null
  const title = typeof selected === 'string' ? selected : selected ? `${selected.title}${selected.selection ? ` / ${selected.selection.model}` : ''}` : `DSH 默认模型${model ? ` / ${model.model}` : ''}`
  return <div className="dsh-model-choice"><label className="collection-control dsh-model-label"><span>使用模型</span><Select aria-label="使用模型" title={title} value={value.modelSource === 'sdk' ? 'sdk' : value.sessionId || ''} onValueChange={value => onChange(value === 'sdk' ? { modelSource: 'sdk' } : { sessionId: value || undefined })}>
    <option value="">DSH 默认模型{model ? ` / ${model.model}` : ''}</option>
    {contexts?.sessions.map((item: any) => <option key={item.sessionId} value={item.sessionId}>{item.title}{item.selection ? ` / ${item.selection.model}` : ''}</option>)}
    <option value="sdk">独立 API（高级）</option>
  </Select></label>{showRefresh && <button type="button" onClick={() => void load()}>刷新对话</button>}{error && <span role="alert">{error}</span>}</div>
}
