import { useEffect, useState } from 'react'
import { SkillNetIcon } from './SkillNetIcon'
import { LibraryWorkbench } from './LibraryWorkbench'
import type { ModelTarget } from './ModelChoice'
import { CreatePage } from './CreatePage'
import { preloadWorkspace } from './upstream/src/useWorkspace'
import { api } from './api'
import { openRouteDraft, openSkillDraft } from './chatDraft'
import type { SkillDraft, RouteDraft } from './chatDraft'
import { Catalog, resetCatalogResult } from './Catalog'
import { Settings } from './Settings'
import { PluginUpdateNavPill } from './PluginUpdate'
import { FEATURES, loadFeatures, useFeatures } from './features'
import { registerChatQuickEntries } from './chat/QuickSkills'
import { registerChatToolViews } from './chat/ToolView'
import { runtimeReport, RuntimeGate } from './SetupWizard'
import { followHostLocale, restoreLanguagePreference, useHostLocale } from './i18n'
import { PanelBoundary, PanelFailure } from './PanelBoundary'
import css from 'skillnet:styles'
import reconnectStyles from './styles/reconnect.css'
import logo from 'skillnet:logo'

declare const __SKILLNET_BUILD__: string

type PanelProps = {
  onUseSkill: (selection: SkillDraft) => void
  onRouteDraft: (selection: RouteDraft) => void
  pickDirectory?: () => Promise<string | null>
}

