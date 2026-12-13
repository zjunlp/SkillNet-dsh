import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight, FolderGit2, ListChecks, RefreshCw, Search, SlidersHorizontal, Star } from 'lucide-react'
import { DialogHeader } from './DialogHeader'
import { api } from './api'
import { PackageSource } from './InjectionDetails'
import type { FindingLocation } from './InjectionDetails'
import { useFeatures } from './features'
import { PreviewEvaluation } from './PreviewEvaluation'
import { EvaluationReport } from './EvaluationReport'
import { EvaluationLevel } from './WorkbenchPolish'
import { MarkdownPreview } from './MarkdownPreview'
import { DraftEditor } from './DraftEditor'
import { translateUI } from './i18n'
import { catalogPage, catalogPageSize, categories, categoryLabel, starLabel } from './catalogPresentation'
import searchDefaults from '../src/search-defaults.json'
import type { ModelTarget } from './ModelChoice'
import { Select } from './Select'
import type { SkillDraft, SkillDraftTarget } from './chatDraft'
import { GraphUpdateLink, installationLocation, installationsFrom, notifyInstallationsChanged, useInstallationInventory } from './installationManagement'
import type { Installation } from './installationManagement'
const evaluationNames: Record<string, string> = { safety: '安全性', completeness: '完整性', executability: '可执行性', cost_awareness: '成本意识', maintainability: '可维护性' }
type InstallTarget = { id: string, name: string }
const previewReadMs = 30_000
const catalogReadMs = 65_000
const packageReadMs = 185_000

export function packageDetail(value: any) {
  if (typeof value?.name !== 'string' || typeof value.source !== 'string') {
    throw new Error('技能包返回的数据格式不正确。')
  }
  const messages = (items: unknown) => Array.isArray(items) ? items.filter(item => typeof item === 'string') : []
  return { ...value, files: messages(value.files), validation: {
    valid: value.validation?.valid === true,
    errors: value.validation ? messages(value.validation.errors) : ['缺少技能包校验结果，无法安装。'],
    warnings: messages(value.validation?.warnings),
  } }
}

function catalogReadFailure(error: any) {
  const message = String(error?.message || error)
  if (/\b504\b|Gateway Timeout/i.test(message)) return 'SkillNet 目录服务响应超时，请稍后重试。'
  if (/\b502\b|\b503\b|Bad Gateway|Service Unavailable/i.test(message)) return 'SkillNet 目录服务暂时不可用，请稍后重试。'
  if (/timed out|timeout|ETIMEDOUT|ECONNRESET/i.test(message)) return '连接 SkillNet 目录服务超时，请检查网络后重试。'
  return message
}

function packageReadFailure(error: any) {
  const message = String(error?.message || error)
  const status = message.match(/GitHub API Error \[(\d+)\]/i)?.[1]
  if (status === '403') return 'GitHub 拒绝了技能包请求。请检查仓库访问权限和 API 请求配额后重试。'
  if (status === '404') return '技能来源路径或版本不存在，请检查仓库中的技能文件。'
  if (status === '429') return 'GitHub 请求过于频繁，请稍后重试。'
  if (status === '0' || /timed out|timeout/i.test(message)) return '读取技能包超时或连接失败，请检查网络后重试。'
  if (status) return '读取 GitHub 技能包失败，请稍后重试。'
  return message
}

function repositoryUrl(source: string) {
  try {
    const url = new URL(source)
    const [owner, repo] = url.pathname.split('/').filter(Boolean)
    if (url.protocol === 'https:' && url.hostname === 'github.com' && owner && repo) return `https://github.com/${owner}/${repo}`
  } catch {}
  return undefined
}

const defaultFilters = { query: '', searchMode: searchDefaults.mode, category: '', browseCategory: '', sort: searchDefaults.sort_by, stars: 0,
  threshold: searchDefaults.threshold, moreFilters: false }
