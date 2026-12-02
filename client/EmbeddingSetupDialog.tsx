import React, { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, Check, Eye, EyeOff, Loader2 } from 'lucide-react'
import { api } from './api'
import { DialogHeader } from './DialogHeader'
import { embeddingHelp, embeddingPlaceholders, embeddingSummary, sameEmbeddingOrigin, savedEmbeddingKey } from './embeddingSettings'
import type { EmbeddingSummary } from './embeddingSettings'

export type EmbeddingSetupMode = 'build' | 'update' | 'configure'
const submitLabel = { build: '验证并开始建图', update: '验证并更新图谱', configure: '验证并保存' } as const

type Draft = { embedding_base_url: string, embedding_model: string, embedding_api_key?: string }

export async function verifyAndSaveEmbedding(draft: Draft, signal: AbortSignal, onSave: () => void, request = api) {
  const checked = (await request('diagnose', { checks: ['embedding'], draft }, signal))?.embedding
  signal.throwIfAborted()
  if (!checked?.ok) throw new Error(checked?.message || '无法验证向量模型，请重试。')
  onSave()
  const saved = await request('settings', { values: draft }, signal)
  signal.throwIfAborted()
  return { status: checked as { dimensions?: number, ms?: number }, summary: embeddingSummary(saved) }
}

export function EmbeddingSetupDialog({ mode, initial, onClose, onSaved }: {
  mode: EmbeddingSetupMode, initial?: EmbeddingSummary, onClose: () => void,
  onSaved: (summary: EmbeddingSummary) => void,
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const address = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const finish = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const headingId = useId()
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl || '')
  const [model, setModel] = useState(initial?.model || '')
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [phase, setPhase] = useState<'checking' | 'saving' | 'saved' | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ dimensions?: number, ms?: number } | null>(null)
  const reuseKey = Boolean(initial?.hasKey && sameEmbeddingOrigin(initial.baseUrl, baseUrl))
  const canClose = phase !== 'saving' && phase !== 'saved'

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    address.current?.focus()
    return () => {
      pending.current?.abort()
      clearTimeout(finish.current)
      if (element?.open) element.close()
    }
  }, [])

  function dismiss() {
    if (!canClose) return
    pending.current?.abort()
    dialog.current?.close()
    onClose()
  }

  function updateEndpoint(nextBaseUrl: string) {
    if (!sameEmbeddingOrigin(baseUrl, nextBaseUrl)) setKey('')
    setBaseUrl(nextBaseUrl)
    setError('')
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending.current || phase) return
    const endpoint = baseUrl.trim()
    const name = model.trim()
    const nextKey = key.trim()
    const url = URL.parse(endpoint)
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      setError('请输入 HTTP 或 HTTPS 地址，去除其中的账号、密码、查询参数和片段标识。')
      address.current?.focus()
      return
    }
    if (!name) {
      setError('请输入向量模型名称。')
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setError('')
    setPhase('checking')
    try {
      const draft = { embedding_base_url: endpoint, embedding_model: name, ...(nextKey && { embedding_api_key: nextKey }) }
      const { status, summary } = await verifyAndSaveEmbedding(draft, controller.signal, () => setPhase('saving'))
      setKey('')
      setResult(status)
      setPhase('saved')
      finish.current = setTimeout(() => onSaved(summary), 500)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : '无法验证向量模型，请重试。')
        setPhase(null)
      }
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  return <dialog ref={dialog} className="dsh-use-dialog dsh-embedding-dialog" aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); dismiss() }}>
    <DialogHeader id={headingId} title="配置向量模型" subtitle={embeddingHelp} disabled={!canClose} onClose={dismiss} />
    <form onSubmit={submit}>
      <fieldset disabled={Boolean(phase)}>
        <label className="dsh-embedding-field"><span>接口地址</span>
          <input ref={address} type="text" inputMode="url" autoComplete="off" required maxLength={4096}
            value={baseUrl} placeholder={embeddingPlaceholders.embedding_base_url} onChange={event => updateEndpoint(event.target.value)} />
        </label>
        <label className="dsh-embedding-field"><span>模型名称</span>
          <input value={model} autoComplete="off" required maxLength={4096} placeholder={embeddingPlaceholders.embedding_model}
            onChange={event => { setModel(event.target.value); setError('') }} />
        </label>
        <div className="dsh-embedding-field">
          <label htmlFor={`${headingId}-key`}>API 密钥</label>
          <div className="dsh-embedding-secret-wrap">
            <input id={`${headingId}-key`} type={showKey ? 'text' : 'password'} autoComplete="off" value={key} maxLength={4096}
              onChange={event => { setKey(event.target.value); setError('') }}
              placeholder={reuseKey ? savedEmbeddingKey : embeddingPlaceholders.embedding_api_key} />
            <button type="button" className="dsh-embedding-reveal" onClick={() => setShowKey(value => !value)}
              aria-label={showKey ? '隐藏密钥' : '显示密钥'} title={showKey ? '隐藏密钥' : '显示密钥'}>
              {showKey ? <EyeOff size={15} strokeWidth={1.8} aria-hidden="true" /> : <Eye size={15} strokeWidth={1.8} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </fieldset>
      <footer className="dsh-embedding-footer">
        {error && <p className="dsh-embedding-feedback is-error" role="alert"><AlertCircle size={15} strokeWidth={1.9} aria-hidden="true" /><span>{error}</span></p>}
        {result && <p className="dsh-embedding-feedback is-success" role="status"><Check size={15} strokeWidth={2.1} aria-hidden="true" /><span>已连接（{result.dimensions} 维，{result.ms} ms）</span></p>}
        <div className="dsh-embedding-actions">
          <button type="button" className="dsh-workbench-action" onClick={dismiss} disabled={!canClose}>取消</button>
          <button type="submit" className="primary-button" disabled={Boolean(phase)} aria-busy={phase === 'checking' || phase === 'saving'}>
            {(phase === 'checking' || phase === 'saving') && <Loader2 size={15} className="dsh-progress-icon" aria-hidden="true" />}
            {phase === 'checking' ? '正在验证连接…' : phase === 'saving' ? '正在保存…' : submitLabel[mode]}
          </button>
        </div>
      </footer>
    </form>
  </dialog>
}
