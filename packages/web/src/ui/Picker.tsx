import { useMemo, useState, type ReactNode } from 'react'
import { compareNames, normalize, objectTypes, type Id, type ObjEntity } from '@pd/core'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import { label } from '../lib/actions.ts'
import { useWs } from '../lib/hooks.ts'

export interface Choice { id: string; name: string; note?: string; icon?: ReactNode }
/** Search field with a list of matches. */
export function Picker({ choices, onPick, placeholder, onCreate, autoFocus, empty = 'Nothing matches', limit = 40, label: aria }: { choices: Choice[]; onPick: (id: string) => void; placeholder?: string; onCreate?: { label: (q: string) => string; run: (q: string) => void } | undefined; autoFocus?: boolean; empty?: string; limit?: number; label?: string }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0)
  const words = normalize(q).split(' ')
  const hits = useMemo(() => choices.filter(c => { const n = normalize(`${c.name} ${c.note ?? ''}`); return words.every(w => n.includes(w)) }).slice(0, limit), [choices, q])
  const exact = hits.some(h => normalize(h.name) === normalize(q))
  const n = hits.length + (onCreate && q.trim() && !exact ? 1 : 0)
  const pick = (i: number) => { const h = hits[i]; if (h) onPick(h.id); else if (onCreate && q.trim()) onCreate.run(q.trim()); setQ(''); setAt(0) }
  return (
    <div className="picker">
      <input role="combobox" aria-expanded="true" aria-label={aria ?? placeholder ?? 'Search'} placeholder={placeholder ?? 'Search'} autoFocus={autoFocus} value={q} onChange={e => { setQ(e.target.value); setAt(0) }} onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(n - 1, at + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(0, at - 1)) } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (n) pick(at) } }} />
      <div className="picker-list" role="listbox">
        {hits.map((h, i) => <button key={h.id} type="button" role="option" aria-selected={i === at} className={i === at ? 'on' : ''} onMouseDown={e => e.preventDefault()} onClick={() => pick(i)}>{h.icon}<span dir="auto">{h.name}</span>{h.note && <small>{h.note}</small>}</button>)}
        {n > hits.length && <button type="button" role="option" aria-selected={at === hits.length} className={at === hits.length ? 'on' : ''} onMouseDown={e => e.preventDefault()} onClick={() => pick(hits.length)}><span>{onCreate!.label(q.trim())}</span></button>}
        {!n && <p className="muted">{empty}</p>}
      </div>
    </div>
  )
}
export function useObjectChoices(types: string[] | undefined, except: Id[] = []): Choice[] {
  const ws = useWs()
  return useMemo(() => ws.repo.ofKind('obj').filter((o: ObjEntity) => !o.restricted && o.type !== 'rule' && !except.includes(o.id) && (!types || types.includes(o.type))).map(o => ({ id: o.id, name: label(o), note: objectTypes.get(o.type)?.name ?? '', icon: <SymbolThumb symbol={o.symbol ?? objectTypes.get(o.type)?.symbols[0] ?? 'generic'} w={22} h={14} /> })).sort((a, b) => compareNames(a.name, b.name)), [ws, ws.repo.revision, types?.join(), except.join()])
}
