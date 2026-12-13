import { useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { api } from '../api'
import { openRouteDraft, openSkillDraft } from '../chatDraft'
import { SkillNetIcon } from '../SkillNetIcon'
import { Catalog } from '../Catalog'
import { starLabel } from '../catalogPresentation'
import { translateUI, useHostLocale } from '../i18n'
import { useFeatures } from '../features'
import { ChatBoundary } from './ChatBoundary'
import chatStyle from '../styles/chat-tools.css'

type ToolName = 'skillnet_route' | 'skillnet_route_continue' | 'skillnet_search'
type ToolProps = { phase?: string, block?: unknown, sessionId?: string }
type ToolRecord = Record<string, unknown>
const record = (value: unknown): ToolRecord | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as ToolRecord : undefined
const string = (value: unknown) => typeof value === 'string' ? value : ''
const rows = (value: unknown): ToolRecord[] => Array.isArray(value) ? value.map(record).filter((item): item is ToolRecord => item !== undefined) : []
const statuses = new Set(['recommended', 'loaded', 'blocked', 'partial', 'needs_library', 'no_match'])

export function readToolView(name: ToolName, props: ToolProps) {
  const block = record(props.block)
  const loading = props.phase === 'preparing' || Boolean(block && !('kind' in block) && !Array.isArray(block.content))
  if (loading) return { loading, text: '', result: undefined }
  const text = string(rows(block?.content).find(item => item.type === 'text')?.text)
  let result
  try {
    if (block?.isError) throw new Error()
    const meta = name === 'skillnet_search' ? undefined : record(record(block?.meta)?.skillnetRoute)
    if (!meta && (!text || text.length > 250_000)) throw new Error()
    const parsed = meta ?? record(JSON.parse(text))
    if (!parsed || !Array.isArray(parsed.skills) || (name !== 'skillnet_search' && !statuses.has(string(parsed.status)))) throw new Error()
    result = parsed
  } catch { /* The native tool result remains inspectable on malformed output. */ }
  return { loading, text, result }
}

function routeLabel(status: string, skills: number, loaded: number, blocked: number) {
  switch (status) {
    case 'loaded': return `已加载 ${loaded || skills} 项技能`
    case 'recommended': return `推荐 ${skills} 项技能`
    case 'blocked': return `${blocked} 项未能加载`
    case 'partial': return `已加载 ${loaded} 项，${blocked} 项未能加载`
    case 'needs_library': return '请选择技能库'
    default: return '未找到匹配的技能'
  }
}

export function ChatToolView({ tool, context, css, ...props }: ToolProps & { tool: ToolName, context: any, css: string }) {
  const language = useHostLocale()
  const { workbenchPolish } = useFeatures()
  const state = readToolView(tool, props)
  const search = tool === 'skillnet_search'
  const [preview, setPreview] = useState<{ value: any, key?: string } | null>(null)
  const [installed, setInstalled] = useState<string[]>([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const status = string(state.result?.status)
  const skills = rows(state.result?.skills)
  const loaded = rows(state.result?.loaded)
  const blocked = rows(state.result?.blocked)
  const library = string(record(state.result?.library)?.name) || rows(state.result?.libraries).map(item => translateUI(string(item.name))).filter(Boolean).join(language === 'en' ? ', ' : '、')
  const badgeText = !state.result ? '无法读取结果'
    : search ? `找到 ${skills.length} 项技能`
      : routeLabel(status, skills.length, loaded.length, blocked.length)
  const tone = !state.result ? 'error'
    : search ? 'info'
      : status === 'loaded' ? 'loaded'
        : ['blocked', 'partial'].includes(status) ? 'warn'
          : 'info'
  const ready = status === 'recommended' || (['blocked', 'partial'].includes(status) && blocked.length > 0
    && blocked.every(item => installed.includes(string(item.skillId))))
  const resume = string(state.result?.resumeId)

  async function openPreview(action: string, args: object, key?: string) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller; setError(''); setPending(true)
    try {
      const value = await api(action, args, controller.signal)
      if (value && !controller.signal.aborted) setPreview({ value, key })
    } catch (cause: any) { if (!controller.signal.aborted) setError(cause.message) }
    finally { if (request.current === controller) { request.current = null; setPending(false) } }
  }
  function continueRoute() {
    if (!props.sessionId || !resume) return
    try {
      openRouteDraft(context, { sessionId: props.sessionId, prompt: translateUI(`请继续使用上次选中的技能执行任务（skillnet_route_continue，resumeId: ${resume}）。`) })
      setError('')
    } catch (cause: any) { setError(cause.message) }
  }
  const icon = <SkillNetIcon size={15} />
  if (state.loading) {
    return <div className="dsh-skillnet-tool is-loading" data-skillnet-tool={tool}>
      <span className="dsh-skillnet-tool-trigger">
        <span className="dsh-skillnet-tool-icon is-spinning" aria-hidden="true">{icon}</span>
        <span className="dsh-skillnet-tool-brand">SkillNet</span>
        <span className="dsh-skillnet-tool-libname">{search ? '正在搜索技能…' : '正在匹配技能…'}</span>
      </span>
    </div>
  }
  const previewNames = !search ? skills.map(item => string(item.name)).filter(Boolean) : []
  return <div className="dsh-skillnet-tool" data-skillnet-tool={tool} data-tone={tone}>
    <details>
      <summary className="dsh-skillnet-tool-summary">
        <span className="dsh-skillnet-tool-row">
          <span className="dsh-skillnet-tool-icon" aria-hidden="true">{icon}</span>
          <span className="dsh-skillnet-tool-brand">SkillNet</span>
          {!search && library && <span className="dsh-skillnet-tool-libname">{library}</span>}
          <span className="dsh-skillnet-tool-badge" data-tone={tone}>
            {tone === 'loaded' && <i className="dsh-skillnet-tool-dot" aria-hidden="true" />}
            {badgeText}
          </span>
          <ChevronRight size={13} strokeWidth={1.8} className="dsh-skillnet-tool-chevron" aria-hidden="true" />
        </span>
        {previewNames.length > 0 && <span className="dsh-skillnet-tool-preview" aria-hidden="true">
          {previewNames.map((name, index) => <code key={`${name}-${index}`}>{name}</code>)}
        </span>}
      </summary>
      {(state.result || error || state.text) && <div className="dsh-skillnet-tool-card" data-tone={tone}>
        {state.result && skills.length > 0 && <ul className="dsh-skillnet-tool-list">{skills.map((item, index) => {
          const id = string(item.skill_id)
          const belongsToSkill = (row: ToolRecord) => row.skillId === id &&
            (!item.libraryId || !record(row.library)?.id || record(row.library)?.id === item.libraryId)
          const issue = blocked.find(belongsToSkill)
          const loadedSkill = loaded.find(belongsToSkill)
          const libraryId = string(item.libraryId || record(item.library)?.id || record(issue?.library)?.id || record(state.result?.library)?.id)
          const name = string(search ? item.skill_name : item.name)
          const sourceLibrary = state.result?.libraryScope === 'combine'
            ? string(record(loadedSkill?.library)?.name || record(issue?.library)?.name || item.libraryName) : ''
          const itemTone = installed.includes(id) || loadedSkill ? 'loaded' : issue ? 'warn' : 'info'
          const statusNote = installed.includes(id) ? '已安装'
            : string(issue?.message) || (loadedSkill && state.result?.status !== 'loaded' ? '已加载' : '')
          const reason = string(item.reason)
          return <li key={JSON.stringify([libraryId, id || name || index])}>
            <div className="dsh-skillnet-tool-item">
              <div className="dsh-skillnet-tool-head">
                {!search && <i className="dsh-skillnet-tool-item-dot" data-tone={itemTone} aria-hidden="true" />}
                <strong translate={language === 'en' ? 'no' : undefined}>{name}</strong>
                {sourceLibrary && <span className="dsh-skillnet-tool-lib">{sourceLibrary}</span>}
              </div>
              {search && <small>{string(item.repo_name)} {typeof item.stars === 'number' ? starLabel(item.stars) + ' ★' : ''}</small>}
              {!search && reason && <small translate="no">{reason}</small>}
              {!search && statusNote && <span className="dsh-skillnet-tool-note" data-tone={itemTone}>{statusNote}</span>}
            </div>
            {search && string(item.skill_url) && <button type="button" className="dsh-skillnet-tool-action" disabled={pending} onClick={() =>
              void openPreview('inspect', { url: item.skill_url, catalog: item })}>查看</button>}
            {!search && issue?.canInstallToPersonal === true && libraryId && id && !installed.includes(id) &&
              <button type="button" className="dsh-skillnet-tool-action" disabled={pending} onClick={() => void openPreview('preview-local', { libraryId, skillId: id }, id)}>安装到个人技能库</button>}
          </li>
        })}</ul>}
        {error && <p className="dsh-skillnet-tool-error" role="alert">{error}</p>}
        {(ready && resume && props.sessionId || state.text) && <div className="dsh-skillnet-tool-foot">
          {ready && resume && props.sessionId && <button type="button" className="dsh-skillnet-tool-continue" onClick={continueRoute} title="将继续任务的请求添加到对话草稿">添加到对话草稿</button>}
          {state.text && <details className="dsh-skillnet-tool-raw">
            <summary><ChevronRight size={12} strokeWidth={1.8} className="dsh-skillnet-tool-raw-chevron" aria-hidden="true" />查看原始数据</summary>
            <pre>{state.text}</pre>
          </details>}
        </div>}
      </div>}
    </details>
    {preview && <div className="skillnet-shell" data-workbench-polish={workbenchPolish || undefined}><style>{css}</style><Catalog preview={preview.value} target={{ sessionId: props.sessionId }}
      onUseSkill={draft => openSkillDraft(context, draft)} clearPreview={() => setPreview(null)} previewOnly personalOnly={Boolean(preview.key)}
      onInstalled={() => {
        if (preview.key) setInstalled(previous => [...previous, preview.key!])
        setPreview(null)
      }} /></div>}
  </div>
}

export function registerChatToolViews(context: any, css: string) {
  context.effect(() => {
    const style = document.createElement('style')
    style.textContent = chatStyle
    document.head.append(style)
    return () => style.remove()
  })
  const tools: ToolName[] = ['skillnet_route', 'skillnet_route_continue', 'skillnet_search']
  context.slots.inject('tool.call.toolview', function* () {
    for (const tool of tools) yield context.slots.register({ name: 'tool.call.toolview', key: tool,
      inject: (sessionId?: string) => ({ sessionId }) }, (props: ToolProps) =>
      <ChatBoundary fallback={<span>SkillNet 无法读取结果</span>}><ChatToolView {...props} tool={tool} context={context} css={css} /></ChatBoundary>)
  })
}
