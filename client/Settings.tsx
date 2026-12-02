import { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, Bot, Braces, Check, ChevronRight, ExternalLink, Globe, Layers, Route } from 'lucide-react'
import { api } from './api'
import { resetCatalog } from './Catalog'
import { Select } from './Select'
import { useFeatures } from './features'
import { DiagnosticCheck } from './SettingsDiagnostics'
import { PluginUpdateCard } from './PluginUpdate'
import { upstreamGitHub } from './WorkbenchPolish'
import { embeddingPresets, matchSavedPreset, sameEmbeddingOrigin, settingsUpdated } from './embeddingPresets'
import type { EmbeddingPreset } from './embeddingPresets'

type SettingField = readonly [key: string, label: string, secret?: true]
type SettingGroup = readonly [label: string, fields: readonly SettingField[]]
const primaryGroup: SettingGroup = ['向量模型', [['embedding_base_url', '接口地址'], ['embedding_model', '模型名称'], ['embedding_api_key', 'API 密钥', true]]]
const advancedGroups: readonly SettingGroup[] = [
  ['独立模型 API', [['base_url', 'OpenAI 兼容接口地址'], ['model', '模型名称'], ['api_key', 'API 密钥', true]]],
  ['独立路由 API', [['explorer_base_url', 'DeepSeek Messages 接口地址'], ['explorer_model', '模型名称'], ['explorer_api_key', 'API 密钥', true]]],
  ['GitHub 与目录服务', [['github_token', 'GitHub 访问令牌', true], ['github_mirror', 'GitHub 下载镜像'], ['skillnet_api_url', 'SkillNet 目录服务地址']]],
]
const advancedKeys = [...advancedGroups.flatMap(([, items]) => items.map(([key]) => key)), 'json_mode']
const groupIcons: Record<string, typeof Layers> = {
  '向量模型': Layers,
  '独立模型 API': Bot,
  '独立路由 API': Route,
  'GitHub 与目录服务': Globe,
}
const requiredDependencies = new Set(['graph', 'dsh'])
const dependencies: Record<string, string> = { graph: '图谱组件', dsh: 'DSH 探索器' }
type Fields = Record<string, { value: string | boolean | null, source: string }>
type SettingsData = { fields: Fields, checks: { dependencies: Record<string, boolean> } }
type Feedback = { error?: boolean, text: string }

