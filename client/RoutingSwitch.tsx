import { useId } from 'react'
import { Info, Sparkles } from 'lucide-react'

export function RoutingSwitch({ enabled, disabled = false, onToggle }: {
  enabled: boolean, disabled?: boolean, onToggle: () => void
}) {
  const tipId = useId()
  return <div className="dsh-routing-control" data-enabled={enabled ? 'true' : 'false'}>
    <button type="button" role="switch" aria-checked={enabled} aria-describedby={tipId}
      className="dsh-routing-switch" disabled={disabled} onClick={onToggle}>
      <Sparkles size={15} strokeWidth={1.8} aria-hidden="true" />
      <span className="dsh-routing-label">路由</span>
      <span className="dsh-routing-track" aria-hidden="true"><span className="dsh-routing-thumb" /></span>
    </button>
    <span className="dsh-routing-info-wrap">
      <button type="button" className="dsh-routing-info" aria-label="关于技能路由" aria-describedby={tipId}>
        <Info size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <span id={tipId} role="tooltip" className="dsh-routing-tooltip">
        <strong>技能路由</strong>
        <span>开启后，SkillNet 会根据对话中的任务推荐或加载技能。关闭后，仍可手动选择技能。</span>
      </span>
    </span>
  </div>
}
