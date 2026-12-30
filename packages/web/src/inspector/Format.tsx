import { lower } from '../lib/text.ts'
import { useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Bold, Plus, X } from 'lucide-react'
import { attributeTypes, changeSymbol, objectTypes, symbolOf, templateFrom, templates, type Anchor, type AttrPlacement, type Id, type Style } from '@pd/core'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import { symbolChoices } from '../canvas/menus.tsx'
import { style } from '../canvas/ops.ts'
import { useRepo, useWs } from '../lib/hooks.ts'
import { Button, Checkbox, IconButton, Segmented } from '../ui/ui.tsx'

const PLACES: [Anchor, string][] = [['below', 'Below'], ['above', 'Above'], ['right', 'Right'], ['left', 'Left'], ['inside-top', 'Inside, top'], ['inside-bottom', 'Inside, bottom']]
const SWATCHES = ['#ffffff', '#fbe4ec', '#fddfd6', '#fff0bf', '#e8f0d3', '#dcf2e3', '#dff0f6', '#dde8fb', '#e8e4fa', '#f1f3f5', '#c04f7d', '#c74a2c', '#b28704', '#2d8a57', '#2f7f9f', '#3c6fc2', '#6957c4', '#1b2430']

export function Format({ ids, modelId }: { ids: Id[]; modelId: Id | undefined }) {
  const ws = useWs()
  const items = useRepo(ids, () => ids.map(id => ws.repo.get(id)).filter(e => e !== undefined), [ids.join()])
  const locked = !!ws.lockedBecause(modelId)
  if (!items.length) return <ModelFormat id={modelId!} locked={locked} />
  const occs = items.filter(e => e.kind === 'occ'), lines = items.filter(e => e.kind === 'cxo'), e = items[0]!
  const st: Style = ('style' in e && e.style) || {}, set = (s: Partial<Record<keyof Style, unknown>>) => style(ws, ids, s)
  const choices = occs.length === 1 ? symbolChoices(ws, occs[0]!.id) : []
  return (
    <fieldset className="stack format" disabled={locked}>
      {choices.length > 1 && <section className="attr-group"><h3>Symbol</h3><div className="symbol-choice">{choices.map(s => <button key={s} type="button" data-tip={symbolOf(s).name} aria-label={symbolOf(s).name} aria-pressed={s === occs[0]!.symbol} className={s === occs[0]!.symbol ? 'on' : ''} onClick={() => ws.run('Changed symbol', d => { changeSymbol(d, { occId: occs[0]!.id, symbol: s }); return true })}><SymbolThumb symbol={s} w={40} h={24} /></button>)}</div></section>}
      <section className="attr-group"><h3>Colours</h3>
        {!lines.length && <Color label="Fill" value={st.fill} onChange={fill => set({ fill })} />}<Color label="Line" value={st.stroke} onChange={stroke => set({ stroke })} />{!lines.length && <Color label="Text" value={st.color} onChange={color => set({ color })} />}
      </section>
      <section className="attr-group"><h3>Line</h3>
        <div className="attr"><span>Thickness</span><div><select aria-label="Line thickness" value={st.strokeWidth ?? ''} onChange={x => set({ strokeWidth: x.target.value ? Number(x.target.value) : undefined })}><option value="">Standard</option>{[1, 1.5, 2, 3, 4].map(w => <option key={w} value={w}>{w}</option>)}</select></div></div>
        {lines.length > 0 && <div className="attr"><span>Style</span><div><select aria-label="Line style" value={st.dash ?? ''} onChange={x => set({ dash: x.target.value || undefined })}><option value="">Standard</option><option value="solid">Solid</option><option value="dash">Dashed</option><option value="dot">Dotted</option></select></div></div>}
      </section>
      {!lines.length && <section className="attr-group"><h3>Text</h3><div className="row">
        <select aria-label="Text size" value={st.fontSize ?? ''} onChange={x => set({ fontSize: x.target.value ? Number(x.target.value) : undefined })}><option value="">Standard size</option>{[9, 10, 11, 12, 14, 16, 20, 28].map(s => <option key={s} value={s}>{s}</option>)}</select>
        <IconButton label="Bold" active={!!st.bold} onClick={() => set({ bold: st.bold ? undefined : true })}><Bold size={14} /></IconButton>
        <Segmented label="Alignment" value={st.align ?? (e.kind === 'shape' ? 'left' : 'center')} onChange={align => set({ align })} options={[{ id: 'left', label: <AlignLeft size={14} />, tip: 'Left' }, { id: 'center', label: <AlignCenter size={14} />, tip: 'Centre' }, { id: 'right', label: <AlignRight size={14} />, tip: 'Right' }]} />
      </div></section>}
      {occs.length > 0 && <Placements ids={occs.map(o => o.id)} modelId={modelId!} />}
      {lines.length > 0 && <Checkbox checked={lines.every(l => l.showType)} disabled={locked} onChange={v => ws.run('Changed label', d => { for (const l of lines) d.set(l.id, 'showType', v || undefined); return true })}>Show the type name in the model</Checkbox>}
      <div><Button small onClick={() => set({ fill: undefined, stroke: undefined, strokeWidth: undefined, dash: undefined, color: undefined, fontSize: undefined, bold: undefined, align: undefined })}>Back to standard</Button></div>
    </fieldset>
  )
}
function Color({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string | undefined) => void }) {
  return <div className="color-row"><span>{label}</span><div className="swatches">{SWATCHES.slice(label === 'Fill' ? 0 : 9, label === 'Fill' ? 10 : 18).map(c => <button key={c} type="button" style={{ background: c }} aria-label={`${label} ${c}`} className={value === c ? 'on' : ''} onClick={() => onChange(value === c ? undefined : c)} />)}<label className="custom-color" data-tip="Other colour"><input type="color" aria-label={`${label}: other colour`} value={value ?? '#ffffff'} onChange={e => onChange(e.target.value)} /></label></div></div>
}
/** Attributes written next to a symbol. */
function Placements({ ids, modelId }: { ids: Id[]; modelId: Id }) {
  const ws = useWs(), [adding, setAdding] = useState(false)
  const occ = useRepo(ids, () => ws.repo.as('occ', ids[0]), [ids.join()]), def = ws.repo.as('obj', occ?.defId)
  if (!occ || !def) return null
  const list = occ.placements ?? [], attrs = (objectTypes.get(def.type)?.attrs ?? []).filter(a => a !== 'name')
  const same = ws.repo.occsIn(modelId).filter(o => ws.repo.as('obj', o.defId)?.type === def.type)
  const save = (p: AttrPlacement[], to = ids) => ws.run('Changed shown attributes', d => { for (const id of to) d.set(id, 'placements', p.length ? p : undefined); return true })
  return (
    <section className="attr-group"><h3>Shown next to the symbol<IconButton label="Show an attribute" active={adding} onClick={() => setAdding(!adding)}><Plus size={14} /></IconButton></h3>
      {adding && <select aria-label="Attribute" autoFocus value="" onChange={e => { save([...list, { attr: e.target.value, at: 'below' }]); setAdding(false) }}><option value="" disabled>Choose an attribute</option>{attrs.filter(a => !list.some(p => p.attr === a)).map(a => <option key={a} value={a}>{attributeTypes.get(a)!.name}</option>)}</select>}
      {list.map((p, i) => <div key={p.attr} className="placement"><span>{attributeTypes.get(p.attr)?.name}</span><select aria-label="Position" value={p.at} onChange={e => save(list.map((q, j) => (j === i ? { ...q, at: e.target.value as Anchor } : q)))}>{PLACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><IconButton label="With its name" active={!!p.withName} onClick={() => save(list.map((q, j) => { if (j !== i) return q; const n = { ...q }; if (q.withName) delete n.withName; else n.withName = true; return n }))}>Aa</IconButton><IconButton label="Do not show" onClick={() => save(list.filter((_, j) => j !== i))}><X size={13} /></IconButton></div>)}
      {!list.length && !adding && <p className="muted">Only the name is shown.</p>}
      {same.length > ids.length && <div><Button small onClick={() => save(list, same.map(o => o.id))}>Same for all {lower(objectTypes.get(def.type)?.plural ?? 'object')} here</Button></div>}
    </section>
  )
}
function ModelFormat({ id, locked }: { id: Id; locked: boolean }) {
  const ws = useWs(), m = useRepo([id], () => ws.repo.as('model', id), [id])
  if (!m) return null
  return <section className="attr-group"><h3>Template</h3><div className="templates">{[...templates.values(), ...ws.repo.configs('template').map(c => templateFrom(c.id, c))].map(t => <button key={t.id} type="button" disabled={locked} aria-pressed={(m.template ?? 'standard') === t.id} className={(m.template ?? 'standard') === t.id ? 'on' : ''} onClick={() => ws.run(`Used template “${t.name}”`, d => { d.set(id, 'template', t.id === 'standard' ? undefined : t.id); return true })}><span className="row"><SymbolThumb symbol="event" w={44} h={24} template={t} /><SymbolThumb symbol="function" w={44} h={24} template={t} /><SymbolThumb symbol="application" w={44} h={24} template={t} /></span>{t.name}</button>)}</div></section>
}