// The DSH shell can unmount the entire panel when switching to a conversation.
let lastDiscovery: { filters: typeof defaultFilters, result: any } | undefined
let initialCatalog: any = null
let initialCatalogExpiresAt = 0
let initialCatalogRequest: Promise<any> | null = null
function readCatalogResult(value: any) {
  if (!Array.isArray(value?.skills) || !Number.isInteger(value.page) ||
      value.skills.some((skill: any) => typeof skill?.skill_name !== 'string' || typeof skill.skill_url !== 'string')) {
    throw new Error('目录服务返回的数据格式不正确。')
  }
  return value
}
function invalidateInitialCatalog() {
  initialCatalog = null
  initialCatalogExpiresAt = 0
  initialCatalogRequest = null
}

export function resetCatalogResult() {
  if (lastDiscovery) lastDiscovery = { ...lastDiscovery, result: null }
  invalidateInitialCatalog()
}

function readInitialCatalog() {
  if (initialCatalog && Date.now() < initialCatalogExpiresAt) return Promise.resolve(initialCatalog)
  if (!initialCatalogRequest) {
    const request = api('discover', {}, AbortSignal.timeout(catalogReadMs)).then(readCatalogResult).then(value => {
      if (initialCatalogRequest === request) {
        initialCatalog = value
        initialCatalogExpiresAt = Date.now() + 300_000
      }
      return value
    }).finally(() => {
      if (initialCatalogRequest === request) initialCatalogRequest = null
    })
    initialCatalogRequest = request
  }
  return initialCatalogRequest
}

