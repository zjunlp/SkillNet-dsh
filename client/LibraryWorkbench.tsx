import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, ArrowUpRight, BarChart3, Check, History, ListChecks, Loader2, Share2, SlidersHorizontal, X } from 'lucide-react'
import { DialogHeader } from './DialogHeader'
import App from './upstream/src/App'
import type { WorkbenchContext } from './upstream/src/App'
import { api, ApiError } from './api'
import { BuildProgressBar, BuildProgressDialog, buildProgressPercent } from './BuildProgress'
import { RoutingSwitch } from './RoutingSwitch'
import { EmbeddingSetupDialog } from './EmbeddingSetupDialog'
import type { EmbeddingSetupMode } from './EmbeddingSetupDialog'
import { embeddingSummary, settingsUpdated } from './embeddingSettings'
import type { EmbeddingSummary } from './embeddingSettings'
import { Select } from './Select'
import { useFeatures } from './features'
import { ConversationDraftDialog } from './ConversationDraftDialog'
import type { UseSelection } from './ConversationDraftDialog'
import { UsageDialog } from './UsageDialog'
import { customAnalysisModel, ModelChoice } from './ModelChoice'
import { TaskList } from './TaskList'
import type { ModelTarget } from './ModelChoice'
import type { RouteDraft, SkillDraft } from './chatDraft'
import { useInstallationManagement, RemoveInstalledSkill, RemovedInstallations, InstallationManagementDialog } from './installationManagement'

type WorkbenchAction = 'analyze' | 'evaluate' | 'route' | 'evaluate-batch'
const jobKey = (context: WorkbenchContext, action: WorkbenchAction) => JSON.stringify([context.library?.sourcePath, action, action === 'evaluate' ? context.selectedSkill?.id : ''])

function ModelOperationDialog({ context, target, disabled, onClose, onConfirm }: { context: WorkbenchContext, target: ModelTarget, disabled: boolean, onClose: () => void, onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const [model, setModel] = useState(target.modelSource === 'sdk' ? customAnalysisModel : target.sessionId ? '所选 DSH 对话的模型' : 'DSH 默认模型')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    const controller = new AbortController()
    if (target.modelSource !== 'sdk') void api('model-context', {}, controller.signal).then(contexts => {
      if (controller.signal.aborted) return
      const session = target.sessionId ? contexts.sessions.find((item: any) => item.sessionId === target.sessionId) : null
      const selection = target.sessionId ? session?.selection : contexts.default
      const source = target.sessionId ? session?.title || '所选 DSH 对话' : 'DSH 默认模型'
      setModel(selection?.model ? `${source} / ${selection.model}` : source)
    }).catch(() => {})
    return () => { controller.abort(); if (element?.open) element.close() }
  }, [target.modelSource, target.sessionId])
  return <dialog className="dsh-use-dialog dsh-graph-dialog dsh-evaluate-dialog" ref={dialog} aria-labelledby="dsh-graph-heading" aria-describedby="dsh-graph-description" onClose={onClose}>
    <div className="dsh-graph-confirm">
      <DialogHeader id="dsh-graph-heading" title="评估技能" onClose={() => dialog.current?.close()} />
      <p id="dsh-graph-description"><strong translate="no">{context.selectedSkill?.name}</strong></p>
      <dl className="dsh-graph-summary">
        <div><dt>使用模型</dt><dd>{model}</dd></div>
      </dl>
      <p className="dsh-graph-note">所选模型将评估技能的安全性、完整性、可执行性、成本意识和可维护性。</p>
      <footer className="dsh-row">
        <button type="button" autoFocus onClick={() => dialog.current?.close()}>取消</button>
        <button type="button" className="primary-button" disabled={disabled} onClick={() => { if (pending.current) return; pending.current = true; onConfirm() }}>开始评估</button>
      </footer>
    </div>
  </dialog>
}

export function graphChangeSummary(localData: WorkbenchContext['localData'] | undefined) {
  if (!localData?.analysis) return { pending: 0, detail: '' }
  const added = Math.max(0, Number(localData.addedSkills) || 0)
  const changed = Math.max(0, Number(localData.changedSkills) || 0)
  const removed = Math.max(0, Number(localData.removedSkills) || 0)
  const parts: string[] = []
  if (added > 0) parts.push(`新增 ${added} 项`)
  if (changed > 0) parts.push(`修改 ${changed} 项`)
  if (removed > 0) parts.push(`移除 ${removed} 项`)
  return { pending: added + changed + removed, detail: parts.join('、') }
}