function Panel({ onUseSkill, onRouteDraft, pickDirectory }: PanelProps) {
  useHostLocale()
  const { workbenchPolish } = useFeatures()
  const [target, setTarget] = useState<ModelTarget>({})
  const [tab, setTab] = useState<'workbench' | 'discover' | 'create' | 'settings'>('workbench')
  const [preview, setPreview] = useState<any>(null)
  const [visitedDiscover, setVisitedDiscover] = useState(false)
  const [visitedCreate, setVisitedCreate] = useState(false)
  const [visitedSettings, setVisitedSettings] = useState(false)
  const openDiscover = () => { setVisitedDiscover(true); setTab('discover') }
  const openCreate = () => { setVisitedCreate(true); setTab('create') }
  useEffect(() => {
    const openPreview = (event: Event) => { setPreview((event as CustomEvent).detail) }
    const openLibrary = () => { setPreview(null); setTab('workbench') }
    window.addEventListener('skillnet-preview', openPreview)
    window.addEventListener('skillnet-open-library', openLibrary)
    return () => {
      window.removeEventListener('skillnet-preview', openPreview)
      window.removeEventListener('skillnet-open-library', openLibrary)
    }
  }, [])
  const previewProps = { target, onUseSkill, clearPreview: () => setPreview(null), personalOnly: preview?.personalOnly === true,
    onInstalled: () => { if (typeof preview?.afterInstall === 'function') { setPreview(null); preview.afterInstall() } } }
  const navigation = <div className="dsh-nav-wrap">
    <PluginUpdateNavPill />
    <nav className="dsh-nav" aria-label="SkillNet">
      <button aria-current={tab === 'workbench' ? 'page' : undefined} onClick={() => setTab('workbench')}>我的技能库</button>
      <button aria-current={tab === 'discover' ? 'page' : undefined} onClick={openDiscover}>发现</button>
      <button aria-current={tab === 'create' ? 'page' : undefined} onClick={openCreate}>创建</button>
      <button aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => { setVisitedSettings(true); setTab('settings') }}>设置</button>
    </nav>
  </div>
  return <div data-skillnet-build={__SKILLNET_BUILD__} data-workbench-polish={workbenchPolish || undefined} className={`skillnet-shell ${tab !== 'workbench' ? 'dsh-other-page' : ''}`}><style>{css}</style>
    <RuntimeGate>
      <PanelBoundary fallback={retry => <>
        <header className="site-header"><div className="site-header-inner"><div className="header-spacer" />{navigation}</div></header>
        {tab === 'workbench' && <PanelFailure retry={retry} />}
      </>}>
        <LibraryWorkbench pickDirectory={pickDirectory} logo={logo} headerActions={navigation} active={tab === 'workbench'} target={target} onTarget={setTarget} onUseSkill={onUseSkill} onRouteDraft={onRouteDraft}
          onDiscover={openDiscover} onCreate={openCreate} />
      </PanelBoundary>
      {visitedDiscover && <PanelBoundary fallback={retry => tab === 'discover' && <PanelFailure retry={() => { resetCatalogResult(); retry() }} close={preview ? previewProps.clearPreview : undefined} />}>
        <Catalog active={tab === 'discover'} preview={tab === 'discover' ? preview : null} {...previewProps} />
      </PanelBoundary>}
      {tab !== 'discover' && preview && <PanelBoundary fallback={retry => <PanelFailure retry={retry} close={previewProps.clearPreview} />}>
        <Catalog previewOnly preview={preview} {...previewProps} />
      </PanelBoundary>}
      {visitedCreate && <PanelBoundary fallback={retry => tab === 'create' && <PanelFailure retry={retry} />}>
        <CreatePage active={tab === 'create'} target={target} onTarget={setTarget} />
      </PanelBoundary>}
      {visitedSettings && <PanelBoundary fallback={retry => tab === 'settings' && <PanelFailure retry={retry} />}>
        <Settings active={tab === 'settings'} />
      </PanelBoundary>}
    </RuntimeGate>
  </div>
}
export const inject = ['slots', 'connection', 'sessions', 'conversation', 'uiWorkspace', 'layout', 'locale']
export const isPlugin = true
export function apply(ctx: any) {
  ctx.effect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    // Chat tools can run with the panel closed. Serialize updates so an older request cannot win.
    let pending = false
    let sent = ''
    let current = ''
    const report = async () => {
      if (stopped || pending || current === sent) return
      pending = true
      const locale = current
      try {
        const result = await api('client-ready', { revision: __SKILLNET_BUILD__, locale }, AbortSignal.timeout(5000))
        if (!stopped && FEATURES.i18nFollowHost) restoreLanguagePreference(result?.language)
        sent = locale
      } catch {
        if (!stopped) timer = setTimeout(report, 1500)
      } finally {
        pending = false
        if (current !== locale) void report()
      }
    }
    const sync = () => {
      // The backend also needs the latest DSH language when the user switches back to Auto.
      current = FEATURES.i18nFollowHost && /^en(?:[-_]|$)/i.test(ctx.locale?.getSnapshot?.().active || '') ? 'en-US' : 'zh-CN'
      void report()
    }
    const unsubscribe = ctx.locale?.subscribe?.(sync)
    sync()
    void loadFeatures().then(() => { if (!stopped) sync() }).catch(() => {})
    return () => { stopped = true; unsubscribe?.(); clearTimeout(timer) }
  })
  ctx.effect(() => {
    const style = document.createElement('style')
    // Keep native diagnostics in the trace for dedicated graph conversations.
    style.textContent = reconnectStyles + '\n[data-conversation-session^="skillnet-analysis-"] [data-chat-flow-kind="turn-error"] { display: none; }'
    document.head.append(style)
    return () => style.remove()
  })
  void runtimeReport().then(value => { if (value?.ready !== false) return preloadWorkspace() }).catch(() => {})
  ctx.effect(() => {
    let active = true
    let unfollow: (() => void) | undefined
    void loadFeatures().then(FEATURES => {
      if (active && FEATURES.i18nFollowHost) unfollow = followHostLocale(ctx.locale)
      if (active && FEATURES.chatToolViews) registerChatToolViews(ctx, css)
      if (active && FEATURES.chatQuickEntries) registerChatQuickEntries(ctx)
    }).catch(() => {})
    return () => { active = false; unfollow?.() }
  })
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'skillnet', order: 10, label: 'SkillNet' }, ({ size }: { size?: number }) => <SkillNetIcon size={size} />))
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'skillnet' }, () => <PanelBoundary fallback={retry => <div className="skillnet-shell"><style>{css}</style><PanelFailure retry={retry} /></div>}>
    <Panel pickDirectory={ctx.uiWorkspace.pickDirectory && (() => ctx.uiWorkspace.pickDirectory())} onUseSkill={selection => openSkillDraft(ctx, selection)} onRouteDraft={selection => openRouteDraft(ctx, selection)} />
  </PanelBoundary>))
}
