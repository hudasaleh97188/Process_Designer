import { lower } from '../lib/text.ts'
import { useMemo, useState } from 'react'
import { ArrowDownUp, Check, Download, Plus, X } from 'lucide-react'
import { connectionType, matrixOptions, matrixView, nameOf, objectTypes, setMatrix, setMatrixCell, toXlsx, type Id, type Repo } from '@pd/core'
import { label } from '../lib/actions.ts'
import { download, useTopics, useWs } from '../lib/hooks.ts'
import { ui } from '../lib/ui.ts'
import { Picker, useObjectChoices } from '../ui/Picker.tsx'
import { Button, Dialog, Empty, IconButton } from '../ui/ui.tsx'

const short = (t: string) => connectionType(t).raci ?? connectionType(t).name.split(' ').filter(w => !['is', 'by', 'of', 'in', 'on', 'the', 'for'].includes(w)).map(w => w[0]!.toUpperCase()).join('').slice(0, 2)
export function MatrixEditor({ modelId }: { modelId: Id }) {
  const ws = useWs(), v = useTopics([modelId, 'kind:cxn', 'kind:obj']), locked = !!ws.lockedBecause(modelId)
  const view = useMemo(() => (ws.repo.as('model', modelId)?.matrix ? matrixView(ws.repo, modelId) : undefined), [v])
  const [adding, setAdding] = useState<'rows' | 'cols' | undefined>(), [hover, setHover] = useState<{ r: Id; c: Id } | undefined>()
  if (!view) return <Empty title="This matrix has no contents">Its settings are missing.</Empty>
  const { config: m, options } = view, set = (p: Partial<typeof m>, l = 'Changed matrix') => ws.run(l, d => { setMatrix(d, { modelId, ...p }); return true })
  const rows = m.rows.filter(id => ws.repo.has(id)), cols = m.cols.filter(id => ws.repo.has(id)), types = [...objectTypes.values()].filter(t => t.id !== 'rule' && t.id !== 'lane')
  const used = new Map<string, number>()
  for (const r of rows) for (const c of cols) for (const x of view.cell(r, c)) used.set(x.type, (used.get(x.type) ?? 0) + 1)
  const toggle = (r: Id, c: Id, on: boolean) => { if (!locked) ws.run(on ? 'Added relationship' : 'Removed relationship', d => { setMatrixCell(d, { modelId, row: r, col: c, on }); return true }) }
  const related = (side: 'rows' | 'cols') => { const mine = side === 'rows' ? rows : cols, theirs = side === 'rows' ? cols : rows, type = side === 'rows' ? m.rowType : m.colType, ids = new Set(options.map(o => o.id)); return [...new Set(theirs.flatMap(t => [...ws.repo.cxnsFrom(t).filter(x => ids.has(x.type)).map(x => x.dst), ...ws.repo.cxnsTo(t).filter(x => ids.has(x.type)).map(x => x.src)]))].filter(id => ws.repo.as('obj', id)?.type === type && !mine.includes(id)) }
  const sheet = () => { const text = (r: Id, c: Id) => view.cell(r, c).map(x => connectionType(x.type).raci ?? connectionType(x.type).name).join(', '); download(`${label(ws.repo.get(modelId))}.xlsx`, toXlsx([{ name: 'Matrix', rows: [['', ...cols.map(c => label(ws.repo.get(c)))], ...rows.map(r => [label(ws.repo.get(r)), ...cols.map(c => text(r, c))])] }]) as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') }
  return (
    <div className="matrix">
      <fieldset className="matrix-bar" disabled={locked}>
        <label>Rows<select value={m.rowType} onChange={e => set({ rowType: e.target.value })}>{types.map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select></label>
        <label>Columns<select value={m.colType} onChange={e => set({ colType: e.target.value })}>{types.map(t => <option key={t.id} value={t.id}>{t.plural}</option>)}</select></label>
        <label>A click sets<select value={m.cxnType} onChange={e => set({ cxnType: e.target.value })}>{options.map(o => <option key={o.id} value={o.id}>{o.name}{o.raci ? ` (${o.raci})` : ''}</option>)}{!options.length && <option value={m.cxnType}>No relationship possible</option>}</select></label>
        <IconButton label="Swap rows and columns" onClick={() => set({ rowType: m.colType, colType: m.rowType, rows: cols, cols: rows }, 'Swapped rows and columns')}><ArrowDownUp size={15} /></IconButton>
        <span className="grow" /><Button small onClick={() => setAdding('rows')}><Plus size={13} />Rows</Button><Button small onClick={() => setAdding('cols')}><Plus size={13} />Columns</Button><IconButton label="Download as Excel file" onClick={sheet}><Download size={15} /></IconButton>
      </fieldset>
      {!matrixOptions(m.rowType, m.colType).length ? <Empty title="These two cannot be related">Choose other object types for the rows or columns.</Empty> : !rows.length || !cols.length ? <Empty title="Add rows and columns"><p>What you mark here applies in every model that shows these objects.</p><div className="row center"><Button kind={rows.length ? 'plain' : 'primary'} onClick={() => setAdding('rows')} disabled={locked}>Add {objectTypes.get(m.rowType)?.plural.toLowerCase()}</Button><Button kind={rows.length ? 'primary' : 'plain'} onClick={() => setAdding('cols')} disabled={locked}>Add {objectTypes.get(m.colType)?.plural.toLowerCase()}</Button></div></Empty> : (
        <div className="matrix-scroll">
          <table role="grid" aria-label={label(ws.repo.get(modelId))}>
            <thead><tr><th className="corner" />{cols.map(c => <th key={c} scope="col" className={hover?.c === c ? 'hl' : ''}><div><button type="button" dir="auto" onClick={() => ui.set({ focus: c, selection: [] })}>{label(ws.repo.get(c))}</button>{!locked && <button type="button" className="rm" aria-label={`Remove column ${label(ws.repo.get(c))}`} onClick={() => set({ cols: cols.filter(x => x !== c) }, 'Removed column')}><X size={11} /></button>}</div></th>)}</tr></thead>
            <tbody>{rows.map(r => <tr key={r}><th scope="row" className={hover?.r === r ? 'hl' : ''}><div><button type="button" dir="auto" onClick={() => ui.set({ focus: r, selection: [] })}>{label(ws.repo.get(r))}</button>{!locked && <button type="button" className="rm" aria-label={`Remove row ${label(ws.repo.get(r))}`} onClick={() => set({ rows: rows.filter(x => x !== r) }, 'Removed row')}><X size={11} /></button>}</div></th>
              {cols.map(c => { const l = view.cell(r, c), on = l.some(x => x.type === m.cxnType); return <td key={c} role="gridcell" tabIndex={0} aria-label={`${label(ws.repo.get(r))}, ${label(ws.repo.get(c))}: ${l.map(x => connectionType(x.type).name).join(', ') || 'none'}`} className={`${on ? 'on' : ''} ${l.length ? 'has' : ''}`} onPointerEnter={() => setHover({ r, c })} onPointerLeave={() => setHover(undefined)} onClick={() => toggle(r, c, !on)} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(r, c, !on) } }} title={l.map(x => connectionType(x.type).name).join(', ')}>{l.length === 1 && options.length === 1 ? <Check size={14} /> : l.map(x => <i key={x.id} className={x.type === m.cxnType ? 'cur' : ''}>{short(x.type)}</i>)}</td> })}</tr>)}</tbody>
          </table>
        </div>)}
      {used.size > 0 && options.length > 1 && <p className="matrix-legend">{[...used.keys()].map(t => <span key={t}><b>{short(t)}</b> {connectionType(t).name}</span>)}</p>}
      {adding && <AddAxis side={adding} type={adding === 'rows' ? m.rowType : m.colType} have={adding === 'rows' ? rows : cols} related={related(adding)} onAdd={ids => set({ [adding]: [...(adding === 'rows' ? rows : cols), ...ids] }, adding === 'rows' ? 'Added rows' : 'Added columns')} onClose={() => setAdding(undefined)} />}
    </div>
  )
}
function AddAxis({ side, type, have, related, onAdd, onClose }: { side: 'rows' | 'cols'; type: string; have: Id[]; related: Id[]; onAdd: (ids: Id[]) => void; onClose: () => void }) {
  const choices = useObjectChoices([type], have), t = objectTypes.get(type)!
  return <Dialog title={side === 'rows' ? 'Add rows' : 'Add columns'} onClose={onClose} footer={<Button kind="primary" onClick={onClose}>Done</Button>}><div className="stack">
    <div className="row">{related.length > 0 && <Button onClick={() => { onAdd(related); onClose() }}>Add all {related.length} related</Button>}<Button disabled={!choices.length} onClick={() => { onAdd(choices.map(c => c.id)); onClose() }}>Add all {choices.length} {lower(t.plural)}</Button></div>
    <Picker placeholder={`Find ${lower(t.name)}`} choices={choices} onPick={id => onAdd([id])} empty={`No other ${lower(t.plural)}`} autoFocus />
  </div></Dialog>
}

