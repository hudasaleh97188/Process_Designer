import { useEffect, useMemo, useState } from 'react'
import { Play } from 'lucide-react'
import { formatDuration, simulate, type SimulationResult, type Id } from '@pd/core'
import { plural, useWs } from '../lib/hooks.ts'
import { prefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import { toast } from '../ui/toast.tsx'
import { Button, Segmented } from '../ui/ui.tsx'
import { Histogram } from '../ui/charts.tsx'

type Colour = 'queue' | 'time' | 'cost' | 'runs'
const time = (m: number) => formatDuration(m >= 600 ? Math.round(m / 30) * 30 : m >= 10 ? Math.round(m) : Math.round(m * 10) / 10)
const money = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: n < 100 ? 2 : 0 })

export function Simulation({ modelId }: { modelId: Id }) {
  const ws = useWs(), heat = useUi(s => s.heat)
  const [o, setO] = useState({ casesPerDay: 20, days: 20, hoursPerDay: 8, seed: 1 }), [staff, setStaff] = useState<Record<Id, number>>({})
  const [r, setR] = useState<SimulationResult | undefined>(heat?.modelId === modelId ? heat.result : undefined), [before, setBefore] = useState<SimulationResult | undefined>(), [colour, setColour] = useState<Colour>('queue')
  const run = () => { try { const n = simulate(ws.repo, modelId, { ...o, staff }, prefs.get().locale); setBefore(r); setR(n) } catch (e) { toast((e as Error).message, 'error') } }
  const values = useMemo(() => {
    if (!r) return undefined
    const v = (s: SimulationResult['steps'][number]) => (colour === 'queue' ? s.queue : colour === 'time' ? s.work + s.delay : colour === 'cost' ? s.cost * s.runs : s.runs), max = Math.max(...r.steps.map(v), 0)
    return new Map(r.steps.map(s => [s.occId, { t: max ? v(s) / max : 0, text: colour === 'runs' ? `${s.runs}×` : colour === 'cost' ? money(v(s)) : time(v(s)) }] as const).filter(([, x]) => x.t > 0))
  }, [r, colour])
  useEffect(() => { ui.set({ heat: r && values ? { modelId, values, result: r } : undefined }) }, [r, values, modelId])
  const num = (k: keyof typeof o, label: string, max: number) => <label>{label}<input type="number" min={1} max={max} value={o[k]} onChange={e => setO({ ...o, [k]: Math.max(1, Math.min(max, Number(e.target.value) || 1)) })} /></label>
  const delta = (now: number, then: number | undefined, fmt: (n: number) => string) => { if (then === undefined || !before) return null; const d = now - then; return Math.abs(d) < Math.max(0.05, Math.abs(then) * 0.005) ? <small>as before</small> : <small className={d < 0 ? 'good' : ''}>{d < 0 ? '−' : '+'}{fmt(Math.abs(d))} than before</small> }
  return (
    <div className="sim">
      <form className="sim-form" onSubmit={e => { e.preventDefault(); run() }}>{num('casesPerDay', 'Cases a day', 5000)}{num('days', 'Working days', 250)}{num('hoursPerDay', 'Hours a day', 24)}<Button type="submit" kind="primary"><Play size={13} />{r ? 'Run again' : 'Run'}</Button>
        {r && <span className="sim-colour">Colour by <Segmented label="Colour the model by" value={colour} onChange={setColour} options={[{ id: 'queue', label: 'Waiting' }, { id: 'time', label: 'Time' }, { id: 'cost', label: 'Cost' }, { id: 'runs', label: 'Runs' }]} /></span>}</form>
      {!r ? <p className="muted">Plays the process with random arrivals and shows how long cases take, what they cost and where they wait. Processing times come from the functions, shares from the connections, and people from the roles.</p> : <>
        <div className="tiles">
          <div className="tile"><span>Typical time per case</span><strong>{time(r.cycle.median)}</strong>{delta(r.cycle.median, before?.cycle.median, time)}</div>
          <div className="tile"><span>9 of 10 cases within</span><strong>{time(r.cycle.p90)}</strong>{delta(r.cycle.p90, before?.cycle.p90, time)}</div>
          <div className="tile"><span>Work per case</span><strong>{time(r.workPerCase)}</strong>{delta(r.workPerCase, before?.workPerCase, time)}</div>
          <div className="tile"><span>Cost per case</span><strong>{money(r.costPerCase)}</strong>{delta(r.costPerCase, before?.costPerCase, money)}</div>
          <div className="tile"><span>Finished</span><strong>{r.completed.toLocaleString('en-US')} <em>of {r.started.toLocaleString('en-US')}</em></strong>{r.inProgress > 0 && <small>{plural(r.inProgress, 'case')} still open</small>}</div>
        </div>
        {r.notes.length > 0 && <ul className="notice">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        <div className="sim-cols">
          <section><h3>Time per case</h3><Histogram bins={r.histogram} format={time} unit="case" /></section>
          <section><h3>People</h3><table className="table"><thead><tr><th>Role</th><th className="num">People</th><th>Busy</th><th className="num">Waiting cases</th></tr></thead><tbody>
            {r.resources.map(x => { const u = Math.min(1, x.utilisation), level = u > 0.95 ? 'critical' : u > 0.85 ? 'warning' : 'ok'; return <tr key={x.id}><td>{x.name}</td><td className="num"><input type="number" min={1} max={999} aria-label={`People: ${x.name}`} value={staff[x.id] ?? x.capacity} onChange={e => setStaff({ ...staff, [x.id]: Math.max(1, Number(e.target.value) || 1) })} /></td><td><span className="meter" role="img" aria-label={`${Math.round(u * 100)} percent busy`}><i className={level} style={{ width: `${u * 100}%` }} /></span><span className="tab">{Math.round(u * 100)}%{level === 'critical' ? ' · overloaded' : level === 'warning' ? ' · tight' : ''}</span></td><td className="num">{x.avgQueue.toFixed(1)}</td></tr> })}
            {!r.resources.length && <tr><td colSpan={4} className="muted">No step has a role or unit that carries it out.</td></tr>}</tbody></table><p className="muted">Change the number of people and run again.</p></section>
          <section><h3>Longest waits</h3><table className="table"><thead><tr><th>Step</th><th className="num">Runs</th><th className="num">Work</th><th className="num">Waiting</th><th className="num">Cost</th></tr></thead><tbody>{[...r.steps].sort((a, b) => b.queue - a.queue || b.work - a.work).slice(0, 12).map(s => <tr key={s.occId} className="click" onClick={() => { ui.select([s.occId]); ui.reveal([s.occId]) }}><td>{s.name}</td><td className="num">{s.runs}</td><td className="num">{time(s.work)}</td><td className="num">{time(s.queue + s.delay)}</td><td className="num">{money(s.cost)}</td></tr>)}</tbody></table></section>
        </div></>}
    </div>
  )
}