export function GraphAction({ context, busy, running, percent, onStart, onInspect }: {
  context: WorkbenchContext, busy: boolean, running: boolean, percent?: number, onStart: () => void, onInspect?: () => void
}) {
  const { pending, detail } = graphChangeSummary(context.localData)
  const stale = !busy && !running && pending > 0
  const staleTip = stale ? `技能库已变更（${detail}），点击更新图谱` : undefined
  const label = busy ? '正在检查…' : running ? (typeof percent === 'number' ? `建图中 ${percent}%` : '建图中') : context.localData?.analysis ? '更新图谱' : '建图'
  return <button type="button" className="dsh-workbench-action dsh-graph-action"
    data-running={running ? 'true' : undefined}
    data-stale={stale ? 'true' : undefined}
    title={running ? '查看实时建图进度' : staleTip || '检查技能库并启动后台建图'}
    aria-label={staleTip}
    disabled={busy || (!running && !context.localData?.source.skills.length)}
    onClick={running && onInspect ? onInspect : onStart}>
    {running ? <Loader2 size={15} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" /> : <Share2 size={18} strokeWidth={1.8} aria-hidden="true" />}
    {label}
    {stale && <span className="dsh-graph-action-badge" aria-hidden="true">{pending}</span>}
  </button>
}

function LibraryTaskDialog({ heading, libraryName, onClose, children, open = true }: { heading: string, libraryName: string, onClose: () => void, children: ReactNode, open?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    if (!open) return
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [open])
  return <dialog className="dsh-use-dialog dsh-matching-dialog" ref={dialog} aria-labelledby={headingId}
    onClose={event => { if (open && !event.currentTarget.open) onClose() }}>
    <DialogHeader id={headingId} title={heading} subtitle={`技能库「${libraryName}」`} closeLabel={`关闭${heading}`} onClose={() => dialog.current?.close()} />
    {children}
  </dialog>
}

type LibraryWorkbenchProps = {
  pickDirectory?: () => Promise<string | null>
  logo: string
  headerActions: ReactNode
  active: boolean
  target: ModelTarget
  onTarget: (value: ModelTarget) => void
  onUseSkill: (selection: SkillDraft) => void
  onRouteDraft: (selection: RouteDraft) => void
  onDiscover: () => void
  onCreate: () => void
}

export function LibraryWorkbench({
  pickDirectory, logo, headerActions, active, target, onTarget, onUseSkill, onRouteDraft, onDiscover, onCreate,
}: LibraryWorkbenchProps) {
  const { libraryUsageSummary, draftEditAndDerive } = useFeatures()
  const [usage, setUsage] = useState<WorkbenchContext | null>(null)
  const [embedding, setEmbedding] = useState<EmbeddingSummary>()
  const [embeddingSetup, setEmbeddingSetup] = useState<{ mode: EmbeddingSetupMode, context?: WorkbenchContext } | null>(null)
  const [autoRouting, setAutoRouting] = useState(true)
  const [routingSaving, setRoutingSaving] = useState(false)
  const [latest, setLatest] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [running, setRunning] = useState<Record<string, boolean>>({})
  const [activeBuilds, setActiveBuilds] = useState<Record<string, any | null>>({})
  const [buildDialogKey, setBuildDialogKey] = useState<string | null>(null)
  const [stoppingBuildIds, setStoppingBuildIds] = useState<string[]>([])
  const starting = useRef(new Set<string>())
  const viewedLibrary = useRef<WorkbenchContext['library']>(undefined)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notices, setNotices] = useState<Record<string, string>>({})
  const [openGraph, setOpenGraph] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ key?: string, text: string, failed: boolean } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const startedGraphs = useRef(new Set<string>())
  const [modelsOpen, setModelsOpen] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchMode, setBatchMode] = useState<'missing' | 'all'>('missing')
  const [useSelection, setUseSelection] = useState<UseSelection | null>(null)
  useEffect(() => {
    if (!draftEditAndDerive) return
    const editInChat = (event: Event) => setUseSelection({ kind: 'prompt', ...(event as CustomEvent).detail })
    window.addEventListener('skillnet-edit-in-chat', editInChat)
    return () => window.removeEventListener('skillnet-edit-in-chat', editInChat)
  }, [draftEditAndDerive])
  const [confirmation, setConfirmation] = useState<{ context: WorkbenchContext, action: 'evaluate' } | null>(null)
  const installations = useInstallationManagement(active, name => announce(`已卸载 ${name}。可在「管理」的「已移除技能」中恢复。`))
  useEffect(() => () => clearTimeout(noticeTimer.current), [])
  useEffect(() => {
    if (!active) return
    let controller: AbortController | undefined
    function refresh() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      void api('settings', {}, request.signal).then(value => {
        if (!request.signal.aborted) setEmbedding(embeddingSummary(value))
      }).catch(() => {})
    }
    refresh()
    window.addEventListener(settingsUpdated, refresh)
    return () => { controller?.abort(); window.removeEventListener(settingsUpdated, refresh) }
  }, [active])
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    void api('routing-config', {}, controller.signal).then(value => {
      if (!controller.signal.aborted && typeof value?.enabled === 'boolean') setAutoRouting(value.enabled)
    }).catch(() => {})
    return () => controller.abort()
  }, [active])
  async function toggleAutoRouting() {
    if (routingSaving) return
    const prev = autoRouting
    const next = !prev
    setAutoRouting(next)
    setRoutingSaving(true)
    try {
      const value = await api('routing-config', { enabled: next })
      const applied = typeof value?.enabled === 'boolean' ? value.enabled : next
      setAutoRouting(applied)
      announce(applied ? '技能路由已开启。' : '技能路由已关闭。')
    } catch {
      setAutoRouting(prev)
      announce('路由设置保存失败，请重试。', undefined, true)
    } finally {
      setRoutingSaving(false)
    }
  }
  async function cancelBuild(task: any, key: string) {
    if (!task?.id || stoppingBuildIds.includes(task.id)) return
    setStoppingBuildIds(value => [...value, task.id])
    try {
      await api('cancel', { id: task.id })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '无法取消建图，请重试。'
      setErrors(value => ({ ...value, [key]: message }))
      announce('无法取消建图，请重试。', key, true)
      setStoppingBuildIds(value => value.filter(id => id !== task.id))
    }
  }
  function clearNotice() {
    clearTimeout(noticeTimer.current)
    setNotice(null)
  }
  function closeModelPanel(panel: HTMLDetailsElement) {
    panel.open = false
    panel.querySelector('summary')?.focus()
  }
  function announce(text: string, key?: string, failed = false) {
    clearTimeout(noticeTimer.current)
    setNotice({ key, text, failed })
    noticeTimer.current = setTimeout(() => setNotice(null), 3500)
  }
  function configureFor(context: WorkbenchContext) {
    if (viewedLibrary.current?.id !== context.library?.id || viewedLibrary.current?.sourcePath !== context.library?.sourcePath) return
    setEmbeddingSetup({ mode: context.localData?.analysis ? 'update' : 'build', context })
  }
  async function start(context: WorkbenchContext, action: WorkbenchAction, { retryTaskId, query, confirmedEmbedding = false }: { retryTaskId?: string, query?: string, confirmedEmbedding?: boolean } = {}) {
    if (!context.library || (action === 'route' && !query)) return
    const key = jobKey(context, action)
    if (starting.current.has(key) || running[key]) return
    if (action === 'analyze' && !retryTaskId && !confirmedEmbedding && embedding?.configured === false) {
      configureFor(context)
      return
    }
    starting.current.add(key); setBusy(value => ({ ...value, [key]: true })); setErrors(value => ({ ...value, [key]: '' })); setNotices(value => ({ ...value, [key]: '' }))
    try {
      const libraryId = context.library.id.replace(/^local:/, '')
      const input = action === 'route' ? { libraryId, query, retrievalMode: 'auto' }
        : action === 'evaluate-batch' ? { libraryId, ...(retryTaskId ? { retryTaskId } : {
          batchMode, sessionId: target.sessionId, modelSource: target.modelSource === 'sdk' ? 'sdk' : 'host',
        }) }
        : { sourcePath: context.library.sourcePath, ...(action === 'analyze' ? { retryTaskId } : { skillId: context.selectedSkill?.id }) }
      const task = await api('start', { ...(action === 'evaluate-batch' ? {} : target), action, ...input })
      if (task.upToDate) {
        if (action === 'analyze') announce(task.message || '图谱已是最新。', key)
        else setNotices(value => ({ ...value, [key]: task.message }))
        return
      }
      if (action === 'analyze') startedGraphs.current.add(task.id)
      setLatest(value => ({ ...value, [key]: task.id }))
      setRunning(value => ({ ...value, [key]: true }))
    } catch (cause) {
      if (action === 'analyze' && !retryTaskId && cause instanceof ApiError && cause.code === 'EMBEDDING_REQUIRED') {
        const fresh = await api('settings').then(embeddingSummary).catch(() => undefined)
        setEmbedding(fresh || (embedding && { ...embedding, hasKey: false, configured: false }))
        configureFor(context)
        return
      }
      const message = cause instanceof Error ? cause.message : '无法启动作业。'
      setErrors(value => ({ ...value, [key]: message }))
      if (action === 'analyze') announce('无法启动建图。详情见建图记录。', key, true)
    }
    finally { starting.current.delete(key); setBusy(value => ({ ...value, [key]: false })) }
  }
  const tasks = (context: WorkbenchContext, action: WorkbenchAction) => {
    const key = jobKey(context, action)
    const pickSkill = (id: string) => {
      if (action === 'evaluate-batch') setBatchOpen(false)
      context.selectSkill(id)
    }
    return <div className={`dsh-context-result dsh-${action}-context`}>
      {errors[key] && <p className="error-banner" role="alert">{errors[key]}</p>}
      <TaskList key={key} revision={0} latestTaskId={latest[key]} sourcePath={context.library?.sourcePath} onlyAction={action} skillId={action === 'evaluate' ? context.selectedSkill?.id : undefined} enabled={active} compact
        showHistory={action === 'analyze'}
        onPick={pickSkill}
        onRetryProfiles={() => void start(context, 'analyze')}
        onRetryRelations={id => void start(context, 'analyze', { retryTaskId: id })}
        onConfigureEmbedding={action === 'analyze' ? () => setEmbeddingSetup({ mode: 'configure' }) : undefined}
        onRetryBatch={id => void start(context, 'evaluate-batch', { retryTaskId: id })}
        retryDisabled={!!busy[key] || !!running[key]}
        onRunningChange={active => setRunning(value => value[key] === active ? value : { ...value, [key]: active })}
        onActiveTaskChange={action === 'analyze' ? task => {
          setActiveBuilds(value => value[key] === task ? value : { ...value, [key]: task })
          if (!task) setBuildDialogKey(current => current === key ? null : current)
        } : undefined}
        onSettled={(task, wasRunning) => {
          if (action !== 'analyze') return
          setStoppingBuildIds(value => value.filter(id => id !== task.id))
          setBuildDialogKey(current => current === key ? null : current)
          const startedHere = startedGraphs.current.delete(task.id)
          if (!wasRunning && !startedHere) return
          if (task.status === 'completed') { context.refresh(); announce('图谱已更新。', key) }
          else if (task.status === 'killed') announce('建图已取消。', key)
          else if (task.status === 'failed') announce('建图失败。详情见建图记录。', key, true)
        }} />
    </div>
  }
  return <>
    <App pickDirectory={pickDirectory} compactControls logoUrl={logo} headerActions={headerActions}
      emptyLibraryActions={<><button type="button" className="primary-button" onClick={onDiscover}>发现技能</button><button type="button" className="dsh-workbench-action" onClick={onCreate}>创建技能</button></>}
      renderEmptyGraphHint={context => embedding?.configured === false && Boolean(context.localData?.source.skills.length) ? <>
        <span>尚未配置向量模型。</span>
        <button type="button" className="dsh-workbench-action dsh-embedding-empty-action" onClick={() => void start(context, 'analyze')}
          disabled={Boolean(busy[jobKey(context, 'analyze')] || running[jobKey(context, 'analyze')])}>配置向量模型并建图</button>
      </> : null}
      renderLibraryManagement={closeMenu => <>
        <RemovedInstallations management={installations} onOpen={() => { closeMenu(); clearNotice() }} />
      </>}
      renderListActions={context => context.library && <button type="button" className="dsh-list-batch-action" aria-haspopup="dialog"
        disabled={!context.localData?.source.skills.length}
        onClick={() => { clearNotice(); setBatchOpen(true) }}><ListChecks size={14} strokeWidth={1.85} aria-hidden="true" />批量评估</button>}
      renderOptions={context => {
        viewedLibrary.current = context.library
        if (!context.library) return null
        const batchKey = jobKey(context, 'evaluate-batch')
        const evaluating = busy[batchKey] || running[batchKey]
        const ready = Boolean(context.localData?.source.skills.length)
        return <>
          {libraryUsageSummary && <button type="button" className="dsh-workbench-action dsh-usage-action" aria-haspopup="dialog" onClick={() => { clearNotice(); setUsage(context) }}><BarChart3 size={15} strokeWidth={1.8} aria-hidden="true" />使用情况</button>}
          <details className="dsh-workbench-tools" onToggle={event => setModelsOpen(event.currentTarget.open)} onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open && !event.defaultPrevented) {
              event.preventDefault(); event.stopPropagation(); closeModelPanel(event.currentTarget)
            }
          }}>
            <summary><SlidersHorizontal size={15} strokeWidth={1.8} aria-hidden="true" />模型</summary><div className="dsh-tools-body">
              <div className="dsh-tools-model-row">
                {modelsOpen && <ModelChoice value={target} onChange={onTarget} showRefresh={false} />}
                <button type="button" className="dsh-workbench-action dsh-tools-close" aria-label="关闭模型设置" title="关闭模型设置" onClick={event => {
                  const panel = event.currentTarget.closest('details')
                  if (panel) closeModelPanel(panel)
                }}><X size={18} aria-hidden="true" /></button>
              </div>
              <div className="dsh-tools-embedding">
                <div className="dsh-tools-embedding-meta">
                  <span className="dsh-tools-embedding-label">向量模型</span>
                  <span className="dsh-tools-embedding-state" data-ready={embedding?.configured ? 'true' : 'false'}>
                    <i className="dsh-tools-embedding-dot" aria-hidden="true" />
                    {embedding?.configured ? embedding.model : embedding ? '未配置' : '用于建图'}
                  </span>
                </div>
                <button type="button" className="dsh-workbench-action dsh-tools-embedding-btn" onClick={event => {
                  const panel = event.currentTarget.closest('details')
                  if (panel) closeModelPanel(panel)
                  setEmbeddingSetup({ mode: 'configure' })
                }}>{embedding?.configured ? '修改' : '配置'}</button>
              </div>
            </div>
          </details>
          <RoutingSwitch enabled={autoRouting} disabled={routingSaving} onToggle={() => void toggleAutoRouting()} />
          {batchOpen && active && <LibraryTaskDialog heading="批量评估" libraryName={context.library.name} onClose={() => setBatchOpen(false)}>
            <form onSubmit={event => { event.preventDefault(); if (ready) void start(context, 'evaluate-batch') }}>
              <fieldset disabled={evaluating || !ready} className="dsh-batch-options">
                <label className="collection-control"><span>评估范围</span><Select aria-label="评估范围" value={batchMode} disabled={evaluating || !ready} onValueChange={value => setBatchMode(value as typeof batchMode)}>
                  <option value="missing">仅评估当前版本无报告的技能</option><option value="all">重新评估全部技能</option>
                </Select></label>
                <ModelChoice value={target} onChange={onTarget} showRefresh={false} />
                <button type="submit" className="primary-button" disabled={evaluating || !ready}>{evaluating ? '评估中…' : '开始批量评估'}</button>
              </fieldset>
            </form>
            {notices[batchKey] && <p role="status">{notices[batchKey]}</p>}
            {tasks(context, 'evaluate-batch')}
          </LibraryTaskDialog>}
        </>
      }}
      renderGraphActions={context => {
        if (!context.library) return null
        const key = jobKey(context, 'analyze')
        const activeTask = activeBuilds[key]
        const percent = activeTask ? buildProgressPercent(activeTask.progressDetail) : undefined
        return <>
          <GraphAction context={context} busy={!!busy[key]} running={!!running[key]} percent={percent}
            onStart={() => void start(context, 'analyze')} onInspect={() => setBuildDialogKey(key)} />
          <button type="button" className="dsh-workbench-action dsh-graph-history-button" aria-haspopup="dialog" aria-label="建图记录" title="建图记录" onClick={() => setOpenGraph(key)}><History size={16} strokeWidth={1.8} aria-hidden="true" /></button>
          <LibraryTaskDialog heading="建图记录" libraryName={context.library.name} open={active && openGraph === key} onClose={() => setOpenGraph(null)}>
            {tasks(context, 'analyze')}
          </LibraryTaskDialog>
          {active && notice && (!notice.key || notice.key === key) && <div className="dsh-workbench-toast" data-failed={notice.failed} role="status">{notice.failed ? <AlertCircle size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{notice.text}</div>}
        </>
      }}
      renderGraphResult={context => {
        if (!context.library) return null
        const key = jobKey(context, 'analyze')
        const activeTask = activeBuilds[key]
        if (!activeTask) return null
        return <>
          <BuildProgressBar task={activeTask} stopping={stoppingBuildIds.includes(activeTask.id)}
            onExpand={() => setBuildDialogKey(key)} onCancel={() => void cancelBuild(activeTask, key)} />
          <BuildProgressDialog open={active && buildDialogKey === key} libraryName={context.library.name}
            task={activeTask} stopping={stoppingBuildIds.includes(activeTask.id)}
            onClose={() => setBuildDialogKey(null)} onCancel={() => void cancelBuild(activeTask, key)} />
        </>
      }}
      renderSkillActions={context => context.library && context.selectedSkill && <div className="dsh-skill-actions" role="group" aria-label="当前技能操作">
        <button className="dsh-workbench-action" aria-haspopup="dialog" title="选择目标对话" disabled={!context.localData?.source.skills.some(skill => skill.id === context.selectedSkill!.id)} onClick={() => setUseSelection({ kind: 'skill', sourcePath: context.library!.sourcePath, skillId: context.selectedSkill!.id, libraryName: context.library!.name, name: context.selectedSkill!.name })}><ArrowUpRight size={18} strokeWidth={1.8} aria-hidden="true" />添加到对话</button>
        <RemoveInstalledSkill management={installations} filePath={context.localData?.source.skills.find(skill => skill.id === context.selectedSkill?.id)?.path} />
      </div>}
      renderSkillResult={context => context.library && context.selectedSkill && <section className="inspector-section skill-quality-section" aria-label="质量评估">
        <div className="section-heading"><h3 className="skill-section-label">质量评估</h3>
          <button type="button" className="dsh-workbench-action quality-action" aria-label="评估技能" aria-haspopup="dialog" title="评估所选技能" disabled={busy[jobKey(context, 'evaluate')] || running[jobKey(context, 'evaluate')] || !context.localData?.source.skills.some(skill => skill.id === context.selectedSkill!.id)} onClick={() => setConfirmation({ context, action: 'evaluate' })}><ListChecks size={16} strokeWidth={1.8} aria-hidden="true" />评估</button>
        </div>
        {tasks(context, 'evaluate')}
      </section>}
    />
    {active && embeddingSetup && <EmbeddingSetupDialog mode={embeddingSetup.mode} initial={embedding}
      onClose={() => setEmbeddingSetup(null)} onSaved={summary => {
        const pending = embeddingSetup.context
        setEmbedding(summary)
        setEmbeddingSetup(null)
        if (pending?.library && viewedLibrary.current?.id === pending.library.id && viewedLibrary.current?.sourcePath === pending.library.sourcePath) {
          void start(pending, 'analyze', { confirmedEmbedding: true })
        }
      }} />}
    {confirmation && <ModelOperationDialog context={confirmation.context} target={target} disabled={Boolean(busy[jobKey(confirmation.context, confirmation.action)] || running[jobKey(confirmation.context, confirmation.action)])} onClose={() => setConfirmation(null)} onConfirm={() => { setConfirmation(null); void start(confirmation.context, confirmation.action) }} />}
    {useSelection && <ConversationDraftDialog selection={useSelection} onClose={() => setUseSelection(null)}
      onUseSkill={onUseSkill} onRouteDraft={selection => { onRouteDraft(selection) }} />}
    <InstallationManagementDialog management={installations} />
    {active && libraryUsageSummary && usage?.library && <UsageDialog libraryId={usage.library.id.replace(/^local:/, '')}
      libraryName={usage.library.name} onClose={() => setUsage(null)} onSkill={usage.selectSkill} onRelation={usage.selectRelation} />}
  </>
}
