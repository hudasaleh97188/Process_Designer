import { lower } from '../lib/text.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { AlignCenterHorizontal, ArrowLeftRight, ChevronDown, CopyPlus, Ellipsis, FilePlus2, FileSymlink, Plus, Route, Tag, Trash2, Wand2 } from 'lucide-react'
import { allowedConnections, assignableModelTypes, connectionType, insertOnConnection, modelType, reverseConnection, symbolOf, type Id, type ModelEntity, type Rect, type SceneEdge, type SceneNode, type Side } from '@pd/core'
import { label, openModel, targetFolder } from '../lib/actions.ts'
import { useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { ui, useUi } from '../lib/ui.ts'
import { IconButton, MenuButton } from '../ui/ui.tsx'
import { AttributeInput } from '../inspector/AttributeInput.tsx'
import { alignItems, contextMenu, modelChooser, reversible, straighten, typeItems } from './menus.tsx'
import { arrange, duplicateSelection, nextSymbols, removeSelection, selectedOccs } from './ops.ts'
import { SymbolThumb } from './Thumb.tsx'

/** The few things one does most, right next to the selection. */
export function MiniBar({ model, box, area, others, node, edge, append }: { model: ModelEntity; box: Rect; area: { w: number; h: number }; /** Symbols on screen that should stay visible. */ others: Rect[]; node: SceneNode | undefined; edge: SceneEdge | undefined; append: (from: Id, symbol: string, side?: Side) => void }) {
  const ws = useWs(), selection = useUi(s => s.selection)
  const bar = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 300, h: 36 })
  useLayoutEffect(() => { const el = bar.current; if (el && (Math.abs(el.offsetWidth - size.w) > 1 || Math.abs(el.offsetHeight - size.h) > 1)) setSize({ w: el.offsetWidth, h: el.offsetHeight }) })
  if (box.y > area.h || box.y + box.h < 0 || box.x > area.w || box.x + box.w < 0) return null
  // Beside the selection, where it hides the least.
  const cx = box.x + box.w / 2 - size.w / 2, cy = box.y + box.h / 2 - size.h / 2, below = node?.sym.labelBelow ? 40 : 24
  const spots = [[cx, box.y - size.h - 24], [box.x + box.w + 28, cy], [cx, box.y + box.h + below], [box.x - size.w - 28, cy], [box.x + box.w + 28, box.y - size.h - 24]].map(([x, y], i) => {
    const at = { x: Math.max(8, Math.min(area.w - size.w - 8, x!)), y: Math.max(8, Math.min(area.h - size.h - 8, y!)) }
    const cover = (r: Rect, w: number) => w * Math.max(0, Math.min(at.x + size.w, r.x + r.w) - Math.max(at.x, r.x)) * Math.max(0, Math.min(at.y + size.h, r.y + r.h) - Math.max(at.y, r.y))
    return { ...at, cost: i * 40 + cover({ x: box.x - 16, y: box.y - 16, w: box.w + 32, h: box.h + 32 }, 8) + others.reduce((n, r) => n + cover(r, 1), 0) }
  })
  const { x, y } = spots.reduce((a, b) => (b.cost < a.cost ? b : a))
  return (
    <div ref={bar} className="minibar canvas-ui" role="toolbar" aria-label="Selection" style={{ left: x, top: y }}>
      {edge ? <EdgeTools key={edge.id} model={model} edge={edge} /> : node ? <NodeTools model={model} node={node} append={append} /> : <>
        {selection.length > 1 && <><MenuButton className="icon-btn" label="Align" items={() => alignItems(ws)}><AlignCenterHorizontal size={16} /></MenuButton>{selectedOccs(ws).length > 1 && <IconButton label="Arrange these" onClick={() => { void arrange(ws, model.id) }}><Wand2 size={16} /></IconButton>}<IconButton label="Duplicate" onClick={() => duplicateSelection(ws, model.id)}><CopyPlus size={16} /></IconButton></>}
        <IconButton label="Remove" onClick={() => removeSelection(ws)}><Trash2 size={16} /></IconButton>
      </>}
    </div>
  )
}

