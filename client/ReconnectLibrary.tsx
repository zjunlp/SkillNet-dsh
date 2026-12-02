import { useEffect, useId, useRef, useState } from 'react'
import { FolderOpen, Link2 } from 'lucide-react'
import { reconnectLibrary } from './upstream/src/localLibrary'
import type { LocalLibrary } from './upstream/src/localLibrary'

export type PickDirectory = () => Promise<string | null>

export function ReconnectLibrary({ library, pickDirectory, onDone }: {
  library: LocalLibrary, pickDirectory?: PickDirectory, onDone?: () => void,
}) {
  const [open, setOpen] = useState(false)
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController | null>(null)
  const id = useId()
  useEffect(() => {
    if (open) dialog.current?.showModal()
    return () => { request.current?.abort() }
  }, [open])
  async function submit() {
    if (!path.trim() || request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true); setError('')
    try {
      const data = await reconnectLibrary(library, path.trim(), controller.signal)
      if (controller.signal.aborted) return
      window.dispatchEvent(new CustomEvent('skillnet-reconnected', { detail: data }))
      window.dispatchEvent(new Event('skillnet-library-changed'))
      setOpen(false)
      onDone?.()
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause))
    } finally { request.current = null; setBusy(false) }
  }
  return <div className="dsh-library-issue">
    <span role="status" title={library.sourcePath}>{library.name} · {library.issue}</span>
    <button type="button" title="重新连接技能库" aria-label="重新连接技能库" onClick={() => {
      setPath(library.sourcePath); setError(''); setOpen(true)
    }}><Link2 size={16} aria-hidden="true" /></button>
    {open && <dialog ref={dialog} aria-labelledby={id} onClose={() => setOpen(false)}
      onKeyDown={event => event.stopPropagation()} onCancel={event => { if (busy) event.preventDefault() }}>
      <form onSubmit={event => { event.preventDefault(); void submit() }}>
        <h3 id={id}>重新连接技能库</h3>
        <p>{library.name}</p>
        <label>技能目录路径<input value={path} autoFocus disabled={busy} onChange={event => setPath(event.target.value)} /></label>
        {pickDirectory && <button type="button" disabled={busy} onClick={async () => {
          try { const value = await pickDirectory(); if (value) setPath(value) }
          catch { setError('无法打开目录选择器，请输入技能目录的绝对路径。') }
        }}><FolderOpen size={15} />选择目录</button>}
        {error && <p role="alert">{error}</p>}
        <footer><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>取消</button>
          <button type="submit" disabled={busy || !path.trim()}>重新连接</button></footer>
      </form>
    </dialog>}
  </div>
}
