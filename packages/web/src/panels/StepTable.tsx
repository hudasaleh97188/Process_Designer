import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Plus, Trash2, X } from 'lucide-react'
import { addStep, compareNames, nameOf, normalize, removeStep, renameStep, setStepCell, STEP_COLUMNS, stepsOf, type Id, type Step, type StepColumn } from '@pd/core'
import { arrange } from '../canvas/ops.ts'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import { label } from '../lib/actions.ts'
import { useRepo, useWs } from '../lib/hooks.ts'
import { usePrefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import { Button, IconButton, MenuButton } from '../ui/ui.tsx'

const RULES = { xor: 'Exactly one way', or: 'One or several ways', and: 'All ways at once' } as const
/** The process as a table. Typing here draws the diagram. */
export function StepTable({ modelId }: { modelId: Id }) {
  const ws = useWs(), { locale } = usePrefs(), selection = useUi(s => s.selection), locked = !!ws.lockedBecause(modelId)
  const steps = useRepo([`model:${modelId}`, modelId], () => stepsOf(ws.repo, modelId, locale), [modelId, locale])
  const [fresh, setFresh] = useState<Id | undefined>(), host = useRef<HTMLDivElement>(null)
  const family = ws.repo.need('model', modelId).type
  const add = (kind: 'function' | 'event' | 'rule', after?: Id, branch?: boolean) => {
    const id = ws.run(kind === 'event' ? 'Added event' : kind === 'rule' ? 'Added decision' : 'Added step', d => addStep(d, { modelId, kind, name: '', ...(after ? { after } : {}), ...(branch ? { branch } : {}) }, ws.ctx()))
    if (id) { ui.select([id]); if (kind !== 'rule') setFresh(id) }
  }
  const last = steps.at(-1)
  useEffect(() => { if (selection.length === 1) host.current?.querySelector(`[data-step="${selection[0]}"]`)?.scrollIntoView({ block: 'nearest' }) }, [selection])
  return (
    <div ref={host} className="steps">
      <table className="step-table">
        <thead><tr><th className="no">No.</th><th className="what">Step</th>{STEP_COLUMNS.map(c => <th key={c.id}>{c.label}</th>)}<th>Goes on with</th><th className="acts"><span className="sr">Actions</span></th></tr></thead>
        <tbody>
          {steps.map(s => <Row key={s.occId} s={s} modelId={modelId} on={selection.includes(s.occId)} locked={locked} fresh={fresh === s.occId} onNamed={() => setFresh(undefined)} add={add} />)}
          {!steps.length && <tr><td colSpan={8} className="muted pad">No steps yet. Add the first one below.</td></tr>}
        </tbody>
      </table>
      {!locked && <div className="row pad"><Button onClick={() => add('function', last?.occId)}><Plus size={14} />Step</Button><Button onClick={() => add('event', last?.occId)}><Plus size={14} />Event</Button>{last && <Button onClick={() => add('rule', last.occId)}><Plus size={14} />Decision</Button>}<span className="grow" />{steps.length > 2 && <Button kind="ghost" onClick={() => { ui.select([]); void arrange(ws, modelId) }}>Arrange diagram</Button>}</div>}
      <span className="sr">{family}</span>
    </div>
  )
}
function Row({ s, modelId, on, locked, fresh, onNamed, add }: { s: Step; modelId: Id; on: boolean; locked: boolean; fresh: boolean; onNamed: () => void; add: (k: 'function' | 'event' | 'rule', after?: Id, branch?: boolean) => void }) {
  const ws = useWs(), occ = ws.repo.as('occ', s.occId)
  if (!occ) return null
  return (
    <tr data-step={s.occId} className={`${s.kind} ${on ? 'on' : ''}`} onClick={e => { if (!(e.target as Element).closest('button,input')) { ui.select([s.occId]); ui.reveal([s.occId]) } }}>
      <td className="no">{s.no}</td>
      <td className="what"><div style={{ paddingInlineStart: s.indent * 18 }}><SymbolThumb symbol={occ.symbol} w={26} h={16} />{s.kind === 'rule' ? <em>{RULES[s.rule ?? 'xor']}</em> : <NameCell value={s.name} disabled={locked} auto={fresh} placeholder={s.kind === 'event' ? 'What has happened?' : 'What is done?'} onSave={(name, next) => { if (name !== s.name) ws.run(`Renamed to “${name}”`, d => { renameStep(d, { occId: s.occId, name }, ws.ctx()); return true }); onNamed(); if (next) add('function', s.occId) }} />}</div></td>
      {STEP_COLUMNS.map(c => <td key={c.id}>{s.kind === 'function' && <Cell step={s} column={c.id} types={c.types} locked={locked} modelId={modelId} />}</td>)}
      <td className="next">{s.next.map(n => <span key={n.occId}><ArrowRight size={11} />{n.no}{n.probability !== undefined && ` (${n.probability} %)`}</span>)}{!s.next.length && <span className="muted">End</span>}</td>
      <td className="acts">{!locked && <><MenuButton className="icon-btn" label="Add after this" align="end" items={[{ label: 'Step', run: () => add('function', s.occId) }, { label: 'Event', run: () => add('event', s.occId) }, { label: 'Decision', run: () => add('rule', s.occId) }, ...(s.kind === 'rule' ? ['line' as const, { label: 'Another way: step', run: () => add('function', s.occId, true) }, { label: 'Another way: event', run: () => add('event', s.occId, true) }] : [])]}><Plus size={14} /></MenuButton><IconButton label="Remove step" onClick={() => { ws.run('Removed step', d => { removeStep(d, { occId: s.occId }); return true }); ui.select([]) }}><Trash2 size={13} /></IconButton></>}</td>
    </tr>
  )
}
function NameCell({ value, onSave, disabled, placeholder, auto }: { value: string; onSave: (v: string, next?: boolean) => void; disabled: boolean; placeholder: string; auto: boolean }) {
  const [t, setT] = useState(value), entered = useRef(false)
  useEffect(() => setT(value), [value])
  return <input dir="auto" aria-label="Name" className="cell-input" autoFocus={auto} value={t} disabled={disabled} placeholder={placeholder} onChange={e => setT(e.target.value)} onBlur={() => { const n = entered.current; entered.current = false; onSave(t.trim(), n) }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { entered.current = !!t.trim(); e.currentTarget.blur() } if (e.key === 'Escape') { setT(value); requestAnimationFrame(() => (e.target as HTMLElement).blur()) } }} />
}
function Cell({ step, column, types, locked, modelId }: { step: Step; column: StepColumn; types: readonly string[]; locked: boolean; modelId: Id }) {
  const ws = useWs(), { locale } = usePrefs(), list = step.cells[column], [adding, setAdding] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0)
  const hits = useMemo(() => { if (!adding) return []; const n = normalize(q); return types.flatMap(t => ws.repo.objsOfType(t)).filter(o => !o.restricted && !list.some(x => x.defId === o.id)).map(o => nameOf(o, locale)).filter(x => x && normalize(x).includes(n)).sort((a, b) => Number(!normalize(a).startsWith(n)) - Number(!normalize(b).startsWith(n)) || compareNames(a, b)).filter((x, i, l) => l.indexOf(x) === i).slice(0, 7) }, [q, adding])
  const save = (names: string[]) => ws.run('Changed step details', d => { setStepCell(d, { occId: step.occId, column, names }, ws.ctx()); return true })
  const put = (name: string) => { if (name.trim()) save([...list.map(x => x.name), name.trim()]); setQ(''); setAt(0) }
  return (
    <div className="step-cell">
      {list.map(x => <span key={x.defId} className="chip"><button type="button" dir="auto" onClick={() => { const o = ws.repo.occsOfDef(x.defId).find(y => y.modelId === modelId); if (o) { ui.select([o.id]); ui.reveal([o.id]) } else ui.set({ focus: x.defId, selection: [] }) }}>{x.name || label(ws.repo.get(x.defId))}</button>{!locked && <button type="button" aria-label={`Remove ${x.name}`} onClick={() => save(list.filter(y => y !== x).map(y => y.name))}><X size={11} /></button>}</span>)}
      {!locked && (adding ? <span className="cell-add"><input autoFocus dir="auto" aria-label="Add" value={q} onChange={e => { setQ(e.target.value); setAt(0) }} onBlur={() => { put(q); setAdding(false) }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); if (!q.trim()) setAdding(false); else put(hits[at] && normalize(hits[at]!).startsWith(normalize(q)) ? hits[at]! : q) } if (e.key === 'Escape') { setQ(''); setAdding(false) } if (e.key === 'ArrowDown') setAt(Math.min(hits.length - 1, at + 1)); if (e.key === 'ArrowUp') setAt(Math.max(0, at - 1)) }} />
        {hits.length > 0 && <span className="cell-suggest">{hits.map((h, i) => <button key={h} type="button" className={i === at ? 'on' : ''} onMouseDown={e => e.preventDefault()} onClick={() => put(h)}>{h}</button>)}</span>}</span>
        : <IconButton label="Add" tip={false} className="add" onClick={() => setAdding(true)}><Plus size={12} /></IconButton>)}
    </div>
  )
}
