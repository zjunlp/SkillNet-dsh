import { useEffect, useId, useRef, useState } from 'react'
import { ArchiveRestore, Trash2 } from 'lucide-react'
import { api } from './api'
import { DialogHeader } from './DialogHeader'

export type Installation = {
  id: string
  name: string
  path: string
  scope: 'user' | 'project' | 'managed'
  projectRoot?: string | null
  url?: string | null
  state: 'installed' | 'removed'
  exists: boolean
}

type Connection = { id: string, name: string, sourcePath: string }
type Inventory = { records: Installation[], libraries: Connection[], warnings: string[] }
type Dialog = { kind: 'remove', record: Installation } | { kind: 'removed' }

const changed = 'skillnet-library-changed'

export function notifyInstallationsChanged(connection?: Connection) {
  window.dispatchEvent(new CustomEvent(changed, { detail: connection }))
}

export function GraphUpdateLink({ connection, libraryName, onOpen }: { connection?: Connection, libraryName: string, onOpen?: () => void }) {
  return <div className="dsh-row">
    <span>可在「{libraryName}」建图或更新图谱。</span>
    {connection && <button type="button" onClick={() => {
      onOpen?.()
      window.dispatchEvent(new CustomEvent('skillnet-open-library', { detail: connection }))
    }}>打开技能库</button>}
  </div>
}

function comparablePath(value: string) {
  if (/^[a-z]:[\\/]|^[\\/]{2}/i.test(value)) return value.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase()
  return value.startsWith('/') ? value.replace(/\/+$/, '') : ''
}

// Local-library source rows identify the selected SKILL.md, while installation
// records identify the package directory. Match those paths, never skill names.
export function installationAt(records: Installation[], filePath?: string) {
  const path = filePath && comparablePath(filePath)
  if (!path) return undefined
  const marker = /^[a-z]:\/|^\/\//i.test(path) ? '/skill.md' : '/SKILL.md'
  const packagePath = path.endsWith(marker) ? path.slice(0, -marker.length) : path
  if (!packagePath) return undefined
  const matches = records.filter(record => record.state === 'installed' && record.exists && comparablePath(record.path) === packagePath)
  return matches.length === 1 ? matches[0] : undefined
}

export function installationsFrom(records: Installation[], url: string) {
  if (!url) return []
  return records.filter(record => record.url === url && installationAt(records, record.path) === record)
}

function installationConnection(record: Installation, libraries: Connection[]) {
  const path = comparablePath(record.path)
  const directory = path.slice(0, path.lastIndexOf('/'))
  if (!directory) return undefined
  return libraries.find(library => comparablePath(library.sourcePath) === directory)
}

export function installationLocation(record: Installation, libraries: Connection[]) {
  const connection = installationConnection(record, libraries)
  if (connection) return connection.name
  if (record.scope === 'user') return '我的技能库'
  if (record.scope === 'project') return record.projectRoot?.split(/[\\/]/).filter(Boolean).at(-1) || '项目技能库'
  return record.path.split(/[\\/]/).filter(Boolean).at(-3) || '独立技能库'
}

export function useInstallationInventory(enabled = true) {
  const [inventory, setInventory] = useState<Inventory | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!enabled) return
    let reader: AbortController | undefined
    const refresh = () => {
      reader?.abort()
      const current = new AbortController()
      reader = current
      setLoading(true)
      setError('')
      void Promise.all([api('library', {}, current.signal), api('libraries', {}, current.signal)]).then(([result, libraries]) => {
        if (current.signal.aborted) return
        setInventory({ records: result.installed, libraries, warnings: result.warnings || [] })
      }).catch(cause => {
        if (current.signal.aborted) return
        setInventory(null)
        setError(cause.message)
      }).finally(() => { if (!current.signal.aborted) setLoading(false) })
    }
    refresh()
    window.addEventListener(changed, refresh)
    return () => { window.removeEventListener(changed, refresh); reader?.abort() }
  }, [enabled])
  return { inventory, loading, error }
}