/** The same table for reading, without a workspace. */
export function MatrixTable({ repo, modelId, locale }: { repo: Repo; modelId: Id; locale: string }) {
  if (!repo.as('model', modelId)?.matrix) return <Empty title="This matrix has no contents" />
  const view = matrixView(repo, modelId), rows = view.config.rows.filter(id => repo.has(id)), cols = view.config.cols.filter(id => repo.has(id)), name = (id: Id) => nameOf(repo.as('obj', id), locale), used = new Set(rows.flatMap(r => cols.flatMap(c => view.cell(r, c).map(x => x.type))))
  return <div className="matrix"><div className="matrix-scroll"><table><thead><tr><th className="corner" />{cols.map(c => <th key={c} scope="col"><div><span dir="auto">{name(c)}</span></div></th>)}</tr></thead><tbody>{rows.map(r => <tr key={r}><th scope="row"><div><span dir="auto">{name(r)}</span></div></th>{cols.map(c => { const l = view.cell(r, c); return <td key={c} className={l.length ? 'has' : ''} title={l.map(x => connectionType(x.type).name).join(', ')}>{l.map(x => <i key={x.id}>{short(x.type)}</i>)}</td> })}</tr>)}</tbody></table></div>
    {used.size > 0 && <p className="matrix-legend">{[...used].map(t => <span key={t}><b>{short(t)}</b> {connectionType(t).name}</span>)}</p>}</div>
}
