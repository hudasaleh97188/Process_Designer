import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Search } from 'lucide-react'
import { modelType, normalize, objectTypes, similarity, type Id } from '@pd/core'
import { arrange, canvas } from '../canvas/ops.ts'
import { ItemIcon } from '../explorer/Explorer.tsx'
import { label, openModel } from '../lib/actions.ts'
import { useTopics, useWs } from '../lib/hooks.ts'
import { prefs, usePrefs } from '../lib/prefs.ts'
import { go } from '../lib/route.ts'
import { ui, useUi } from '../lib/ui.ts'

interface Hit { key: string; name: string; note?: string; icon?: ReactNode; run: () => void; rank: number }
export function Palette() { return useUi(s => s.palette) ? <Open /> : null }
function Open() {
  const ws = useWs(), active = useUi(s => s.active), { locale } = usePrefs(), [q, setQ] = useState(''), [at, setAt] = useState(0), list = useRef<HTMLDivElement>(null)
  const close = () => ui.set({ palette: false })
  const model = ws.repo.as('model', active)
  useTopics(['~status'])
  const workflow = !ws.desktop?.workflowBlocked
  const commands = useMemo<{ name: string; note?: string; run: () => void }[]>(() => [
    { name: 'New model', note: 'Alt+N', run: () => ui.dialog('new-model', {}) }, { name: 'New object', run: () => ui.dialog('new-object', {}) }, { name: 'Import file', run: () => ui.dialog('import', {}) },
    ...(model ? [{ name: 'Arrange model', note: 'Ctrl+Shift+L', run: () => { void arrange(ws, model.id) } }, { name: 'Fit to window', note: 'Ctrl+0', run: () => canvas.current?.fit() }, { name: 'Export or print model', run: () => ui.dialog('export', { modelIds: [model.id] }) }, { name: 'Compare model', run: () => ui.dialog('compare', { a: model.id }) }, ...(workflow ? [{ name: 'Save a version of this model', run: () => ui.dialog('version', { modelId: model.id }) }] : []), { name: 'Show checks', run: () => ui.set({ panel: 'issues' }) }, ...(['epc', 'bpmn'].includes(modelType(model.type).family) ? [{ name: 'Simulate process', run: () => ui.set({ panel: 'simulation' }) }] : [])] : []),
    { name: 'Catalogue of objects', run: () => go(`/d/${ws.id}/catalogue`) }, { name: 'Queries', run: () => go(`/d/${ws.id}/analysis/query`) }, { name: 'Reports', run: () => go(`/d/${ws.id}/analysis/reports`) }, { name: 'Find duplicates', run: () => go(`/d/${ws.id}/analysis/duplicates`) }, { name: 'Check the whole database', run: () => go(`/d/${ws.id}/checks`) }, ...(workflow ? [{ name: 'Versions', run: () => go(`/d/${ws.id}/versions`) }, { name: 'Access rights', run: () => go(`/d/${ws.id}/settings/rights`) }, { name: 'Open portal', run: () => go(`/p/${ws.id}`) }] : []),
    { name: 'Keyboard shortcuts', note: '?', run: () => ui.dialog('shortcuts') }, { name: prefs.get().theme === 'dark' ? 'Light appearance' : 'Dark appearance', run: () => prefs.set({ theme: prefs.get().theme === 'dark' ? 'light' : 'dark' }) },
  ], [ws, active, workflow])
  const hits = useMemo<{ title: string; items: Hit[] }[]>(() => {
    const n = normalize(q), words = n.split(' ').filter(Boolean)
    const rank = (name: string) => { const x = normalize(name); return !words.length ? 9 : x === n ? 0 : x.startsWith(n) ? 1 : words.every(w => x.split(/\s|-/).some(y => y.startsWith(w))) ? 2 : words.every(w => x.includes(w)) ? 3 : n.length > 4 && similarity(x, n) > 0.55 ? 4 : -1 }
    const cmds = commands.map(c => ({ key: c.name, name: c.name, ...(c.note ? { note: c.note } : {}), icon: <ChevronRight size={14} />, run: c.run, rank: rank(c.name) })).filter(h => h.rank >= 0)
    if (!words.length) return [{ title: 'Commands', items: cmds }]
    const path = (id: Id) => ws.repo.groupPath(id).reverse().slice(1).map(label).join(' / ')
    const top = (l: Hit[], k: number) => l.filter(h => h.rank >= 0).sort((a, b) => a.rank - b.rank || a.name.length - b.name.length).slice(0, k)
    const here = model ? top(ws.repo.occsIn(model.id).map(o => { const d = ws.repo.as('obj', o.defId); return { key: o.id, name: label(d), note: objectTypes.get(d?.type ?? '')?.name ?? '', icon: <ItemIcon e={d} />, rank: d && d.type !== 'rule' ? rank(label(d)) : -1, run: () => { ui.select([o.id]); ui.reveal([o.id]) } } }), 6) : []
    const models = top(ws.repo.ofKind('model').map(m => ({ key: m.id, name: label(m), note: path(m.groupId), icon: <ItemIcon e={m} />, rank: rank(label(m)), run: () => openModel(ws, m.id) })), 8)
    const objects = top(ws.repo.ofKind('obj').filter(o => o.type !== 'rule' && !o.restricted).map(o => ({ key: `o${o.id}`, name: label(o), note: objectTypes.get(o.type)?.name ?? '', icon: <ItemIcon e={o} />, rank: rank(label(o)), run: () => { const p = ws.repo.occsOfDef(o.id), m = new Set(p.map(x => x.modelId)); if (m.size === 1) openModel(ws, p[0]!.modelId, p.map(x => x.id)); else if (m.size) ui.dialog('usage', { id: o.id }); else ui.set({ focus: o.id, selection: [] }) } })), 10)
    return [{ title: 'In this model', items: here }, { title: 'Models', items: models }, { title: 'Objects', items: objects }, { title: 'Commands', items: cmds.sort((a, b) => a.rank - b.rank).slice(0, 5) }].filter(g => g.items.length)
  }, [q, commands, locale])
  const flat = hits.flatMap(g => g.items), pick = (h: Hit | undefined) => { if (!h) return; close(); h.run() }
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }) }, [at])
  let i = -1
  return createPortal(
    <div className="palette-back" onPointerDown={e => { if (e.target === e.currentTarget) close() }}>
      <div className="command-palette" role="dialog" aria-label="Search">
        <div className="command-input"><Search size={16} /><input autoFocus role="combobox" aria-expanded="true" aria-label="Search or run a command" placeholder="Search models and objects, or run a command" value={q} onChange={e => { setQ(e.target.value); setAt(0) }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') close(); else if (e.key === 'ArrowDown') setAt(Math.min(flat.length - 1, at + 1)); else if (e.key === 'ArrowUp') setAt(Math.max(0, at - 1)); else if (e.key === 'Enter') pick(flat[at]); else return; e.preventDefault() }} /></div>
        <div ref={list} className="command-list" role="listbox">{hits.map(g => <section key={g.title}><h3>{g.title}</h3>{g.items.map(h => { i++; const n = i; return <button key={h.key} type="button" role="option" aria-selected={n === at} className={n === at ? 'on' : ''} onPointerMove={() => { if (at !== n) setAt(n) }} onClick={() => pick(h)}>{h.icon}<span dir="auto">{h.name}</span>{h.note && <small>{h.note}</small>}</button> })}</section>)}{!flat.length && <p className="muted pad">Nothing matches “{q}”.</p>}</div>
      </div>
    </div>, document.body)
}
