import { InjectionDetails } from './InjectionDetails'
import type { FindingLocation } from './InjectionDetails'
import { useFeatures } from './features'
import { EvaluationLevel } from './WorkbenchPolish'

export function EvaluationReport({ task, onLocate }: { task: any, onLocate?: (location: FindingLocation) => void }) {
  const scan = task.result?.prompt_injection_scan
  const { injectionDetails } = useFeatures()
  return <div className="dsh-evaluation-report" aria-label="技能评估结果">
    {task.resultError && <p role="alert">{task.resultError}</p>}
    {task.versionStatus === 'historical' && <p className="dsh-evaluation-stale" role="status">此报告对应技能包的较早版本。</p>}
    {injectionDetails ? <InjectionDetails scan={scan} onLocate={onLocate} /> : <>
      {scan?.count > 0 && <p role="status" className="dsh-evaluation-warning">发现 {scan.count} 处疑似提示注入。</p>}
    </>}
    {task.result && Object.entries({ safety: '安全性', completeness: '完整性', executability: '可执行性', cost_awareness: '成本意识', maintainability: '可维护性' }).map(([key, label]) => <section key={key}><h3>{label} <EvaluationLevel value={task.result[key]} /></h3><p translate="no">{task.result[key]?.reason}</p></section>)}
  </div>
}