function NodeTools({ model, node, append }: { model: ModelEntity; node: SceneNode; append: (from: Id, symbol: string, side?: Side) => void }) {
  const ws = useWs(), { main, all } = nextSymbols(ws, model, node.def.type, node.id), details = ws.repo.assignmentsOf(node.def.id)
  const rest = all.filter(s => !main.includes(s))
  return (
    <>
      {!node.sym.container && main.map(s => <button key={s.id} type="button" className="mini-symbol" data-tip={`Add ${lower(s.name)}`} aria-label={`Add ${lower(s.name)}`} onClick={() => append(node.id, s.id)}><SymbolThumb symbol={s.id} w={34} h={22} /></button>)}
      {!node.sym.container && rest.length > 0 && <MenuButton className="icon-btn" label="More symbols" items={rest.map(s => ({ label: s.name, icon: <SymbolThumb symbol={s.id} w={26} h={16} />, run: () => append(node.id, s.id) }))}><Plus size={16} /></MenuButton>}
      {!node.sym.container && <i className="bar-line" />}
      {node.def.type !== 'rule' && (details.length === 1 ? <IconButton label="Open the detail model" onClick={() => openModel(ws, details[0]!.modelId)}><FileSymlink size={16} /></IconButton> : <MenuButton className="icon-btn" label="Detail model" items={() => details.length ? modelChooser(ws, node.def.id) : assignableModelTypes(node.def.type).map(t => ({ label: `New ${modelType(t).name}`, icon: <ModelIcon type={t} />, disabled: ws.lockedBecause(node.def.id) ?? false, run: () => ui.dialog('new-model', { groupId: targetFolder(ws), type: t, ownerId: node.def.id, name: label(node.def) }) }))}><FilePlus2 size={16} /></MenuButton>)}
      <IconButton label="Remove from model" onClick={() => removeSelection(ws)}><Trash2 size={16} /></IconButton>
      <MenuButton className="icon-btn" label="More" align="end" items={() => contextMenu(ws, model, { x: node.rect.x + 30, y: node.rect.y + 30 }, { append, rename: id => ui.set({ editing: id }), fit: () => {}, locked: undefined })}><Ellipsis size={16} /></MenuButton>
    </>
  )
}

function EdgeTools({ model, edge }: { model: ModelEntity; edge: SceneEdge }) {
  const ws = useWs(), [labelling, setLabelling] = useState(false)
  const type = connectionType(edge.cxn.type), types = typeItems(ws, edge.id), flow = type.tag === 'flow'
  const attr = modelType(model.type).family === 'bpmn' && flow ? 'condition' : flow ? 'probability' : undefined
  const s = edge.basis.s.def.type, t = edge.basis.t.def.type
  const between = nextSymbols(ws, model, s).all.filter(q => modelType(model.type).structural.includes(q.type) && allowedConnections(model.type, s, q.type).length > 0 && allowedConnections(model.type, q.type, t).length > 0)
  return (
    <>
      <MenuButton className="btn ghost small" label="Connection type" disabled={types.length < 2} items={types}>{type.name}{types.length > 1 && <ChevronDown size={13} />}</MenuButton>
      {between.length > 0 && <MenuButton className="icon-btn" label="Insert between" items={between.map(q => ({ label: q.name, icon: <SymbolThumb symbol={q.id} w={26} h={16} />, run: () => { const id = ws.run(`Inserted ${lower(q.name)}`, d => insertOnConnection(d, { cxoId: edge.id, symbol: q.id }, ws.ctx())); if (id) { ui.select([id]); if (symbolOf(q.id).type !== 'rule') ui.set({ editing: id }) } } }))}><Plus size={16} /></MenuButton>}
      {attr && (labelling ? <span className="mini-input"><AttributeInput id={edge.cxn.id} attr={attr} autoFocus onDone={() => setLabelling(false)} /></span> : <IconButton label={attr === 'condition' ? 'Condition' : 'Probability'} onClick={() => setLabelling(true)}><Tag size={16} /></IconButton>)}
      {reversible(ws, edge.id) && <IconButton label="Turn around" onClick={() => { const n = ws.run('Turned connection around', d => reverseConnection(d, { cxoId: edge.id })); if (n) ui.select([n]) }}><ArrowLeftRight size={16} /></IconButton>}
      {!!edge.cxo.points?.length && <IconButton label="Route automatically" onClick={() => straighten(ws, [edge.id])}><Route size={16} /></IconButton>}
      <IconButton label="Remove connection" onClick={() => removeSelection(ws)}><Trash2 size={16} /></IconButton>
    </>
  )
}
