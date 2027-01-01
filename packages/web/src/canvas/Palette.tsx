import { useState } from 'react'
import { Image, PanelLeftClose, Puzzle, Search, Square, StickyNote, Trash2, Type } from 'lucide-react'
import { allowedSymbols, modelType, normalize, objectTypes, type FragmentData, type Id, type SymbolDef } from '@pd/core'
import { useModel, useRepo, useWs } from '../lib/hooks.ts'
import { prefs, usePrefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import { IconButton } from '../ui/ui.tsx'
import { pickImage } from './menus.tsx'
import { activeFilter, canvas } from './ops.ts'
import { SymbolThumb } from './Thumb.tsx'

export function Palette({ modelId }: { modelId: Id }) {
  const ws = useWs(), model = useModel(modelId), { paletteNames, simple } = usePrefs(), placing = useUi(s => s.placing)
  const [q, setQ] = useState('')
  const fragments = useRepo(['kind:config'], () => ws.repo.configs('fragment'))
  if (!model) return null
  const mt = modelType(model.type), locked = ws.lockedBecause(modelId), n = normalize(q)
  const list = allowedSymbols(model.type, activeFilter(ws)).filter(s => !n || normalize(`${s.name} ${objectTypes.get(s.type)?.name}`).includes(n))
  const sections: [string, SymbolDef[]][] = [['', list.filter(s => mt.structural.includes(s.type) || s.container)], ['Details', list.filter(s => !mt.structural.includes(s.type) && !s.container)]]
  const frags = fragments.filter(f => (f.data as FragmentData).modelType === model.type && (!n || normalize(f.name).includes(n)))
  const symbol = (s: SymbolDef) => (
    <button key={s.id} type="button" disabled={!!locked} className={`palette-item ${placing?.symbol === s.id ? 'on' : ''}`} {...(paletteNames ? {} : { 'data-tip': s.name })} aria-label={s.name} draggable onDragStart={e => { e.dataTransfer.setData('application/x-pd-symbol', s.id); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => ui.set({ placing: placing?.symbol === s.id ? undefined : { symbol: s.id }, editing: undefined })}>
      <SymbolThumb symbol={s.id} w={paletteNames ? 34 : 38} h={24} template={model.template} />{paletteNames && <span>{s.name}</span>}
    </button>
  )
  return (
    <div className={`palette ${paletteNames ? 'wide' : ''}`} aria-label="Symbols">
      <div className="palette-head">{paletteNames && <div className="search"><Search size={13} /><input aria-label="Find a symbol" placeholder="Symbols" value={q} onChange={e => setQ(e.target.value)} /></div>}<IconButton label={paletteNames ? 'Symbols only' : 'Show names'} onClick={() => { prefs.set({ paletteNames: !paletteNames }); setQ('') }}><PanelLeftClose size={15} style={paletteNames ? {} : { transform: 'scaleX(-1)' }} /></IconButton></div>
      <div className="palette-scroll">
        {sections.filter(([title])=>!simple || !title || n || !sections[0]![1].length).map(([title, l]) => l.length > 0 && <section key={title}>{title && <h3>{title}</h3>}<div className="palette-grid">{l.map(symbol)}</div></section>)}
        {!simple && !n && <section><h3>Drawing</h3><div className="palette-grid">{([['text', 'Text', Type], ['note', 'Note', StickyNote], ['rect', 'Rectangle', Square]] as const).map(([shape, name, I]) => <button key={shape} type="button" disabled={!!locked} className={`palette-item ${placing?.shape === shape ? 'on' : ''}`} aria-label={name} {...(paletteNames ? {} : { 'data-tip': name })} onClick={() => ui.set({ placing: placing?.shape === shape ? undefined : { symbol: '', shape } })}><i className="palette-icon"><I size={16} strokeWidth={1.6} /></i>{paletteNames && <span>{name}</span>}</button>)}
          <button type="button" disabled={!!locked} className="palette-item" aria-label="Picture" {...(paletteNames ? {} : { 'data-tip': 'Picture' })} onClick={() => pickImage(ws, modelId, canvas.current?.center() ?? { x: 0, y: 0 })}><i className="palette-icon"><Image size={16} strokeWidth={1.6} /></i>{paletteNames && <span>Picture</span>}</button></div></section>}
        {!simple && frags.length > 0 && <section><h3>Fragments</h3><div className="palette-grid">{frags.map(f => <div key={f.id} className="palette-frag"><button type="button" disabled={!!locked} className={`palette-item ${placing?.fragment === f.id ? 'on' : ''}`} aria-label={f.name} {...(paletteNames ? {} : { 'data-tip': f.name })} draggable onDragStart={e => e.dataTransfer.setData('application/x-pd-fragment', f.id)} onClick={() => ui.set({ placing: { symbol: '', fragment: f.id } })}><i className="palette-icon"><Puzzle size={16} strokeWidth={1.6} /></i>{paletteNames && <span>{f.name}</span>}</button>{paletteNames && (!f.ownerId || f.ownerId === ws.me.id) && <IconButton label={`Delete ${f.name}`} onClick={() => ws.run(`Deleted fragment “${f.name}”`, d => { d.del(f.id); return true })}><Trash2 size={13} /></IconButton>}</div>)}</div></section>}
        {n && !list.length && !frags.length && <p className="muted pad">No symbol matches.</p>}
      </div>
    </div>
  )
}
