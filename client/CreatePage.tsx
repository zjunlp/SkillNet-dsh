import React, { useEffect, useRef, useState } from 'react'
import { FileText, FolderGit2, MessageSquare, PenLine, Route, Upload } from 'lucide-react'
import { api } from './api'
import { Select } from './Select'
import { customAnalysisModel, ModelChoice } from './ModelChoice'
import { TaskList } from './TaskList'
import type { ModelContexts, ModelTarget } from './ModelChoice'
import { useFeatures } from './features'

const sources = { prompt: '需求描述', conversation: 'DSH 对话', trajectory: '任务记录', document: '文档', github: 'GitHub 仓库' }
const sourceIcons = { prompt: PenLine, conversation: MessageSquare, trajectory: Route, document: FileText, github: FolderGit2 }
type Source = keyof typeof sources
export function CreatePage({ active, target, onTarget }: { active: boolean, target: ModelTarget, onTarget: (value: ModelTarget) => void }) {
  const { remoteEvaluateAndCreateExtras } = useFeatures()
  const [maxFiles, setMaxFiles] = useState('50')
  const [type, setType] = useState<Source>('prompt')
  const [inputs, setInputs] = useState<Record<Source, string>>({ prompt: '', conversation: '', trajectory: '', document: '', github: '' })
  const [contexts, setContexts] = useState<ModelContexts | null>(null)
  const [sourceSessionId, setSourceSessionId] = useState('')
  const [documentName, setDocumentName] = useState('')
  const [documentTruncated, setDocumentTruncated] = useState(false)
  const [documentLength, setDocumentLength] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [running, setRunning] = useState(false)
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [latestTaskId, setLatestTaskId] = useState<string>()
  const [scrollToDraft, setScrollToDraft] = useState(false)
  const pending = useRef(false)
  const upload = useRef<HTMLInputElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const readController = useRef<AbortController | null>(null)
  const locked = submitting || running || Boolean(pendingTaskId)
  const content = inputs[type]
  const sessions = contexts?.sessions || []
  const selectedModel = target.sessionId ? sessions.find(item => item.sessionId === target.sessionId) : null
  const modelLabel = target.modelSource === 'sdk' ? customAnalysisModel : selectedModel?.selection?.model || (!target.sessionId && contexts?.default?.model) || (target.sessionId ? '所选 DSH 对话的模型' : 'DSH 默认模型')
  useEffect(() => () => readController.current?.abort(), [])
  useEffect(() => {
    if (!active || !scrollToDraft) return
    result.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    setScrollToDraft(false)
  }, [active, scrollToDraft])

  function changeSource(value: Source) {
    readController.current?.abort(); readController.current = null
    setReading(false); setError(''); setType(value)
  }
  function setContent(value: string) { setInputs(previous => ({ ...previous, [type]: value })) }
  async function readConversation() {
    const sessionId = sourceSessionId
    if (!sessionId || reading || locked) return
    const controller = new AbortController(); readController.current = controller
    setReading(true); setError('')
    try {
      const value = await api('conversation', { sessionId }, controller.signal)
      if (!controller.signal.aborted) setInputs(previous => ({ ...previous, conversation: value.content }))
    } catch (cause: any) { if (!controller.signal.aborted) setError(cause.message) }
    finally { if (readController.current === controller) { readController.current = null; setReading(false) } }
  }
  async function readDocument(file?: File) {
    if (!file || locked) return
    readController.current?.abort()
    readController.current = null
    setReading(false)
    setError('')
    setDocumentName('')
    setDocumentTruncated(false)
    setDocumentLength(0)
    setInputs(previous => ({ ...previous, document: '' }))
    if (file.size > 4 * 1024 * 1024) {
      setError('文档须在 4 MB 以内。')
      return
    }
    const controller = new AbortController()
    readController.current = controller
    setReading(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (controller.signal.aborted) return
      const pieces = []
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        pieces.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)))
      }
      const value = await api('document-preview', { name: file.name, data: btoa(pieces.join('')) }, controller.signal)
      if (controller.signal.aborted) return
      setDocumentName(file.name)
      setDocumentTruncated(value.truncated)
      setDocumentLength([...value.content].length)
      setInputs(previous => ({ ...previous, document: value.content }))
    } catch (cause: any) {
      if (!controller.signal.aborted) setError(cause.message)
    } finally {
      if (readController.current === controller) { readController.current = null; setReading(false) }
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending.current || locked || reading || !content.trim()) return
    pending.current = true; setSubmitting(true); setError('')
    try {
      const inputType = type === 'document' ? 'prompt' : type
      const options = remoteEvaluateAndCreateExtras && type === 'github' ? { max_files: Number(maxFiles || 50) } : {}
      const task = await api('start', { ...target, action: 'create', input_type: inputType, content, ...options })
      setLatestTaskId(task.id); setPendingTaskId(task.id); setRevision(value => value + 1)
    } catch (cause: any) { setError(cause.message) }
    finally { pending.current = false; setSubmitting(false) }
  }
  return <main className="dsh-page dsh-create-page" hidden={!active}>
    <header className="dsh-create-heading"><h1>创建技能</h1><p>选择来源，生成可编辑的技能草稿。</p></header>
    <form className="dsh-create-card" onSubmit={event => void submit(event)}>
      <fieldset className="dsh-create-fields" disabled={locked}>
        <legend className="dsh-sr-only">创建来源</legend>
        <div className="dsh-create-sources" role="radiogroup" aria-label="创建来源">
          {(Object.entries(sources) as [Source, string][]).map(([value, label]) => {
            const Icon = sourceIcons[value]
            return <label key={value}><input type="radio" name="skillnet-create-source" value={value} checked={type === value} onChange={() => changeSource(value)} /><span><Icon size={14} strokeWidth={1.8} aria-hidden="true" />{label}</span></label>
          })}
        </div>
        {type === 'conversation' && <div className="dsh-create-conversation">
          <label><span>来源对话</span><Select compact aria-label="来源对话" value={sourceSessionId} onValueChange={value => {
            readController.current?.abort(); readController.current = null; setReading(false); setSourceSessionId(value); setInputs(previous => ({ ...previous, conversation: '' })); setError('')
          }}><option value="" disabled>{contexts ? '请选择来源对话' : '正在读取对话列表…'}</option>{sessions.map(item => <option key={item.sessionId} value={item.sessionId}>{item.title}</option>)}</Select></label>
          <button type="button" disabled={reading || !sourceSessionId} onClick={() => void readConversation()}>{reading ? '正在读取…' : '读取对话'}</button>
        </div>}
        {type === 'document' && <div className="dsh-create-upload" data-dragging={dragging} onDragOver={event => {
          event.preventDefault(); if (!locked) setDragging(true)
        }} onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }} onDrop={event => {
          event.preventDefault(); setDragging(false); void readDocument(event.dataTransfer.files[0])
        }}>
          <input ref={upload} type="file" aria-label="选择文档" accept={remoteEvaluateAndCreateExtras ? '.md,.txt,.docx,.pptx,.pdf' : '.md,.txt,.docx,.pdf'} hidden onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            void readDocument(file)
          }} />
          <Upload size={19} strokeWidth={1.8} aria-hidden="true" />
          <div>{reading ? <p role="status">正在提取文字…</p> : documentName
            ? <><p role="status" title={documentName}>已读取 {documentName}{documentTruncated ? '，仅保留前 50,000 字符' : ''}</p><small>{documentLength.toLocaleString('zh-CN')} 字符</small></>
            : <><strong>拖入文档或从本机选择</strong><small>{remoteEvaluateAndCreateExtras ? 'Markdown、TXT、Word、PPT、PDF' : 'Markdown、TXT、Word、PDF'} · 最大 4 MB</small></>}</div>
          <button type="button" disabled={locked || reading} onClick={() => upload.current?.click()}>{documentName ? '更换文档' : '选择文档'}</button>
        </div>}
        <label className="dsh-create-input"><span>{type === 'prompt' ? '技能需求' : type === 'trajectory' ? '任务过程与结果' : type === 'conversation' ? '对话内容' : type === 'document' ? '提取的文本' : '仓库链接'}</span>
          {type === 'github' ? <input type="url" aria-label="仓库链接" required value={content} onChange={event => setContent(event.target.value)} placeholder="https://github.com/owner/repository" /> : <textarea required rows={7} disabled={reading} value={content} onChange={event => setContent(event.target.value)} placeholder={type === 'prompt' ? '描述技能的用途、主要步骤和预期结果。' : type === 'trajectory' ? '粘贴一次任务的目标、关键步骤和最终结果。' : type === 'document' ? '选择文档后，可在此编辑提取的文本。' : '读取对话后，可在此编辑用于生成草稿的内容。'} />}
        </label>
        {remoteEvaluateAndCreateExtras && type === 'github' && <div className="dsh-create-github-limit">
          <label><span>最多分析的文件数</span><input type="number" min={1} max={200} step={1} value={maxFiles} onChange={event => setMaxFiles(event.target.value)} /></label>
        </div>}
        {type === 'prompt' && <p className="dsh-create-hint">例如，检查 CSV 文件的必填字段，并列出缺失值所在的行。</p>}
      </fieldset>
      <footer className="dsh-create-footer">
        <details className="dsh-create-model"><summary><span>使用模型</span><strong>{modelLabel}</strong><span className="dsh-create-model-change">更改</span></summary><ModelChoice value={target} onChange={onTarget} onLoad={setContexts} /></details>
        <button type="submit" className="primary-button" disabled={locked || reading || !content.trim()}>{locked ? '正在生成…' : '生成技能草稿'}</button>
      </footer>
    </form>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <div ref={result}><TaskList revision={revision} latestTaskId={latestTaskId} onlyAction="create" enabled={active} onRunningChange={setRunning}
      onComplete={task => { if (task.id === latestTaskId) setScrollToDraft(true) }}
      onSettled={task => setPendingTaskId(current => current === task.id ? null : current)}
      onMissing={id => {
        if (id !== latestTaskId) return
        setPendingTaskId(current => current === id ? null : current)
        setLatestTaskId(undefined)
        setError('找不到创建任务，可重新生成。')
      }} /></div>
  </main>
}