function PackageDialog({ name, pending, onClose, children }: { name: string, pending: boolean, onClose: () => void, children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog ref={dialog} className="dsh-use-dialog dsh-package-dialog" aria-labelledby="dsh-package-heading" onClose={onClose} onCancel={event => { if (pending) event.preventDefault() }}>
    <DialogHeader id="dsh-package-heading" title={<span translate="no">{name}</span>} disabled={pending} onClose={() => dialog.current?.close()} />
    <div className="dsh-package-dialog-body">{children}</div>
  </dialog>
}

export function Catalog({ preview, target, clearPreview, onUseSkill, active = true, previewOnly = false, personalOnly = false, onInstalled }: {
  preview: any, target: ModelTarget, clearPreview: () => void, onUseSkill: (selection: SkillDraft) => void,
  active?: boolean, previewOnly?: boolean, personalOnly?: boolean, onInstalled?: (record: Installation) => void
}) {
  const { injectionDetails, remoteEvaluateAndCreateExtras, discoverAndDialogPolish, draftEditAndDerive } = useFeatures()
  const [filters, setFilters] = useState(() => lastDiscovery?.filters || defaultFilters)
  const { query, searchMode, category, browseCategory, sort, stars, threshold, moreFilters } = filters
  const hasQuery = Boolean(query.trim())
  const changeFilters = (value: Partial<typeof filters>) => setFilters(current => ({ ...current, ...value }))
  const [result, setResult] = useState<any>(() => {
    const saved = lastDiscovery?.result
    if (saved && saved !== initialCatalog) return saved
    return Date.now() < initialCatalogExpiresAt ? initialCatalog : null
  })
  useEffect(() => {
    if (!previewOnly) lastDiscovery = { filters, result }
  }, [previewOnly, filters, result])
  const [browseBusy, setBrowseBusy] = useState(false)
  const [browseError, setBrowseError] = useState('')
  const { inventory, error: inventoryError } = useInstallationInventory(active && !previewOnly)
  const [detail, setDetail] = useState<any>(null)
  const [packageCopies, setPackageCopies] = useState<Installation[]>([])
  const [packageOpen, setPackageOpen] = useState(Boolean(preview))
  const [packageName, setPackageName] = useState(typeof preview?.name === 'string' ? preview.name : '')
  const [packageLoading, setPackageLoading] = useState(false)
  const [packageError, setPackageError] = useState('')
  const [packageAction, setPackageAction] = useState<'view' | 'download'>(preview ? 'download' : 'view')
  const [file, setFile] = useState<any>(null)
  const [fileLoading, setFileLoading] = useState(false)
  const [location, setLocation] = useState<FindingLocation | null>(null)
  const [packageTab, setPackageTab] = useState<'read' | 'source' | 'files'>('read')
  const [copyStatus, setCopyStatus] = useState('')
  const [editing, setEditing] = useState(false)
  const [previewRevision, setPreviewRevision] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [installTargets, setInstallTargets] = useState<{ previewId: string, targets: InstallTarget[], error?: string } | null>(null)
  const [installTarget, setInstallTarget] = useState('')
  const searchController = useRef<AbortController | null>(null)
  const packageController = useRef<AbortController | null>(null)
  const fileController = useRef<AbortController | null>(null)
  const packageSelection = useRef(0)
  const acting = useRef(false)
  const resultVersion = useRef(0)
  useEffect(() => () => searchController.current?.abort(), [])
  useEffect(() => () => {
    packageController.current?.abort(); packageController.current = null
    fileController.current?.abort(); fileController.current = null
  }, [])
  useEffect(() => { if (!active) clearFile() }, [active])
  useEffect(() => {
    if (!previewOnly && !result) void browse()
    return () => { resultVersion.current++ }
  }, [previewOnly])
  useEffect(() => {
    if (preview) {
      packageSelection.current++
      packageController.current?.abort(); packageController.current = null
      clearFile()
      setPackageName(typeof preview.name === 'string' ? preview.name : '技能包内容'); setPackageError(''); setPackageLoading(false)
      try { setDetail(packageDetail(preview)) }
      catch (error) { setDetail(null); setPackageError(packageReadFailure(error)) }
      setError(''); setNotice(''); setPackageCopies([]); setPackageAction('download'); setPackageOpen(true)
    }
  }, [preview])
  const previewId = detail?.validation.valid ? detail.previewId : null
  useEffect(() => { setLocation(null); setPackageTab('read'); setCopyStatus(''); setEditing(false) }, [detail?.name, detail?.installationId, detail?.previewId])
  useEffect(() => {
    if (!packageOpen || !previewId || detail.draft) return
    const controller = new AbortController()
    // Renew long-lived dialogs; a closed or disconnected panel expires on its own.
    const interval = 12 * 60 * 60_000
    let lastRenewed = Date.now()
    const renew = () => {
      if (Date.now() - lastRenewed < interval) return
      void api('preview-touch', { previewId }, controller.signal).then(() => { lastRenewed = Date.now() }).catch(() => {})
    }
    const timer = window.setInterval(renew, interval)
    window.addEventListener('focus', renew)
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', renew) }
  }, [packageOpen, previewId, detail?.draft])
  const conversation = preview?.conversation as SkillDraftTarget | undefined
  const forConversation = Boolean(conversation)
  const onlyPersonal = forConversation || personalOnly
  useEffect(() => {
    setInstallTargets(null)
    if (!previewId) return
    const controller = new AbortController()
    void api('install-targets', {}, controller.signal).then(value => {
      if (controller.signal.aborted) return
      if (!Array.isArray(value?.targets)) throw new Error('技能库返回的数据格式不正确。')
      const targets = value.targets.filter((item: InstallTarget) => typeof item?.id === 'string' && typeof item.name === 'string')
      setInstallTargets({ previewId, targets: onlyPersonal ? targets.filter((item: InstallTarget) => !item.id) : targets })
      setInstallTarget(onlyPersonal ? '' : value.currentId || '')
    }).catch(cause => {
      if (!controller.signal.aborted) setInstallTargets({ previewId, targets: [], error: cause.message })
    })
    return () => controller.abort()
  }, [previewId, onlyPersonal])
  async function act(work: () => Promise<void>) {
    if (acting.current) return
    acting.current = true
    setBusy(true); setError(''); setNotice('')
    try { await work() } catch (error: any) { setError(error.message) }
    finally { acting.current = false; setBusy(false) }
  }
  async function browse(page = 1, filter = browseCategory, refresh = false) {
    const version = ++resultVersion.current
    setBrowseBusy(true); setBrowseError('')
    try {
      if (refresh) invalidateInitialCatalog()
      const value = await (!refresh && !filter && page === 1
        ? readInitialCatalog()
        : api('discover', { page, category: filter, ...(refresh ? { refresh: true } : {}) }, AbortSignal.timeout(catalogReadMs)))
      if (version === resultVersion.current) setResult(readCatalogResult(value))
    } catch (e: any) { if (version === resultVersion.current) setBrowseError(catalogReadFailure(e)) }
    finally { if (version === resultVersion.current) setBrowseBusy(false) }
  }
  async function search(page = 1, searchParams = {
    q: query.trim(), mode: searchMode, category, min_stars: stars,
    ...(searchMode === 'keyword' ? { sort_by: sort } : { threshold }),
  }) {
    await act(async () => {
      const version = ++resultVersion.current
      setBrowseBusy(false); setBrowseError('')
      const controller = new AbortController(); searchController.current = controller
      try {
        // The public vector API returns one ranked list and ignores page numbers.
        const paging = searchParams.mode === 'vector' ? { limit: searchDefaults.max_limit.vector } : { page, limit: catalogPageSize }
        const value = await api('search', { ...searchParams, ...paging }, AbortSignal.any([controller.signal, AbortSignal.timeout(catalogReadMs)]))
        if (!controller.signal.aborted && version === resultVersion.current) setResult({ ...readCatalogResult(value), searchParams })
      }
      catch (e: any) { if (!controller.signal.aborted && version === resultVersion.current) throw new Error(catalogReadFailure(e)) }
      finally { if (searchController.current === controller) searchController.current = null }
    })
  }
  function goToPage(page: number) {
    if (result.browse) void browse(page)
    else if (result.mode === 'vector') setResult({ ...result, page })
    else void search(page, result.searchParams)
  }
  async function openPackage(name: string, load: (signal: AbortSignal) => Promise<any>, action: 'view' | 'download' = 'view') {
    if (acting.current || packageController.current) return
    const controller = new AbortController()
    packageController.current = controller
    clearFile()
    setPackageName(name); setPackageAction(action); setPackageOpen(true); setPackageLoading(true); setPackageError(''); setDetail(null); setPackageCopies([])
    await act(async () => {
      try {
        const value = await load(AbortSignal.any([controller.signal, AbortSignal.timeout(packageReadMs)]))
        if (!controller.signal.aborted && packageController.current === controller) setDetail(packageDetail(value))
      } catch (e: any) { if (!controller.signal.aborted) setPackageError(packageReadFailure(e)) }
      finally { if (packageController.current === controller) { packageController.current = null; setPackageLoading(false) } }
    })
  }
  function closePackage() {
    packageSelection.current++
    packageController.current?.abort(); packageController.current = null
    clearFile()
    setPackageOpen(false); setPackageLoading(false); setDetail(null); setPackageCopies([]); clearPreview()
  }
  function viewInstalled(record: Installation) {
    return openPackage(record.name, signal => api('installed', { id: record.id }, signal))
  }
  function clearFile() {
    fileController.current?.abort(); fileController.current = null
    setFile(null); setFileLoading(false)
  }
  async function openFile(name: string, line?: number) {
    clearFile()
    if (!detail) return
    const next = typeof line === 'number' ? { file: name, line } : null
    if (name === 'SKILL.md' && next) {
      setLocation(next)
      if (discoverAndDialogPolish) setPackageTab('source')
      return
    }
    const controller = new AbortController()
    fileController.current = controller
    setFileLoading(true); setError(''); setLocation(null)
    if (discoverAndDialogPolish) setPackageTab('files')
    try {
      const value = await api('file', { previewId: detail.previewId, id: detail.installationId, file: name },
        AbortSignal.any([controller.signal, AbortSignal.timeout(previewReadMs)]))
      if (controller.signal.aborted) return
      if (typeof value?.file !== 'string' || typeof value.text !== 'string') throw new Error('技能包返回的数据格式不正确。')
      setFile(value)
      setLocation(next)
    } catch (error) {
      if (!controller.signal.aborted) setError(packageReadFailure(error))
    } finally {
      if (fileController.current === controller) { fileController.current = null; setFileLoading(false) }
    }
  }
  const { skills: visible, pagination } = result ? catalogPage(result) : { skills: [] }
  async function copyPackageSource() {
    try {
      await navigator.clipboard.writeText(packageTab === 'files' ? file?.text || detail.source : detail.source)
      setCopyStatus('已复制')
    } catch { setCopyStatus('复制失败，请重试') }
  }
  const packageFiles = detail && <div className="dsh-package-files"><div className="dsh-file-list" role="group" aria-label="选择文件">
    {detail.files.map((name: string) => <button type="button" key={name} aria-pressed={file?.file === name} disabled={busy} onClick={() => openFile(name)} translate="no">{name}</button>)}
  </div>{fileLoading && <p role="status">正在读取文件…</p>}{file && <div><h3 translate="no">{file.file}</h3>{!file.binary && (discoverAndDialogPolish || (injectionDetails && location?.file === file.file))
    ? <PackageSource source={file.text} file={file.file} line={location?.file === file.file ? location?.line : undefined} />
    : <pre>{file.binary ? translateUI('二进制文件') : file.text}</pre>}{file.truncated && <p>仅显示前 256 KiB。</p>}</div>}</div>
  function inspect(skill: any, copies: Installation[], action: 'view' | 'download' = 'view') {
    if (acting.current || packageController.current) return
    if (action === 'view' && copies.length === 1) return viewInstalled(copies[0])
    if (action === 'view' && copies.length > 1) {
      clearFile(); setDetail(null); setPackageName(skill.skill_name); setPackageError('')
      setNotice(''); setError(''); setPackageCopies(copies); setPackageAction('view'); setPackageOpen(true)
      return
    }
    return openPackage(skill.skill_name, signal => api('inspect', { url: skill.skill_url, catalog: skill }, signal), action)
  }
  const native = (value: any) => value?.effective ? value.modelInvocable || value.userInvocable ? 'DSH 可直接调用' : '已安装，当前预设禁用调用' : value?.available ? '另一个同名技能已生效' : '已安装'
  const targetOptions = installTargets?.previewId === previewId ? installTargets : null
  const destination = targetOptions?.targets.find(item => item.id === installTarget)
  async function install() {
    if (!destination || !previewId) return
    await act(async () => {
      const selection = packageSelection.current
      clearFile()
      const args = destination.id ? { previewId, libraryId: destination.id } : { previewId, scope: 'user' }
      const value = await api('install', args)
      notifyInstallationsChanged(value.connection)
      if (selection !== packageSelection.current) return
      const graphUpdate = value.reused ? null : { connection: value.connection, libraryName: value.libraryName }
      setDetail({ ...detail, previewId: null, installationId: value.id, native: value.native, record: value, graphUpdate })
      onInstalled?.(value)
      const installed = value.reused ? `「${value.libraryName}」中已安装此技能。` : `已安装到「${value.libraryName}」。`
      if (!conversation) setNotice(installed)
      if (value.connectionWarning) setError(`技能库刷新失败：${value.connectionWarning}`)
    })
  }
  async function addToConversation() {
    if (!conversation || !detail?.installationId) return
    const { sourcePath, skillId, sessionId } = conversation
    await act(async () => {
      const value = await api('skill-draft', { sourcePath, skillId, sessionId, preview: false })
      if (!value.ready) throw new Error(value.message || '此技能暂时无法添加到目标对话。')
      onUseSkill(value)
      closePackage()
    })
  }
  const savedToManaged = detail?.record?.scope === 'managed' && !detail.native?.effective
  const installation = detail && (detail.previewId ? <div className="dsh-package-install">
    {!detail.validation.valid ? <p>技能包未通过结构校验，无法安装。</p> :
      targetOptions?.error ? <p role="alert">{targetOptions.error}</p> :
      targetOptions ? <label className="dsh-install-target"><span>安装到</span>
        {targetOptions.targets.length > 1 ? <Select aria-label="安装到" value={installTarget} disabled={busy} onValueChange={setInstallTarget}>
          {targetOptions.targets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select> : <strong>{destination?.name}</strong>}
      </label> : <p role="status">正在读取技能库…</p>}
    <button type="button" className="primary-button" disabled={busy || editing || !destination || !detail.validation.valid} onClick={() => void install()}>确认安装</button>
  </div> : conversation && detail.installationId ? <div className="dsh-package-install">
    <p role="status">{detail.record?.reused ? '个人技能库中已安装此技能。' : '已安装到个人技能库。'}</p>
    <p>技能将添加到对话草稿，可在发送前编辑。</p>
    <button type="button" className="primary-button" disabled={busy} onClick={() => void addToConversation()}>添加到对话草稿</button>
  </div> : null)
  return <>
    {!previewOnly && <main hidden={!active} className="dsh-page dsh-discover-page"><h1>发现技能</h1>
    <form className="dsh-search" onSubmit={e => { e.preventDefault(); void search() }}>
      <div className="dsh-search-row">
        <label className="dsh-search-input"><Search size={16} aria-hidden="true" /><input aria-label="搜索技能" placeholder={searchMode === 'keyword' ? '输入技能名称或关键词' : '描述你想完成的任务'} required value={query} onChange={e => changeFilters({ query: e.target.value })} /></label>
        <button className="primary-button" disabled={busy}>搜索</button>
        {busy && searchController.current && <button type="button" onClick={() => searchController.current?.abort()}>取消搜索</button>}
      </div>
      <div className="dsh-filters-bar" role="group" aria-label="筛选条件">
        <label className="dsh-filter-item"><span>检索方式</span><Select compact aria-label="检索方式" value={searchMode} onValueChange={searchMode => changeFilters({ searchMode })}><option value="keyword">关键词</option><option value="vector">语义</option></Select></label>
        <label className="dsh-filter-item"><span>分类</span><Select compact aria-label="技能分类" value={category} onValueChange={value => {
          changeFilters({ category: value, ...(!hasQuery && { browseCategory: value }) })
          if (!hasQuery) void browse(1, value)
        }}><option value="">全部</option>{categories.map(item => <option key={item} value={item}>{categoryLabel(item)}</option>)}</Select></label>
        {(!hasQuery || searchMode === 'keyword') && <label className="dsh-filter-item"><span>排序</span><Select compact aria-label="排序" disabled={!hasQuery} value={hasQuery ? sort : 'stars'} onValueChange={sort => changeFilters({ sort })}>
          <option value="relevance">相关度</option><option value="stars">星标</option><option value="recent">最近更新</option>
        </Select></label>}
        <button type="button" className="dsh-filter-toggle" aria-expanded={moreFilters} onClick={() => changeFilters({ moreFilters: !moreFilters })}>
          <SlidersHorizontal size={13} strokeWidth={1.9} aria-hidden="true" />
          <span>更多筛选</span>
        </button>
      </div>
      {moreFilters && <div className="dsh-filters-advanced" role="group" aria-label="更多筛选条件">
        <label className="dsh-filter-item dsh-filter-number"><span>最低星标数</span><input aria-label="最低星标数" type="number" min="0" value={stars} onChange={e => changeFilters({ stars: Number(e.target.value) })} /></label>
        {searchMode === 'vector' && <label className="dsh-filter-item dsh-filter-number"><span>最低相似度</span><input aria-label="最低相似度" type="number" min="0" max="1" step="0.05" value={threshold} onChange={e => changeFilters({ threshold: Number(e.target.value) })} /></label>}
      </div>}
    </form>
    {browseBusy && !result && <><p role="status">正在加载技能列表…</p><div className="dsh-catalog" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div className="dsh-card dsh-catalog-placeholder" key={i}><span /><span /><span /></div>)}</div></>}
    {browseError && <div className="error-banner" role="alert">{browseError} <button disabled={browseBusy} onClick={() => void browse(result?.page || 1, browseCategory, true)}>重试</button></div>}
    {result && <>
      <div className="dsh-row dsh-catalog-heading">
        <h2>{result.browse ? '浏览技能' : '搜索结果'}</h2>
        {result.browse && browseCategory && <span>{browseCategory}</span>}
        {pagination && <span>{pagination.label}</span>}
        {result.browse && <button type="button" className="dsh-catalog-refresh" disabled={busy || browseBusy} title="刷新技能列表" onClick={() => void browse(result.page || 1, browseCategory, true)}><RefreshCw size={13} strokeWidth={1.9} className={browseBusy ? 'dsh-progress-icon' : undefined} aria-hidden="true" /><span>刷新</span></button>}
        {!result.browse && <button disabled={busy || browseBusy} onClick={() => { changeFilters({ query: '', category: '', browseCategory: '' }); void browse(1, '') }}>返回全部技能</button>}
        {pagination && <>
          <button disabled={busy || browseBusy || pagination.previous === null} onClick={() => goToPage(pagination.previous ?? 1)}>上一页</button>
          <button disabled={busy || browseBusy || !pagination.hasNext} onClick={() => goToPage(result.page + 1)}>下一页</button>
        </>}
      </div>
      {!visible.length && <p role="status">{pagination
        ? (pagination.hasNext ? '本页暂无可用技能，可继续查看下一页。' : '本页暂无技能，可返回上一页。')
        : (result.browse ? '当前列表中没有技能。' : '未找到匹配的技能。请调整搜索内容或筛选条件。')}</p>}
      <div className="dsh-catalog">{visible.map((skill: any) => {
        const repository = repositoryUrl(skill.skill_url)
        const source = <><FolderGit2 size={15} aria-hidden="true" /><span>{skill.repo_name || '来源仓库'}</span></>
        const copies = installationsFrom(inventory?.records || [], skill.skill_url)
        return <article className="dsh-card" key={skill.skill_url}>
        <header className="dsh-catalog-card-heading"><h2 translate="no">{skill.skill_name}</h2>{discoverAndDialogPolish && skill.category && <span className="dsh-card-category">{categoryLabel(skill.category)}</span>}</header>
        <p className="dsh-catalog-description" translate="no">{skill.skill_description}</p>
        <div className="dsh-catalog-meta">{repository ? <a className="dsh-catalog-repository" href={repository} target="_blank" rel="noreferrer" title={skill.repo_name}>{source}</a> : <span className="dsh-catalog-repository" title={skill.repo_name}>{source}</span>}<span className="dsh-catalog-stars" title={discoverAndDialogPolish ? Number(skill.stars ?? 0).toLocaleString('en-US') : '来源仓库星标'}><Star size={15} fill="currentColor" strokeWidth={1.6} aria-hidden="true" />{discoverAndDialogPolish ? starLabel(Number(skill.stars ?? 0)) : skill.stars}</span></div>
        {copies.length > 0 && <div className="dsh-evaluation dsh-installed-locations"><span>已安装于</span>
          {copies.map(record => <span key={record.id} title={record.path}>{installationLocation(record, inventory?.libraries || [])}</span>)}
        </div>}
        <footer className="dsh-catalog-footer">
          {Object.keys(skill.evaluation || {}).some(key => evaluationNames[key]) && <details className="dsh-catalog-assessment">
            <summary><ListChecks size={14} aria-hidden="true" /><span>质量评估</span><ChevronDown size={14} aria-hidden="true" /></summary>
            <div className="dsh-evaluation">{Object.entries(skill.evaluation).filter(([key]) => evaluationNames[key]).map(([key, value]) => <span key={key}>{evaluationNames[key]} <EvaluationLevel value={value as string | { level?: string }} /></span>)}</div>
          </details>}
          <div className="dsh-catalog-actions"><button type="button" aria-disabled={busy} onClick={() => void inspect(skill, copies)}>{copies.length ? '查看已安装版本' : '查看'}</button><button type="button" className="dsh-catalog-download" aria-disabled={busy} onClick={() => void inspect(skill, copies, 'download')}>{copies.length ? '选择安装位置…' : '安装'}</button></div>
        </footer>
      </article>})}</div>
    </>}
    {!packageOpen && <>{busy && <p role="status">正在处理…</p>}{error && <p className="error-banner" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}</>}
    {inventoryError && <p className="error-banner" role="alert">读取安装记录失败。{inventoryError}</p>}
    {inventory?.warnings.map(warning => <p key={warning} role="status">{warning}</p>)}
    </main>}
    {active && packageOpen && <PackageDialog name={detail?.name || packageName} pending={busy && !packageLoading} onClose={closePackage}>
      {packageLoading && <p role="status">正在读取技能包…</p>}
      {packageError && <p className="error-banner" role="alert">{packageError}</p>}
      {busy && !packageLoading && <p role="status">正在处理…</p>}{error && <p className="error-banner" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      {packageCopies.length > 0 && <section aria-label="选择安装位置">
        {packageCopies.map(record => <div className="dsh-row" key={record.id}>
          <button type="button" disabled={busy} onClick={() => void viewInstalled(record)}>{installationLocation(record, inventory?.libraries || [])}</button>
          <span className="dsh-path">{record.path}</span>
        </div>)}
      </section>}
    {detail && <section className="dsh-package" aria-label="技能包内容">
      {(detail.url || (detail.installationId && !savedToManaged)) && <div className="dsh-package-meta-bar">
        {detail.url && <a href={detail.url} target="_blank" rel="noreferrer">查看来源 ↗</a>}
        {detail.installationId && !savedToManaged && <span className="dsh-native-status" data-state={detail.native?.effective && (detail.native.modelInvocable || detail.native.userInvocable) ? 'ready' : detail.native?.available ? 'restricted' : 'missing'}>{native(detail.native)}</span>}
      </div>}
      {conversation && <p className="dsh-package-context">来源技能库「{conversation.libraryName}」 · 目标对话「{conversation.sessionTitle}」</p>}
      {packageAction === 'download' && installation}
      {detail.graphUpdate && <GraphUpdateLink {...detail.graphUpdate} onOpen={closePackage} />}
      {[...detail.validation.errors, ...detail.validation.warnings].map((message: string, i: number) => <p role="status" key={i}>{message}</p>)}
      {((draftEditAndDerive && detail.draft && detail.previewId) || (remoteEvaluateAndCreateExtras && detail.previewId && detail.validation.valid)) && !editing && <div className="dsh-package-tools">
        {draftEditAndDerive && detail.draft && detail.previewId && <button type="button" disabled={busy} onClick={() => setEditing(true)}>编辑</button>}
        {remoteEvaluateAndCreateExtras && detail.previewId && detail.validation.valid && <PreviewEvaluation key={`${detail.previewId}:${previewRevision}`} previewId={detail.previewId} target={target}
          draft={detail.draft === true} confirmInitially={detail.evaluate === true}
          renderReport={task => <EvaluationReport task={task} onLocate={({ file, line }) => openFile(file, line)} />} />}
      </div>}
      {editing ? <DraftEditor source={detail.source} busy={busy} onCancel={() => setEditing(false)}
        onSave={source => void act(async () => {
          const selection = packageSelection.current
          const value = await api('preview-update', { previewId: detail.previewId, originalSource: detail.source, source })
          if (!value || selection !== packageSelection.current) return
          clearFile(); setDetail(packageDetail(value)); setLocation(null); setEditing(false); setPreviewRevision(revision => revision + 1)
        })} /> : discoverAndDialogPolish ? <div className="dsh-package-viewer">
        <div className="dsh-package-tabs">
          <div className="dsh-package-tab-group" role="group" aria-label="浏览技能包">
            {([['read', '说明'], ['source', '源码'], ['files', `文件 (${detail.files.length})`]] as const)
              .map(([tab, label]) => <button type="button" key={tab} aria-pressed={tab === packageTab} onClick={() => { setPackageTab(tab); setCopyStatus('') }}>{label}</button>)}
          </div>
          <button type="button" className="dsh-package-copy" onClick={() => void copyPackageSource()}>{copyStatus || '复制'}</button>
        </div>
        <div className="dsh-package-viewer-body">
          {packageTab === 'read' && <MarkdownPreview source={detail.source} />}
          {packageTab === 'source' && <PackageSource source={detail.source} file="SKILL.md" line={injectionDetails && location?.file === 'SKILL.md' ? location.line : undefined} />}
          {packageTab === 'files' && packageFiles}
        </div>
      </div> : <>
        {injectionDetails && location?.file === 'SKILL.md' ? <PackageSource source={detail.source} file="SKILL.md" line={location.line} /> : <pre>{detail.source}</pre>}
        <details open={injectionDetails && location?.file !== 'SKILL.md' && Boolean(location) ? true : undefined}><summary><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" /><span>技能包文件</span></summary>{packageFiles}</details>
      </>}
      {detail.catalog?.evaluation && <details className="dsh-package-assessment"><summary><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" /><span>质量评估</span></summary><div className="dsh-package-assessment-list">{Object.entries(detail.catalog.evaluation).filter(([key, value]) => evaluationNames[key] && value && typeof value === 'object').map(([key, value]: [string, any]) => <section key={key}><h3>{evaluationNames[key]} <EvaluationLevel value={value} /></h3><p translate="no">{typeof value.reason === 'string' ? value.reason : ''}</p></section>)}</div></details>}
      {packageAction === 'view' && installation}
    </section>}
    </PackageDialog>}
  </>
}
