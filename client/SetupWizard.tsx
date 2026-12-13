import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, ChevronRight, Loader2, PackageCheck, RefreshCw, Terminal } from 'lucide-react'
import { api } from './api'
import { translateUI } from './i18n'
import { loadFeatures } from './features'

export type RuntimeStatus = {
  ready: boolean
  canInstall: boolean
  reason?: string
  guidance?: string
}
type Job = { id: string, status: 'running' | 'cancelling' | 'completed' | 'cancelled' | 'failed', logs: string[], error?: string }
const running = (job: Job | null) => job?.status === 'running' || job?.status === 'cancelling'
let startup: Promise<RuntimeStatus | null> | undefined

export function runtimeReport(refresh = false) {
  if (refresh) startup = undefined
  startup ??= loadFeatures().then(flags => flags.runtimeBootstrapWizard ? api('status', {}, AbortSignal.timeout(25_000)) : null)
    .catch(error => { startup = undefined; throw error })
  return refresh ? startup : startup.catch(() => null)
}

export function RuntimeGate({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<RuntimeStatus | null | undefined>(undefined)
  useEffect(() => {
    let active = true
    void runtimeReport().then(value => { if (active) setReport(value) })
    return () => { active = false }
  }, [])
  if (report === undefined) return null
  if (report?.ready === false) return <SetupWizard report={report} onRefresh={async () => setReport(await runtimeReport(true))} />
  return children
}

function resolveInstallStage(job: Job | null): string {
  if (job?.status === 'cancelling') return '正在取消安装…'
  const last = [...(job?.logs || [])].reverse().find(line => line.trim())
  if (!last) return '正在准备运行环境…'
  if (/venv|虚拟环境/i.test(last)) return '正在创建独立运行环境…'
  if (/download|collect|install|wheel|package|安装|下载/i.test(last)) return '正在下载并安装组件…'
  if (/verify|check|sdk|核对|验证/i.test(last)) return '正在验证安装结果…'
  return '正在安装运行组件…'
}

export function SetupWizard({ report, onRefresh }: { report: RuntimeStatus, onRefresh: () => Promise<void> }) {
  const [job, setJob] = useState<Job | null>(null)
  const [mirror, setMirror] = useState<'default' | 'aliyun'>('default')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh
  const active = running(job)

  useEffect(() => {
    const controller = new AbortController()
    void api('bootstrap-status', {}, controller.signal).then(value => {
      if (!controller.signal.aborted && running(value)) setJob(value)
    }).catch(() => {})
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!job || !active) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const value = await api('bootstrap-status', { id: job.id }, controller.signal)
        if (controller.signal.aborted) return
        if (value?.status === 'completed') await refresh.current()
        else if (running(value)) timer = setTimeout(poll, 650)
        if (!controller.signal.aborted) { setError(''); setJob(value) }
      } catch {
        if (!controller.signal.aborted) {
          setError('暂时无法读取安装进度，正在重试。')
          timer = setTimeout(poll, 2000)
        }
      }
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [job?.id, active])
  async function act(cancel = false) {
    if (pending.current) return
    pending.current = true
    setBusy(true); setError('')
    try {
      const value = cancel ? await api('bootstrap-status', { id: job?.id, cancel: true })
        : await api('bootstrap-runtime', { confirmed: true, mirror })
      if (value?.status === 'completed') await onRefresh()
      setJob(value)
    } catch (cause: any) { setError(cause.message) }
    finally { pending.current = false; setBusy(false) }
  }

  async function recheck() {
    if (pending.current) return
    pending.current = true
    setBusy(true); setError('')
    try {
      await onRefresh()
    } catch (cause: any) { setError(cause.message) }
    finally { pending.current = false; setBusy(false) }
  }

  const latestLog = [...(job?.logs || [])].reverse().find(line => line.trim()) || ''
  const stageText = resolveInstallStage(job)
  const failed = job?.status === 'failed'
  return <main className="dsh-page dsh-setup-page">
    <section className="dsh-card dsh-setup-card">
      <header className="dsh-setup-header">
        <div className="dsh-setup-title-row">
          <span className="dsh-setup-badge" aria-hidden="true"><PackageCheck size={19} strokeWidth={1.85} /></span>
          <h1>初始化 SkillNet</h1>
        </div>
        {report.canInstall && !active && <p>SkillNet 会在独立环境中安装所需组件。</p>}
      </header>

      {active ? <div className="dsh-setup-progress" role="status" aria-live="polite">
        <div className="dsh-setup-progress-head">
          <span className="dsh-setup-progress-title">
            <Loader2 size={15} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" />
            <strong>{stageText}</strong>
          </span>
          <button type="button" className="dsh-setup-cancel" disabled={busy || job?.status === 'cancelling'} onClick={() => void act(true)}>
            {job?.status === 'cancelling' ? '正在取消…' : '取消'}
          </button>
        </div>
        <div className="dsh-setup-progress-track" aria-hidden="true"><span /></div>
        <div className="dsh-setup-progress-foot">
          <span className="dsh-setup-progress-log">{latestLog || '正在准备安装组件…'}</span>
          <span className="dsh-setup-progress-mirror">{mirror === 'aliyun' ? '国内镜像' : 'PyPI 官方源'}</span>
        </div>
      </div> : report.canInstall ? <>
        <div className="dsh-setup-field">
          <span className="dsh-setup-field-label">下载源</span>
          <div className="dsh-setup-mirrors" role="group" aria-label="下载源">
            <button type="button" aria-pressed={mirror === 'default'} disabled={busy} onClick={() => setMirror('default')}>
              <span>PyPI 官方源</span>
            </button>
            <button type="button" aria-pressed={mirror === 'aliyun'} disabled={busy} onClick={() => setMirror('aliyun')}>
              <span>国内镜像</span>
            </button>
          </div>
        </div>
        <div className="dsh-setup-actions">
          <button type="button" className="primary-button" disabled={busy} onClick={() => void act()}>
            {job?.status === 'failed' || job?.status === 'cancelled' ? '重新安装' : '开始安装'}
          </button>
        </div>
      </> : <>
        <div className="dsh-setup-missing" role="status">
          <AlertCircle size={16} aria-hidden="true" />
          <div>
            <strong>{report.reason}</strong>
            {report.guidance && <small>{report.guidance}</small>}
          </div>
        </div>
        <div className="dsh-setup-actions">
          <button type="button" className="primary-button" disabled={busy} onClick={() => void recheck()}>
            <RefreshCw size={14} aria-hidden="true" />{busy ? '正在检测…' : '重新检测'}
          </button>
        </div>
      </>}

      {(error || job?.error) && <div className="dsh-setup-error" role="alert">
        <AlertCircle size={15} strokeWidth={1.9} aria-hidden="true" />
        <p>{error || job?.error}</p>
      </div>}

      {!!job?.logs.length && <div className="dsh-setup-disclosures">
        <details className="dsh-setup-disclosure" open={failed || undefined}>
          <summary>
            <ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />
            <Terminal size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>安装日志</span>
            <small>{job.logs.length} 条</small>
          </summary>
          <pre>{job.logs.map(translateUI).join('\n')}</pre>
        </details>
      </div>}
    </section>
  </main>
}
