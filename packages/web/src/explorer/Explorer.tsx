import { useEffect, useMemo, useRef, useState } from 'react'
import { Boxes, ChevronDown, ChevronRight, Ellipsis, FilePlus2, Folder, FolderOpen, FolderPlus, ListFilter, Lock, Plus, Search, X } from 'lucide-react'
import { compareNames, moveItems, normalize, objectTypes, type Entity, type Id } from '@pd/core'
import { SymbolThumb } from '../canvas/Thumb.tsx'
import { label, newFolder, openModel, remove, rename, targetFolder } from '../lib/actions.ts'
import { useDebounced, useRepo, useSize, useTopics, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { usePrefs } from '../lib/prefs.ts'
import { ui, useUi } from '../lib/ui.ts'
import { Floating, IconButton, MenuButton, MenuList } from '../ui/ui.tsx'
import { itemMenu } from './menu.tsx'

interface Row { e: Entity; depth: number; open?: boolean; path?: string }
const H = 26

export function ItemIcon({ e }: { e: Entity | undefined }) {
  if (e?.kind === 'model') return <ModelIcon type={e.type} />
  if (e?.kind === 'obj') return <SymbolThumb symbol={e.symbol ?? objectTypes.get(e.type)?.symbols[0] ?? 'generic'} w={20} h={14} />
  return <Folder size={15} strokeWidth={1.7} />
}

export function Explorer() {
  const ws = useWs(), { locale } = usePrefs()
  const [open, setOpen] = useState<Set<Id>>(() => new Set())
  const [q, setQ] = useState(''), [objects, setObjects] = useState(true)
  const query = useDebounced(q, 120)
  const [marked, setMarked] = useState<Set<Id>>(new Set()), anchor = useRef<Id | undefined>(undefined)
  const [menu, setMenu] = useState<{ x: number; y: number; ids: Id[] } | undefined>(), [editing, setEditing] = useState<Id | undefined>()
  const [drop, setDrop] = useState<Id | undefined>()
  const active = useUi(s => s.active), focus = useUi(s => s.focus)
  const v = useTopics(['kind:group', 'kind:model', 'kind:obj'])
  const list = useRef<HTMLDivElement>(null), size = useSize(list), [top, setTop] = useState(0)
  const root = ws.repo.childGroups(null)[0]

  useEffect(() => { if (root && !open.size) setOpen(new Set([root.id, ...ws.repo.childGroups(root.id).filter(g => ws.repo.childGroups(g.id).length && label(g) !== 'Library').map(g => g.id)])) }, [root?.id])
  // The open model is shown in the tree.
  useEffect(() => { const m = ws.repo.as('model', active); if (m && !query) setOpen(o => { const p = ws.repo.groupPath(m.groupId).map(g => g.id); return p.every(x => o.has(x)) ? o : new Set([...o, ...p]) }) }, [active])

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = []
    const byName = (a: Entity, b: Entity) => compareNames(label(a), label(b))
    if (query.trim()) {
      const words = normalize(query).split(' ')
      const hits: [number, Row][] = []
      const all: Entity[] = [...ws.repo.ofKind('model'), ...ws.repo.ofKind('group'), ...(objects ? ws.repo.ofKind('obj').filter(o => o.type !== 'rule' && !o.restricted) : [])]
      for (const e of all) { const n = normalize(label(e)); if (words.every(w => n.includes(w))) hits.push([(n.startsWith(words[0]!) ? 0 : 1) + (e.kind === 'model' ? 0 : 0.5), { e, depth: 0, path: ws.repo.groupPath(e.kind === 'group' ? e.parentId ?? undefined : ws.repo.groupOf(e)).reverse().slice(1).map(label).join(' / ') }]) }
      return hits.sort((a, b) => a[0] - b[0] || byName(a[1].e, b[1].e)).slice(0, 500).map(h => h[1])
    }
    const walk = (g: Entity, depth: number) => {
      out.push({ e: g, depth, open: open.has(g.id) })
      if (!open.has(g.id)) return
      for (const c of ws.repo.childGroups(g.id).sort((a, b) => a.order - b.order || byName(a, b))) walk(c, depth + 1)
      for (const m of ws.repo.modelsIn(g.id).sort(byName)) out.push({ e: m, depth: depth + 1 })
      if (objects) for (const o of ws.repo.objsIn(g.id).filter(x => x.type !== 'rule' && !x.restricted).sort((a, b) => compareNames(a.type, b.type) || byName(a, b))) out.push({ e: o, depth: depth + 1 })
    }
    for (const g of ws.repo.childGroups(null)) walk(g, 0)
    return out
  }, [v, open, query, objects, locale])

  const toggle = (id: Id) => setOpen(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const pick = (row: Row, e: React.MouseEvent | React.KeyboardEvent) => {
    const id = row.e.id
    if (e.shiftKey && anchor.current) { const a = rows.findIndex(r => r.e.id === anchor.current), b = rows.indexOf(row); setMarked(new Set(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(r => r.e.id))); return }
    if (e.metaKey || e.ctrlKey) { setMarked(m => { const n = new Set(m.size ? m : focus ? [focus] : []); if (n.has(id)) n.delete(id); else n.add(id); return n }); anchor.current = id; return }
    anchor.current = id; setMarked(new Set())
    ui.set({ focus: id, selection: [] })
  }
  const activate = (row: Row) => { if (row.e.kind === 'model') openModel(ws, row.e.id); else if (row.e.kind === 'group') { if (query) { setQ(''); setOpen(o => new Set([...o, ...ws.repo.groupPath(row.e.id).map(g => g.id)])) } else toggle(row.e.id) } }
  const scrollTo = (i: number) => { const el = list.current; if (!el) return; if (i * H < el.scrollTop) el.scrollTop = i * H; else if ((i + 1) * H > el.scrollTop + el.clientHeight) el.scrollTop = (i + 1) * H - el.clientHeight }
  const keys = (e: React.KeyboardEvent) => {
    if (editing) return
    const i = rows.findIndex(r => r.e.id === focus), row = rows[i]
    const to = (n: number) => { const r = rows[n]; if (r) { ui.set({ focus: r.e.id, selection: [] }); anchor.current = r.e.id; scrollTo(n) } }
    if (e.key === 'ArrowDown') to(i + 1); else if (e.key === 'ArrowUp') to(Math.max(0, i - 1)); else if (e.key === 'Home') to(0); else if (e.key === 'End') to(rows.length - 1)
    else if (row && e.key === 'Enter') activate(row)
    else if (row && e.key === 'ArrowRight' && row.e.kind === 'group') { if (!row.open) toggle(row.e.id); else to(i + 1) }
    else if (row && e.key === 'ArrowLeft') { if (row.open) toggle(row.e.id); else { const p = ws.repo.groupPath(ws.repo.groupOf(row.e)); const up = row.e.kind === 'group' ? p[1] : p[0]; if (up) to(rows.findIndex(r => r.e.id === up.id)) } }
    else if (row && e.key === 'F2') setEditing(row.e.id)
    else if (row && e.key === 'Delete') remove(ws, marked.size ? [...marked] : [row.e.id])
    else return
    e.preventDefault(); e.stopPropagation()
  }
  const dropOn = (e: React.DragEvent, target: Entity) => {
    setDrop(undefined)
    const data = e.dataTransfer.getData('application/x-pd-items')
    const groupId = target.kind === 'group' ? target.id : ws.repo.groupOf(target)
    if (!data || !groupId) return
    e.preventDefault()
    const ids = (JSON.parse(data) as Id[]).filter(id => id !== groupId && ws.repo.groupOf(ws.repo.get(id)) !== groupId)
    if (ids.length) ws.run('Moved items', d => { moveItems(d, { ids, groupId }); return true })
  }
  const first = Math.max(0, Math.floor(top / H) - 8), last = Math.min(rows.length, first + Math.ceil((size.h || 600) / H) + 16)

  return (
    <div className="explorer">
      <div className="panel-head">
        <div className="search"><Search size={14} /><input aria-label="Filter the explorer" placeholder="Filter" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ('') }} />{q && <IconButton label="Clear" onClick={() => setQ('')}><X size={13} /></IconButton>}</div>
        <IconButton label={objects ? 'Hide objects' : 'Show objects'} active={objects} onClick={() => setObjects(!objects)}><Boxes size={15} /></IconButton>
        <MenuButton label="New" className="icon-btn" align="end" items={() => [
          { label: 'Model…', icon: <FilePlus2 size={14} />, keys: 'Alt+N', run: () => ui.dialog('new-model', { groupId: targetFolder(ws) }) },
          { label: 'Folder', icon: <FolderPlus size={14} />, run: () => { const p = targetFolder(ws), id = newFolder(ws, p); if (id) { setOpen(o => new Set([...o, p])); ui.set({ focus: id, selection: [] }); setEditing(id) } } },
          { label: 'Object…', icon: <Boxes size={14} />, run: () => ui.dialog('new-object', { groupId: targetFolder(ws) }) }, 'line',
          { label: 'Import file…', icon: <ListFilter size={14} />, run: () => ui.dialog('import', { groupId: targetFolder(ws) }) },
        ]}><Plus size={16} /></MenuButton>
      </div>
      <div ref={list} className="tree" role="tree" aria-label="Explorer" tabIndex={0} onScroll={e => setTop(e.currentTarget.scrollTop)} onKeyDown={keys}>
        <div style={{ height: rows.length * H, position: 'relative' }}>
          {rows.slice(first, last).map((r, k) => {
            const e = r.e, on = marked.size ? marked.has(e.id) : focus === e.id
            return (
              <div key={e.id} role="treeitem" aria-selected={on} aria-level={r.depth + 1} {...(e.kind === 'group' ? { 'aria-expanded': !!r.open } : {})} className={`tree-row ${on ? 'on' : ''} ${active === e.id ? 'current' : ''} ${drop === e.id ? 'drop' : ''}`} style={{ top: (first + k) * H, paddingInlineStart: 6 + r.depth * 14 }}
                draggable={editing !== e.id && e.id !== root?.id} onDragStart={ev => { const ids = marked.has(e.id) ? [...marked] : [e.id]; ev.dataTransfer.setData('application/x-pd-items', JSON.stringify(ids)); ev.dataTransfer.effectAllowed = 'copyMove' }}
                onDragOver={ev => { if (ev.dataTransfer.types.includes('application/x-pd-items')) { ev.preventDefault(); const g = e.kind === 'group' ? e.id : ws.repo.groupOf(e); if (g !== drop) setDrop(g) } }} onDragLeave={() => setDrop(undefined)} onDrop={ev => dropOn(ev, e)}
                onClick={ev => pick(r, ev)} onDoubleClick={() => activate(r)} onContextMenu={ev => { ev.preventDefault(); if (!marked.has(e.id)) pick(r, { shiftKey: false, metaKey: false, ctrlKey: false } as React.MouseEvent); setMenu({ x: ev.clientX, y: ev.clientY, ids: marked.has(e.id) ? [...marked] : [e.id] }) }}>
                {e.kind === 'group' && !query ? <span className="twist" onClick={ev => { ev.stopPropagation(); toggle(e.id) }}>{r.open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span> : <span className="twist" />}
                {e.kind === 'group' && r.open ? <FolderOpen size={15} strokeWidth={1.7} /> : <ItemIcon e={e} />}
                {editing === e.id ? <input className="tree-edit" autoFocus defaultValue={label(e)} onFocus={ev => ev.target.select()} onClick={ev => ev.stopPropagation()} onKeyDown={ev => { ev.stopPropagation(); if (ev.key === 'Enter') ev.currentTarget.blur(); if (ev.key === 'Escape') { ev.currentTarget.value = label(e); ev.currentTarget.blur() } }} onBlur={ev => { rename(ws, e.id, ev.target.value); setEditing(undefined); list.current?.focus() }} />
                  : <span className="tree-name" dir="auto">{label(e)}{r.path && <small>{r.path}</small>}</span>}
                {e.kind === 'model' && e.status !== 'draft' && <span className={`dot ${e.status}`} data-tip={{ review: 'In review', approved: 'Approved', published: 'Published', retired: 'Retired' }[e.status]} />}
                {'lock' in e && e.lock && <Lock size={12} data-tip={`Locked by ${e.lock.name}`} />}
                <Usage e={e} />
                <button className="icon-btn row-more" aria-label={`Menu for ${label(e)}`} tabIndex={-1} onClick={ev => { ev.stopPropagation(); pick(r, ev); const b = ev.currentTarget.getBoundingClientRect(); setMenu({ x: b.left, y: b.bottom + 2, ids: [e.id] }) }}><Ellipsis size={14} /></button>
              </div>
            )
          })}
        </div>
        {query && !rows.length && <p className="muted pad">Nothing is called “{query}”.</p>}
      </div>
      {menu && <Floating at={menu} onClose={() => setMenu(undefined)}><MenuList items={itemMenu(ws, menu.ids, { rename: setEditing, newFolder: p => { const id = newFolder(ws, p); if (id) { setOpen(o => new Set([...o, p])); ui.set({ focus: id }); setEditing(id) } } })} onClose={() => setMenu(undefined)} /></Floating>}
    </div>
  )
}
function Usage({ e }: { e: Entity }) {
  const ws = useWs()
  const n = useRepo([e.id], () => (e.kind === 'obj' ? ws.repo.occsOfDef(e.id).length : -1), [e])
  return n >= 0 ? <span className="usage" data-tip={n ? `Used ${n} times` : 'Not used in any model'}>{n || '–'}</span> : null
}
