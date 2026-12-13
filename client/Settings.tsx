import { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, Bot, Check, ChevronRight, Github, Languages, Layers, Route } from 'lucide-react'
import { api } from './api'
import { useFeatures } from './features'
import { chooseLanguage, useLanguagePreference, type LanguagePreference } from './i18n'
import { DiagnosticCheck } from './SettingsDiagnostics'
import { PluginUpdateCard } from './PluginUpdate'
import { embeddingHelp, optionalEmbeddingKey, sameServiceOrigin, savedKeyPlaceholder, settingsUpdated } from './embeddingSettings'

type SettingField = { key: string, label: string, secret?: boolean, hint?: string }
type SettingGroup = { label: string, icon: typeof Layers, diagnostic?: 'embedding' | 'llm', fields: SettingField[] }
const primaryGroup: SettingGroup = {
  label: '向量模型', icon: Layers, diagnostic: 'embedding',
  fields: [
    { key: 'embedding_base_url', label: '接口地址' },
    { key: 'embedding_model', label: '模型名称' },
    { key: 'embedding_api_key', label: 'API 密钥', secret: true, hint: optionalEmbeddingKey },
  ],
}
const modelGroups: SettingGroup[] = [
  {
    label: '建图、创建与评估', icon: Bot, diagnostic: 'llm',
    fields: [
      { key: 'base_url', label: '接口地址', hint: '兼容 OpenAI Chat Completions API。' },
      { key: 'model', label: '模型名称' },
      { key: 'api_key', label: 'API 密钥', secret: true },
    ],
  },
  {
    label: '技能路由', icon: Route,
    fields: [
      { key: 'explorer_base_url', label: '接口地址', hint: '兼容 DeepSeek Messages API。' },
      { key: 'explorer_model', label: '模型名称' },
      { key: 'explorer_api_key', label: 'API 密钥', secret: true },
    ],
  },
]
const githubGroup: SettingGroup = {
  label: 'GitHub', icon: Github,
  fields: [
    { key: 'github_token', label: 'GitHub 访问令牌', secret: true },
    { key: 'github_mirror', label: 'GitHub 下载镜像', hint: '匿名下载失败时，使用此镜像重试。' },
  ],
}
const advancedKeys = [...modelGroups, githubGroup].flatMap(group => group.fields.map(field => field.key))
const endpointKeys: Record<string, string> = { base_url: 'api_key', explorer_base_url: 'explorer_api_key', embedding_base_url: 'embedding_api_key' }
const requiredDependencies = new Set(['graph', 'dsh'])
const dependencies: Record<string, string> = { graph: '图谱组件', dsh: 'DSH 探索器' }
type Fields = Record<string, { value: string | boolean | null, source: string }>
type SettingsData = { fields: Fields, checks: { dependencies: Record<string, boolean> } }
type Feedback = { error?: boolean, text: string }

const languageChoices = [['auto', '跟随 DSH'], ['zh', '中文'], ['en', '英文']] as const

function PluginLanguage() {
  const preference = useLanguagePreference()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const title = useId()
  const change = async (mode: LanguagePreference) => {
    if (saving || preference === mode) return
    setFailed(false)
    setSaving(true)
    try { await chooseLanguage(mode) }
    catch { setFailed(true) }
    finally { setSaving(false) }
  }
  return <section className="dsh-card dsh-language">
    <header>
      <div className="dsh-settings-card-title">
        <span className="dsh-settings-card-icon" aria-hidden="true">
          <Languages size={15} strokeWidth={1.85} />
        </span>
        <h2 id={title}>插件语言</h2>
      </div>
      <p>只更改 SkillNet 界面和新任务的语言。</p>
    </header>
    <div role="group" aria-labelledby={title} aria-busy={saving}>
      {languageChoices.map(([mode, label]) => <button key={mode} type="button"
        aria-pressed={preference === mode} disabled={saving}
        onClick={() => void change(mode)}>{label}</button>)}
    </div>
    {failed && <div role="alert">未能保存插件语言，请重试。</div>}
  </section>
}