export function useInstallationManagement(enabled: boolean, onRemoved: (name: string) => void) {
  const state = useInstallationInventory(enabled)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const mutating = useRef(false)
  function open(value: Dialog | null) {
    if (mutating.current) return
    setDialog(value)
    setError('')
    setMessage('')
  }
  async function mutate(action: 'remove' | 'restore', record: Installation) {
    if (mutating.current) return
    mutating.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await api(action, { id: record.id })
      if (action === 'remove') {
        setDialog(null)
        onRemoved(record.name)
      } else {
        setMessage(`已恢复 ${record.name}。`)
      }
      notifyInstallationsChanged(installationConnection(record, state.inventory?.libraries || []))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      mutating.current = false
      setBusy(false)
    }
  }
  return { inventory: state.inventory, loading: state.loading, readError: state.error, dialog, busy, message, error, open, mutate }
}

type Management = ReturnType<typeof useInstallationManagement>

export function RemoveInstalledSkill({ management, filePath }: { management: Management, filePath?: string }) {
  const record = installationAt(management.inventory?.records || [], filePath)
  return record && <button type="button" className="dsh-workbench-action" aria-haspopup="dialog"
    data-danger="true" disabled={management.loading || management.busy} onClick={() => management.open({ kind: 'remove', record })}><Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />卸载</button>
}

export function RemovedInstallations({ management, onOpen }: { management: Management, onOpen: () => void }) {
  return <button type="button" aria-haspopup="dialog"
    onClick={() => { onOpen(); management.open({ kind: 'removed' }) }}><ArchiveRestore size={15} strokeWidth={1.8} aria-hidden="true" />已移除技能</button>
}

export function InstallationManagementDialog({ management }: { management: Management }) {
  const { dialog, busy, inventory, loading, message, error, readError, open, mutate } = management
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const visible = dialog !== null
  useEffect(() => {
    if (!visible) return
    const element = ref.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [visible])
  if (!dialog) return null

  const removed = inventory?.records.filter(record => record.state === 'removed') || []
  const close = () => ref.current?.close()
  return <dialog ref={ref} className="dsh-use-dialog" aria-labelledby={heading}
    onClose={() => open(null)} onCancel={event => { if (busy) event.preventDefault() }}>
    {dialog.kind === 'remove' ? <form onSubmit={event => { event.preventDefault(); void mutate('remove', dialog.record) }}>
      <DialogHeader id={heading} title={`卸载 ${dialog.record.name}`} disabled={busy} onClose={close} />
      <p className="dsh-path dsh-path-chip" title={dialog.record.path}>{dialog.record.path}</p>
      <p>卸载后可在「已移除技能」中恢复。</p>
      {error && <p role="alert">{error}</p>}
      <footer className="dsh-row">
        <button type="button" autoFocus disabled={busy} onClick={close}>取消</button>
        <button type="submit" className="dsh-danger-button" disabled={busy}>{busy ? '正在卸载…' : '确认卸载'}</button>
      </footer>
    </form> : <form onSubmit={event => event.preventDefault()}>
      <DialogHeader id={heading} title="已移除技能" disabled={busy} onClose={close} />
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {readError && <p role="alert">{readError}</p>}
      {loading ? <p role="status">正在读取安装记录…</p> : removed.length === 0 && !readError ? <p className="dsh-removed-empty"><ArchiveRestore size={18} aria-hidden="true" />暂无已移除技能。</p> :
        removed.map(record => <div key={record.id} className="dsh-removed-record">
          <div className="dsh-row"><strong>{record.name}</strong><span className="dsh-location-badge">{installationLocation(record, inventory?.libraries || [])}</span>
            <button type="button" disabled={busy} onClick={() => void mutate('restore', record)}>恢复</button>
          </div>
          <p className="dsh-path dsh-path-chip" title={record.path}>{record.path}</p>
        </div>)}
    </form>}
  </dialog>
}
