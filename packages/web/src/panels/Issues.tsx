import { useState } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert, Wrench } from 'lucide-react'
import { applyFix, ruleName, rules, type Id, type Issue } from '@pd/core'
import { canvas } from '../canvas/ops.ts'
import { label, openModel } from '../lib/actions.ts'
import { useWs } from '../lib/hooks.ts'
import { ui } from '../lib/ui.ts'
import { toast } from '../ui/toast.tsx'
import { Button, Empty } from '../ui/ui.tsx'

export const SeverityIcon = ({ s, size = 15 }: { s: Issue['severity']; size?: number }) => <span className={`sev ${s}`} aria-label={s}>{s === 'error' ? <CircleAlert size={size} /> : s === 'warning' ? <TriangleAlert size={size} /> : <Info size={size} />}</span>

export function IssueList({ issues, modelId, showModel }: { issues: Issue[]; modelId?: Id; showModel?: boolean }) {
  const ws = useWs(), [open, setOpen] = useState(-1), [limit, setLimit] = useState(200)
  if (!issues.length) return <Empty title="No problems found" icon={<CircleCheck size={24} strokeWidth={1.5} />}>{modelId ? 'The model follows all active rules.' : undefined}</Empty>
  const rank = { error:0, warning:1, info:2 }
  const ordered = [...issues].sort((a,b)=>rank[a.severity]-rank[b.severity])
  const show = (i: Issue) => {
    const at = i.modelId ?? modelId
    if (at && ws.repo.has(at)) { if (at !== ui.get().active) openModel(ws, at, i.ids); else { ui.select(i.ids); ui.reveal(i.ids) } } else if (i.ids[0]) ui.set({ focus: i.ids[0], selection: [] })
  }
  const fix = (i: Issue, n: number) => {
    const f = i.fixes![n]!
    try { const go = () => { const { ops } = applyFix(ws.repo, f, ws.ctx()); if (ops.length) ws.commit(f.label, ops); else toast('Nothing left to fix here') }; if (canvas.current && canvas.current.modelId === i.modelId) canvas.current.glide(go); else go() } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <div className="issue-wrap">
      <ul className="issues">
        {ordered.slice(0, limit).map((i, k) => {
          const locked = ws.lockedBecause(i.modelId ?? i.ids[0]), why = rules.get(i.rule)?.why
          return (
            <li key={`${i.rule}-${i.ids.join()}-${k}`} className={open === k ? 'on' : ''}>
              <button type="button" className="issue" onClick={() => { setOpen(k); show(i) }}><SeverityIcon s={i.severity} /><span>{i.message}</span>{showModel && i.modelId && <small>{label(ws.repo.get(i.modelId))}</small>}</button>
              {i.fixes?.map((f, n) => <Button key={n} small disabled={!!locked} onClick={() => fix(i, n)}><Wrench size={12} />{f.label}</Button>)}
              {open === k && <p className="issue-why"><strong>{ruleName(ws.repo, i.rule)}.</strong> {why} {i.fixes?.length ? 'Use a suggested repair or edit the highlighted items. You can undo repairs.' : 'Edit the highlighted items, then check again.'}</p>}
            </li>)
        })}
      </ul>
      {issues.length > limit && <button className="link pad" onClick={() => setLimit(limit + 400)}>Show more ({issues.length - limit} left)</button>}
    </div>
  )
}