export function Settings({ active }: { active: boolean }) {
  const { settingsDiagnostics, i18nFollowHost } = useFeatures()
  const id = useId()
  const [settings, setSettings] = useState<SettingsData | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [clearSecrets, setClearSecrets] = useState<string[]>([])
  const [feedback, setFeedback] = useState<Record<string, Feedback | undefined>>({})
  const [readError, setReadError] = useState('')
  const [readRevision, setReadRevision] = useState(0)
  const [reading, setReading] = useState(true)
  const [savingGroup, setSavingGroup] = useState<string | null>(null)
  const saving = useRef(false)
  const dirty = Object.keys(values).length > 0 || clearSecrets.length > 0
  useEffect(() => {
    if (!active || dirty || saving.current) return
    const controller = new AbortController()
    setReading(true)
    setFeedback({})
    setReadError('')
    void api('settings', {}, controller.signal).then(data => {
      if (!controller.signal.aborted) setSettings(data)
    }).catch(error => {
      if (!controller.signal.aborted) setReadError(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setReading(false)
    })
    return () => controller.abort()
    // Reload clean forms on entry. An edit or save must not trigger a read.
  }, [active, readRevision])

  const disabled = savingGroup !== null || reading || !!readError || !settings
  const isEdited = (key: string) => Object.hasOwn(values, key) || clearSecrets.includes(key)

  function resetFields(keys: string[]) {
    setValues(previous => {
      const next = { ...previous }
      for (const key of keys) delete next[key]
      return next
    })
    setClearSecrets(previous => previous.filter(key => !keys.includes(key)))
  }

  async function save(event: React.FormEvent<HTMLFormElement>, group: string, keys: string[]) {
    event.preventDefault()
    if (saving.current || disabled || !settings || !keys.some(isEdited)) return
    event.currentTarget.focus({ preventScroll: true })
    saving.current = true
    setSavingGroup(group)
    setFeedback(previous => ({ ...previous, [group]: undefined }))
    try {
      const submitted = Object.fromEntries(Object.entries(values).filter(([key]) => keys.includes(key) && !clearSecrets.includes(key)))
      const updated: SettingsData = await api('settings', { values: submitted, clearSecrets: clearSecrets.filter(key => keys.includes(key)) })
      setSettings(updated)
      resetFields(keys)
      setFeedback(previous => ({ ...previous, [group]: { text: '已保存。' } }))
      window.dispatchEvent(new CustomEvent(settingsUpdated))
    } catch (error: any) { setFeedback(previous => ({ ...previous, [group]: { error: true, text: error.message } })) }
    finally { saving.current = false; setSavingGroup(null) }
  }

  function savedValue(key: string, secret = false) {
    const field = settings?.fields[key]
    if (secret || field?.source === 'default') return ''
    return String(field?.value ?? '')
  }

  const setValue = (group: string, key: string, value: string, secret = false) => {
    const saved = savedValue(key, secret)
    const pairedKey = endpointKeys[key]
    const changedOrigin = pairedKey && !sameServiceOrigin(values[key] ?? String(settings?.fields[key]?.value ?? ''), value)
    setValues(previous => {
      const next = { ...previous }
      if (changedOrigin) delete next[pairedKey]
      if (value === saved) delete next[key]
      else next[key] = value
      return next
    })
    if (changedOrigin) {
      setClearSecrets(previous => previous.filter(item => item !== pairedKey))
    }
    setFeedback(previous => ({ ...previous, [group]: undefined }))
  }
  const missingDependencies = settings
    ? Object.entries(settings.checks.dependencies).filter(([name, found]) => requiredDependencies.has(name) && !found)
    : []
  const hasCustomAdvanced = Boolean(settings && advancedKeys.some(key => {
    const field = settings.fields[key]
    if (!field || field.source === 'default') return false
    return Boolean(field.value)
  }))

  function renderEditor(group: string, keys: string[], children: React.ReactNode) {
    const edited = keys.some(isEdited)
    const message = feedback[group]
    return <form aria-label={group} tabIndex={-1} onSubmit={event => void save(event, group, keys)}>
      {children}
      {(edited || message) && <div className="dsh-settings-actions">
        {message && <span role={message.error ? 'alert' : 'status'}>
          {message.error ? <AlertCircle size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
          {message.text}
        </span>}
        {edited && <div className="dsh-settings-buttons">
          <button type="button" className="dsh-settings-cancel" disabled={disabled} onClick={event => {
            event.currentTarget.form?.focus({ preventScroll: true })
            resetFields(keys)
            setFeedback(previous => ({ ...previous, [group]: undefined }))
          }}>取消</button>
          <button type="submit" className="primary-button" disabled={disabled}>
            {savingGroup === group ? '正在保存…' : '保存'}
          </button>
        </div>}
      </div>}
    </form>
  }

  function renderGroup(group: SettingGroup) {
    const { label, fields, icon: Icon, diagnostic } = group
    const isPrimary = group === primaryGroup
    const wide = !modelGroups.includes(group)
    const Heading = wide ? 'h2' : 'h3'
    const keys = fields.map(field => field.key)
    const requireEmbedding = isPrimary && fields.some(({ key, secret }) => (values[key] ?? savedValue(key, secret)).trim())
    const usesAnalysisKey = diagnostic === 'llm' && !clearSecrets.includes('api_key') &&
      (values.api_key?.trim() || settings?.fields.api_key?.value === true)
    return <section className="dsh-card" key={label}>
      <header>
        <div className="dsh-settings-card-title">
          <span className="dsh-settings-card-icon" data-primary={isPrimary ? 'true' : undefined} aria-hidden="true">
            <Icon size={15} strokeWidth={1.85} />
          </span>
          <Heading>{label}</Heading>
        </div>
        {settingsDiagnostics && active && diagnostic && <DiagnosticCheck kind={diagnostic} disabled={disabled || keys.some(isEdited)} compact />}
      </header>
      {isPrimary && <p className="dsh-settings-help">{embeddingHelp}</p>}
      {renderEditor(label, keys,
        <div className={wide ? 'dsh-settings-fields-grid' : 'dsh-settings-fields-stack'}>
          {fields.map(({ key, label: name, secret, hint }) => {
            const fieldId = id + '-' + key
            const field = settings?.fields[key]
            const address = fields.find(field => endpointKeys[field.key] === key)?.key
            const originChanged = address && isEdited(address) &&
              !sameServiceOrigin(String(settings?.fields[address]?.value ?? ''), values[address])
            const configured = secret && field?.value === true && !originChanged
            const clearing = clearSecrets.includes(key)
            const placeholder = configured && !clearing ? savedKeyPlaceholder : undefined
            // Key-only configurations inherit an endpoint and model from the SDK.
            const defaultHint = usesAnalysisKey && field?.source === 'default' && typeof field.value === 'string' && field.value && !values[key]
              ? `默认使用 ${field.value}。` : ''
            return <div className={`dsh-settings-field${isPrimary && secret ? ' is-full' : ''}`} key={key}>
              <label htmlFor={fieldId}>{name}</label>
              <input id={fieldId} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
                aria-describedby={hint || defaultHint ? fieldId + '-hint' : undefined}
                inputMode={key.endsWith('_url') || key === 'github_mirror' ? 'url' : undefined} required={requireEmbedding && !secret}
                pattern={requireEmbedding && !secret ? '.*\\S.*' : undefined} maxLength={4096}
                disabled={disabled || clearing} value={values[key] ?? savedValue(key, secret)}
                placeholder={placeholder} onChange={event => setValue(label, key, event.target.value, secret)} />
              {(hint || defaultHint) && <small id={fieldId + '-hint'}>{hint}{hint && defaultHint ? ' ' : ''}{defaultHint}</small>}
              {configured && <label className="dsh-clear"><input type="checkbox" disabled={disabled} checked={clearing}
                onChange={event => {
                  const checked = event.currentTarget.checked
                  setFeedback(previous => ({ ...previous, [label]: undefined }))
                  setClearSecrets(previous => checked ? [...previous, key] : previous.filter(item => item !== key))
                }} />清除已保存的密钥</label>}
            </div>
          })}
        </div>
      )}
    </section>
  }

  return <main className="dsh-page dsh-settings-page" hidden={!active}>
    <header className="dsh-settings-head">
      <h1>设置</h1>
      {settingsDiagnostics && active && <DiagnosticCheck kind="network" disabled={disabled || isEdited('github_token')} />}
    </header>
    {i18nFollowHost && <PluginLanguage />}
    {reading && <p className="dsh-settings-read" role="status">正在读取设置…</p>}
    {readError && <div className="dsh-settings-read">
      <span role="alert">{readError}</span>
      <button type="button" onClick={() => setReadRevision(value => value + 1)}>重新读取</button>
    </div>}
    {missingDependencies.length > 0 && <div className="dsh-settings-toolbar">
      <div className="dsh-checks" aria-label="依赖状态">{missingDependencies.map(([name]) =>
        <span key={name} data-ready={false}>{dependencies[name] || name} 未安装</span>)}</div>
    </div>}
    <div className="dsh-settings-primary">
      {renderGroup(primaryGroup)}
    </div>
    <details className="dsh-settings-advanced">
      <summary>
        <ChevronRight size={15} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />
        <span className="dsh-settings-advanced-title">高级设置</span>
        <span className="dsh-settings-advanced-note">自定义模型接口与 GitHub 设置</span>
        {hasCustomAdvanced && <span className="dsh-settings-advanced-tag">已自定义</span>}
      </summary>
      <div className="dsh-settings-advanced-body">
        <section className="dsh-settings-models" aria-labelledby={id + '-models'}>
          <h2 id={id + '-models'}>自定义模型接口</h2>
          <p className="dsh-settings-help">默认使用 DSH 模型，可按任务单独配置接口。</p>
          <div className="dsh-settings-grid">{modelGroups.map(renderGroup)}</div>
        </section>
        {renderGroup(githubGroup)}
      </div>
    </details>
    <PluginUpdateCard />
  </main>
}
