import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { openSkillDraft } from '../chatDraft'
import { SkillNetIcon } from '../SkillNetIcon'
import { ReconnectLibrary } from '../ReconnectLibrary'
import type { LocalLibrary } from '../upstream/src/localLibrary'
import { useHostLocale } from '../i18n'
import { ChatBoundary } from './ChatBoundary'
import quickStyles from '../styles/chat-quick.css'

type QuickSkill = { id: string, name: string, description: string, libraryId: string, libraryName: string, reason?: string }
export function filterQuickSkills(skills: QuickSkill[], query: string) {
  const q = query.trim().toLocaleLowerCase()
  return skills.filter(skill => !q || `${skill.name} ${skill.description}`.toLocaleLowerCase().includes(q))
}

function QuickSkills({ context, sessionId }: { context: any, sessionId?: string }) {
  useHostLocale()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedLibrary, setSelectedLibrary] = useState<string>('')
  const [skills, setSkills] = useState<QuickSkill[]>([])
  const [unavailable, setUnavailable] = useState<LocalLibrary[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  function close(restoreFocus = false) {
    request.current?.abort()
    request.current = null
    setOpen(false); setBusy(false); setError('')
    if (restoreFocus) button.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const outside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || root.current?.querySelector('dialog[open]')) return
      event.preventDefault(); event.stopPropagation(); close(true)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
      request.current?.abort()
    }
  }, [open])
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request.current || !sessionId) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true); setError('')
    try { await work(controller.signal) }
    catch (cause: any) { if (!controller.signal.aborted) setError(cause.message) }
    finally { if (request.current === controller) { request.current = null; setBusy(false) } }
  }
  function loadSkills(keepSelection: boolean) {
    void run(async signal => {
      const result = await api('quick-skills', { sessionId, includeUnavailable: true }, signal)
      const loaded: QuickSkill[] = Array.isArray(result) ? result : result.skills
      setUnavailable(result.unavailable || [])
      setSkills(loaded)
      setSelectedLibrary(current => keepSelection && (!current || loaded.some(item => item.libraryId === current)) ? current : loaded[0]?.libraryId || '')
    })
  }
  function show() {
    setOpen(true); setQuery('')
    loadSkills(false)
  }
  async function pickOne(item: QuickSkill) {
    await run(async signal => {
      const result = await api('skill-draft', { libraryId: item.libraryId, skillId: item.id, sessionId, preview: false }, signal)
      if (!result?.ready) throw new Error(result?.message || '此技能暂时不能添加到当前对话。')
      signal.throwIfAborted()
      const ref = result.crossLibrary ? result.reference : result.reference.trim() + ' '
      openSkillDraft(context, { ...result, reference: ref, usage: result.usage || [] })
      close()
    })
  }
  if (!sessionId) return null
  const libraries: { id: string, name: string, count: number }[] = []
  const libraryMap = new Map<string, { id: string, name: string, count: number }>()
  for (const item of skills) {
    const existing = libraryMap.get(item.libraryId)
    if (existing) existing.count++
    else {
      const entry = { id: item.libraryId, name: item.libraryName, count: 1 }
      libraryMap.set(item.libraryId, entry)
      libraries.push(entry)
    }
  }
  const activeLibrary = selectedLibrary && libraryMap.has(selectedLibrary) ? selectedLibrary : ''
  const searching = query.trim().length > 0
  const pool = searching || !activeLibrary ? skills : skills.filter(item => item.libraryId === activeLibrary)
  const visible = filterQuickSkills(pool, query)
  return <div className="dsh-skillnet-quick" ref={root}>
    <button type="button" ref={button} title="选择 SkillNet 技能" aria-label="选择 SkillNet 技能" aria-expanded={open}
      onClick={() => open ? close() : show()}><SkillNetIcon size={16} /></button>
    {open && <section className="dsh-skillnet-popover" aria-label="选择 SkillNet 技能">
      <input autoFocus aria-label="筛选本地技能" placeholder="按名称或描述搜索技能" value={query} onChange={event => setQuery(event.target.value)} />
      {libraries.length > 1 && !searching && <div className="dsh-skillnet-quick-libs" role="group" aria-label="切换技能库">
        {libraries.map(lib => <button type="button" key={lib.id} aria-pressed={activeLibrary === lib.id}
          onClick={() => setSelectedLibrary(lib.id)}>{lib.name}<span>{lib.count}</span></button>)}
        <button type="button" aria-pressed={!activeLibrary} onClick={() => setSelectedLibrary('')}>全部<span>{skills.length}</span></button>
      </div>}
      <div className="dsh-skillnet-quick-items">{visible.map(skill => <button type="button" className="dsh-skillnet-quick-row" disabled={busy}
        key={skill.libraryId + '/' + skill.id} onClick={() => void pickOne(skill)}>
        <span className="dsh-skillnet-quick-main"><strong translate="no">{skill.name}</strong><small translate={!searching && activeLibrary && skill.description ? 'no' : undefined}>{searching || !activeLibrary ? skill.libraryName : skill.description || skill.libraryName}</small></span>
      </button>)}</div>
      {unavailable.map(item => <ReconnectLibrary key={item.id} library={item} onDone={() => loadSkills(true)}
        pickDirectory={context.uiWorkspace.pickDirectory && (() => context.uiWorkspace.pickDirectory())} />)}
      {!busy && !error && !visible.length && <p className="dsh-skillnet-quick-empty">没有匹配的本地技能。</p>}
      {busy && <small className="dsh-skillnet-quick-status" role="status">正在读取…</small>}
      {error && <p className="dsh-skillnet-quick-error" role="alert">{error}</p>}
    </section>}
  </div>
}

export function registerChatQuickEntries(context: any) {
  context.effect(() => {
    const style = document.createElement('style')
    style.textContent = quickStyles
    document.head.append(style)
    return () => style.remove()
  })
  context.slots.inject('conversation.input.left', () => context.slots.register({
    name: 'conversation.input.left', id: 'skillnet-quick', order: 800,
    inject: (sessionId?: string) => ({ sessionId }),
  }, ({ sessionId }: { sessionId?: string }) => <ChatBoundary><QuickSkills context={context} sessionId={sessionId} /></ChatBoundary>))
}