export function Settings({ active, onCatalogChanged }: { active: boolean, onCatalogChanged: () => void }) {
  const { settingsDiagnostics, workbenchPolish } = useFeatures()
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
      if (updated.fields.skillnet_api_url?.value !== settings.fields.skillnet_api_url?.value) {
        resetCatalog()
        onCatalogChanged()
      }
      setSettings(updated)
      resetFields(keys)
      setFeedback(previous => ({ ...previous, [group]: { text: '已保存。' } }))
      window.dispatchEvent(new CustomEvent(settingsUpdated))
    } catch (error: any) { setFeedback(previous => ({ ...previous, [group]: { error: true, text: error.message } })) }
    finally { saving.current = false; setSavingGroup(null) }
  }

  function savedValue(key: string, secret = false) {
    const field = settings?.fields[key]
    if (secret || (key === 'skillnet_api_url' && field?.source === 'default')) return ''
    return String(field?.value ?? (key === 'json_mode' ? 'auto' : ''))
  }

  const setValue = (group: string, key: string, value: string, secret = false) => {
    setValues(previous => {
      const next = { ...previous }
      const saved = savedValue(key, secret)
      if (key === 'embedding_base_url' && !sameEmbeddingOrigin(previous[key] ?? saved, value)) delete next.embedding_api_key
      if (value === saved) delete next[key]
      else next[key] = value
      return next
    })
    setFeedback(previous => ({ ...previous, [group]: undefined }))
  }
  function fillPreset(preset: EmbeddingPreset) {
    setValue(primaryGroup[0], 'embedding_base_url', preset.baseUrl)
    setValue(primaryGroup[0], 'embedding_model', preset.model)
  }
  const currentEmbeddingUrl = values.embedding_base_url ?? String(settings?.fields.embedding_base_url?.value ?? '')
  const currentEmbeddingModel = values.embedding_model ?? String(settings?.fields.embedding_model?.value ?? '')
  const activeEmbeddingPreset = matchSavedPreset(currentEmbeddingUrl, currentEmbeddingModel)
  const siliconFlowPreset = embeddingPresets[0]
  const missingDependencies = settings
    ? Object.entries(settings.checks.dependencies).filter(([name, found]) => requiredDependencies.has(name) && !found)
    : []
  const hasCustomAdvanced = Boolean(settings && advancedKeys.some(key => {
    const field = settings.fields[key]
    if (!field || field.source === 'default') return false
    if (key === 'json_mode') return field.value && field.value !== 'auto'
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

  const renderGroup = ([label, items]: SettingGroup, wide = false) => {
    const Icon = groupIcons[label] || Layers
    const isPrimary = label === '向量模型'
    const keys = items.map(([key]) => key)
    return <section className={`dsh-card${wide ? ' is-wide' : ''}`} key={label}>
      <header>
        <div className="dsh-settings-card-title">
          <span className="dsh-settings-card-icon" data-primary={isPrimary ? 'true' : undefined} aria-hidden="true">
            <Icon size={15} strokeWidth={1.85} />
          </span>
          <h2>{label}</h2>
        </div>
        {settingsDiagnostics && active && (label === '独立模型 API' || isPrimary) && <DiagnosticCheck kind={isPrimary ? 'embedding' : 'llm'} disabled={disabled || keys.some(isEdited)} compact />}
      </header>
      {isPrimary && <p className="dsh-settings-help">构建技能关系图需要配置向量模型。</p>}
      {renderEditor(label, keys, <>
        {isPrimary && <div className="dsh-settings-preset-row">
          <div className="dsh-settings-presets" role="group" aria-label="向量服务预设">
            {embeddingPresets.filter(preset => preset.id !== 'custom').map(preset => <button type="button" key={preset.id}
              aria-pressed={activeEmbeddingPreset === preset.id}
              disabled={disabled} onClick={() => fillPreset(preset)}>
              <span>{preset.label}</span>
              {preset.badge && <small data-kind={preset.id}>{preset.badge}</small>}
            </button>)}
          </div>
          {(activeEmbeddingPreset === null || activeEmbeddingPreset === 'siliconflow') && <a className="dsh-settings-preset-link"
            href={siliconFlowPreset.consoleUrl} target="_blank" rel="noreferrer">打开硅基流动控制台<ExternalLink size={12} strokeWidth={1.9} aria-hidden="true" /></a>}
        </div>}
        <div className={wide ? 'dsh-settings-fields-grid' : 'dsh-settings-fields-stack'}>
          {items.map(([key, name, secret]) => {
            const fieldId = id + '-' + key
            const field = settings?.fields[key]
            const configured = secret && field?.value === true
            const clearing = clearSecrets.includes(key)
            const originChanged = key === 'embedding_api_key' && !!values.embedding_base_url &&
              !sameEmbeddingOrigin(String(settings?.fields.embedding_base_url?.value ?? ''), values.embedding_base_url)
            const placeholder = originChanged ? '输入新服务的 API 密钥' : configured ? '留空以保留现有值' : key === 'skillnet_api_url' ? '留空使用默认目录服务' : undefined
            return <div className={`dsh-settings-field${wide && secret && label === '向量模型' ? ' is-full' : ''}`} key={key}>
              <label htmlFor={fieldId}>{name}</label>
              <input id={fieldId} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
                disabled={disabled || clearing} value={values[key] ?? savedValue(key, secret)}
                placeholder={placeholder} onChange={event => setValue(label, key, event.target.value, secret)} />
              {key === 'github_mirror' && <small>匿名下载失败时，使用此镜像重试。</small>}
              {configured && <label className="dsh-clear"><input type="checkbox" disabled={disabled} checked={clearing}
                onChange={event => {
                  const checked = event.currentTarget.checked
                  setFeedback(previous => ({ ...previous, [label]: undefined }))
                  setClearSecrets(previous => checked ? [...previous, key] : previous.filter(item => item !== key))
                }} />清除已保存的密钥</label>}
            </div>
          })}
        </div>
      </>)}
    </section>
  }

  return <main className="dsh-page dsh-settings-page" hidden={!active}>
    <header className="dsh-settings-head">
      <div>
        <h1>设置</h1>
        <p>SkillNet 默认使用 DSH 提供的模型。</p>
      </div>
      {settingsDiagnostics && active && <DiagnosticCheck kind="network" disabled={disabled || isEdited('github_token') || isEdited('skillnet_api_url')} />}
    </header>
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
      {renderGroup(primaryGroup, true)}
    </div>
    <details className="dsh-settings-advanced">
      <summary>
        <ChevronRight size={15} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />
        <span className="dsh-settings-advanced-title">高级设置</span>
        <span className="dsh-settings-advanced-note">独立模型接口、下载镜像与结构化输出</span>
        {hasCustomAdvanced && <span className="dsh-settings-advanced-tag">已自定义</span>}
      </summary>
      <div className="dsh-settings-advanced-body">
        <div className="dsh-settings-grid">
          {advancedGroups.map((group, index) => renderGroup(group, index === advancedGroups.length - 1))}
        </div>
        <div className="dsh-settings-protocol">
          {renderEditor('结构化输出', ['json_mode'], <label><span className="dsh-settings-protocol-label"><Braces size={14} strokeWidth={1.85} aria-hidden="true" />结构化输出</span><Select aria-label="结构化输出" disabled={disabled} value={values.json_mode ?? savedValue('json_mode')} onValueChange={value => setValue('结构化输出', 'json_mode', value)}>
            <option value="auto">自动</option><option value="on">严格 JSON Schema</option><option value="off">关闭</option>
          </Select></label>)}
        </div>
      </div>
    </details>
    <PluginUpdateCard />
    {workbenchPolish && <p className="dsh-settings-source"><a href={upstreamGitHub} target="_blank" rel="noreferrer">SkillNet GitHub</a></p>}
  </main>
}
