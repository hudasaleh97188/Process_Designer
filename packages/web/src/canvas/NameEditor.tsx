import { lower } from '@pd/core'
import { useMemo, useState, useRef } from 'react'
import { nameOf, normalize, objectTypes, setAttribute, showDefinition, symbolOf, type Id } from '@pd/core'
import { label } from '../lib/actions.ts'
import { useWs } from '../lib/hooks.ts'
import { prefs } from '../lib/prefs.ts'

/** Names an object in place. Offers objects of the same type that exist already, so that they are used again. */
export function NameEditor({ occId, box, scale, seed, onDone }: { occId: Id; box: { x: number; y: number; w: number; h: number }; scale: number; seed?: string | undefined; onDone: (next?: 'append') => void }) {
  const ws = useWs(), locale = prefs.get().locale
  const occ = ws.repo.need('occ', occId), def = ws.repo.need('obj', occ.defId), sym = symbolOf(occ.symbol)
  const [text, setText] = useState(seed ?? nameOf(def, locale)), [at, setAt] = useState(-1)
  const uses = ws.repo.occsOfDef(def.id).length
  const reuse = def.type !== 'rule' && def.type !== 'annotation'
  const hits = useMemo(() => {
    const q = normalize(text)
    if (!reuse || q.length < 2) return []
    const words = q.split(' ')
    return ws.repo.objsOfType(def.type).filter(o => o.id !== def.id && !o.restricted).map(o => ({ o, n: normalize(nameOf(o, locale)) })).filter(x => x.n && words.every(w => x.n.includes(w)))
      .map(x => ({ ...x, rank: x.n === q ? 0 : x.n.startsWith(q) ? 1 : 2 })).sort((a, b) => a.rank - b.rank || a.n.length - b.n.length).slice(0, 6)
  }, [text])
  const same = hits[0]?.rank === 0 && !nameOf(def)
  const active = at === -1 && same ? 0 : at
  // Moving the focus away ends editing a second time; only the first counts.
  const ended = useRef(false)
  const cancel = () => { if (!ended.current) { ended.current = true; onDone() } }
  const finish = (next?: 'append', choose = active) => {
    if (ended.current) return
    ended.current = true
    const hit = hits[choose]
    if (hit) ws.run(`Used “${label(hit.o)}”`, d => { showDefinition(d, { occId, defId: hit.o.id }); return true })
    else if (text.trim() !== nameOf(def, locale)) ws.run(`Renamed to “${text.trim()}”`, d => { setAttribute(d, { id: def.id, attr: 'name', value: text.trim().replace(/\s*\n\s*/g, ' ') || null }, ws.ctx()); return true })
    onDone(next)
  }
  const w = Math.max(sym.labelBelow ? 170 : 130, box.w), size = Math.max(11, Math.min(20, 12 * scale))
  return (
    <div className="name-editor" style={{ left: box.x + box.w / 2 - w / 2, top: sym.labelBelow ? box.y + box.h + 2 : box.y, width: w }} onPointerDown={e => e.stopPropagation()}>
      <textarea autoFocus dir="auto" value={text} placeholder={objectTypes.get(def.type)?.name} aria-label="Name" style={{ minHeight: sym.labelBelow ? 26 : Math.max(26, box.h), fontSize: size }} onFocus={e => { if (seed === undefined) e.target.select(); else e.target.setSelectionRange(9999, 9999) }}
        onChange={e => { setText(e.target.value); setAt(-1) }} onBlur={() => finish(undefined)} onKeyDown={e => {
          e.stopPropagation()
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish() } else if (e.key === 'Tab') { e.preventDefault(); finish('append') }
          else if (e.key === 'Escape') { e.preventDefault(); cancel() } else if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setAt(Math.min(hits.length - 1, active + 1)) } else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setAt(Math.max(-2, active - 1)) }
        }} />
      {(hits.length > 0 || uses > 1 || !text) && (
        <div className="suggest" onMouseDown={e => e.preventDefault()}>
          {hits.length > 0 && <div className="suggest-head">Use an existing {lower(objectTypes.get(def.type)?.name ?? 'object')}</div>}
          {hits.map((h, i) => <button key={h.o.id} type="button" className={i === active ? 'on' : ''} onClick={() => finish(undefined, i)}><span dir="auto">{label(h.o)}</span><small>{ws.repo.occsOfDef(h.o.id).length || 'not'} used</small></button>)}
          {same && <button type="button" className={active === -2 ? 'on' : ''} onClick={() => finish(undefined, -2)}><span>Create a separate one with this name</span></button>}
          {uses > 1 && <div className="suggest-note">Renames it in all {uses} places · {[...new Set(ws.repo.occsOfDef(def.id).map(o=>label(ws.repo.get(o.modelId))))].slice(0,3).join(", ")}</div>}
          {!text && !hits.length && objectTypes.get(def.type)?.naming && <div className="suggest-note">{objectTypes.get(def.type)!.naming}</div>}
        </div>
      )}
    </div>
  )
}
