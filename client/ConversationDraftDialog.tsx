import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { DialogHeader } from './DialogHeader'
import { api } from './api'
import { useHostLocale } from './i18n'
import type { RouteDraft, SkillDraft, SkillDraftTarget } from './chatDraft'

export type UseSelection = { kind: 'skill', sourcePath: string, skillId: string, libraryName: string, name: string } |
  { kind: 'route', id: string, names: string[], pickSkill: (id: string) => void } |
  { kind: 'compose', libraryId: string, ids: string[], names: string[] } |
  { kind: 'prompt', name: string, source: string }
type DraftBlock = { actualPath?: string, skillId?: string, preview?: any }
type SkillAvailability = { status: 'available' | 'unavailable', actualPath?: string, message?: string, modelInvocable: boolean, userInvocable: boolean,
  loadMode?: 'native' | 'direct', libraryName?: string }

export function ConversationDraftDialog({ selection, onClose, onUseSkill, onRouteDraft }: { selection: UseSelection, onClose: () => void,
  onUseSkill: (selection: SkillDraft) => void, onRouteDraft: (selection: RouteDraft) => void }) {
  useHostLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const [sessions, setSessions] = useState<any[]>([])
  const [sessionId, setSessionId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [blocked, setBlocked] = useState<DraftBlock | null>(null)
  const [availability, setAvailability] = useState<SkillAvailability | null>(null)
  const [checkingStatus, setCheckingStatus] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [changes, setChanges] = useState('')
  const isRoute = selection.kind === 'route'
  const refresh = async (signal?: AbortSignal) => {
    setLoading(true); setError('')
    try {
      const contexts = await api('model-context', {}, signal)
      if (signal?.aborted) return
      setSessions(contexts.sessions)
      setSessionId(value => contexts.sessions.some((item: any) => item.sessionId === value) ? value : (contexts.sessions[0]?.sessionId || ''))
    } catch (e: any) { if (!signal?.aborted) setError(e.message) }
    finally { if (!signal?.aborted) setLoading(false) }
  }
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => { controller.abort(); if (element?.open) element.close() }
  }, [])
  useEffect(() => {
    if (selection.kind !== 'skill' || !sessionId) return
    const controller = new AbortController()
    setCheckingStatus(true); setAvailability(null); setAvailabilityError('')
    void api('skill-status', { sourcePath: selection.sourcePath, skillId: selection.skillId, sessionId }, controller.signal)
      .then(value => { if (!controller.signal.aborted) setAvailability(value) })
      .catch(cause => { if (!controller.signal.aborted) setAvailabilityError(cause.message) })
      .finally(() => { if (!controller.signal.aborted) setCheckingStatus(false) })
    return () => controller.abort()
  }, [selection, sessionId])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current || !sessionId) return
    pending.current = true; setBusy(true); setError(''); setBlocked(null)
    try {
      if (selection.kind === 'prompt') {
        const prompt = ['请继续修改以下技能草稿。', changes.trim(), '', selection.source].join('\n')
        onRouteDraft({ sessionId, prompt })
        onClose()
        return
      }
      const value = selection.kind === 'route'
        ? await api('route-draft', { id: selection.id, sessionId, preview: false })
        : selection.kind === 'compose' ? await api('compose-draft', { libraryId: selection.libraryId, skillIds: selection.ids, sessionId })
          : await api('skill-draft', { sourcePath: selection.sourcePath, skillId: selection.skillId, sessionId })
      if (!value?.ready) { setBlocked(value); setError(value?.message || '暂时无法添加到目标对话。'); return }
      if (selection.kind !== 'skill') onRouteDraft(value)
      else onUseSkill(value)
      onClose()
    } catch (e: any) { setError(e.message) }
    finally { pending.current = false; setBusy(false) }
  }
  return <dialog className="dsh-use-dialog" ref={dialog} aria-labelledby="dsh-use-heading" onClose={onClose} onCancel={event => { if (pending.current) event.preventDefault() }}>
    <form onSubmit={event => void submit(event)}>
      <DialogHeader id="dsh-use-heading" title={selection.kind === 'prompt' ? '在对话中继续修改' : isRoute ? '添加任务到对话草稿' : '添加技能到对话'} disabled={busy} onClose={() => dialog.current?.close()} />
      <h3 className="dsh-use-skills">{'names' in selection ? selection.names.join(selection.kind === 'compose' ? ' → ' : '、') : selection.name}</h3>
      <div className="dsh-destination">
        <div className="dsh-destination-header">
          <span>目标对话</span>
          <button type="button" className="dsh-destination-refresh" disabled={loading || busy} onClick={() => void refresh()}>刷新</button>
        </div>
        {loading ? <p className="dsh-destination-empty" role="status">正在读取已打开的对话…</p>
          : sessions.length ? <div className="dsh-session-list" role="radiogroup" aria-label="目标对话">
            {sessions.map(item => {
              const active = item.sessionId === sessionId
              return <button type="button" role="radio" aria-checked={active} key={item.sessionId} className="dsh-session-option"
                disabled={busy} onClick={() => { setSessionId(item.sessionId); setBlocked(null); setError('') }}>
                <span className="dsh-session-title">{item.title}</span>
                {active && <Check size={15} strokeWidth={2} aria-hidden="true" />}
              </button>
            })}
          </div>
          : <p className="dsh-destination-empty" role="status">请先在 DSH 左侧点击或新建一个对话，然后点右上角「刷新」。</p>}
      </div>
      {selection.kind === 'prompt' ? <label className="dsh-draft-editor">修改说明<textarea value={changes} rows={3} onChange={event => setChanges(event.target.value)} /></label>
        : !(availability?.status === 'available' && availability.loadMode === 'direct' && availability.userInvocable && selection.kind === 'skill') &&
          <p>{isRoute ? '把原任务和推荐技能追加到已有输入，编辑后由你发送。' : '保留对话中已有的输入，添加技能后可继续编辑再发送。'}</p>}
      {!error && !isRoute && sessionId && <>
        {checkingStatus && <p role="status">正在检查对话可用性…</p>}
        {availabilityError && <p role="alert">{availabilityError}</p>}
        {availability?.status === 'available' && (availability.loadMode === 'direct' && availability.userInvocable && selection.kind === 'skill'
          ? <p role="status">{`保留对话已有输入，将直接从「${availability.libraryName || selection.libraryName}」追加此技能，无需复制到个人库。`}</p>
          : <p role="status">添加到草稿{availability.userInvocable ? '可用' : '受限'} · 助手直接调用{availability.modelInvocable ? '可用' : '受限'}</p>)}
        {availability?.status === 'unavailable' && <>
          <p role="status">{availability.message || '此技能在目标对话中不可用。'}</p>
          {availability.actualPath && <p className="dsh-path">当前生效路径 <code>{availability.actualPath}</code></p>}
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      {blocked?.actualPath && <p className="dsh-path">当前生效路径 <code>{blocked.actualPath}</code></p>}
      {selection.kind === 'route' && blocked?.skillId && <button type="button" onClick={() => { selection.pickSkill(blocked.skillId!); onClose() }}>查看受阻技能</button>}
      {selection.kind === 'skill' && blocked?.preview && <button type="button" onClick={() => {
        const conversation: SkillDraftTarget = { sourcePath: selection.sourcePath, skillId: selection.skillId, libraryName: selection.libraryName, sessionId, sessionTitle: sessions.find(item => item.sessionId === sessionId)?.title || '目标对话' }
        window.dispatchEvent(new CustomEvent('skillnet-preview', { detail: { ...blocked.preview, conversation } }))
        dialog.current?.close()
      }}>预览并安装到个人技能库</button>}
      <footer className="dsh-row"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>取消</button><button type="submit" className="primary-button" disabled={!sessionId || loading || busy}>{busy ? '正在添加…' : isRoute || selection.kind === 'prompt' ? '添加到对话草稿' : '添加到对话'}</button></footer>
    </form>
  </dialog>
}
