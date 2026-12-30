import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { compareNames, type Cell } from '@pd/core'

export interface Column<T> { id: string; name: string; value: (r: T) => Cell; view?: (r: T) => ReactNode; num?: boolean; width?: number }
/** Sortable table that adds rows as needed, so that long lists stay quick. */
export function DataTable<T>({ rows, columns, keyOf, on, onRow, empty, step = 200, sort: initial }: { rows: T[]; columns: Column<T>[]; keyOf: (r: T, i: number) => string; on?: (r: T) => boolean; onRow?: (r: T, e: React.MouseEvent) => void; empty?: ReactNode; step?: number; sort?: { id: string; down: boolean } }) {
  const [sort, setSort] = useState(initial), [limit, setLimit] = useState(step)
  const sorted = useMemo(() => {
    const c = columns.find(x => x.id === sort?.id)
    if (!c) return rows
    const s = [...rows].sort((a, b) => { const x = c.value(a), y = c.value(b); if (x === y) return 0; if (x === null || x === undefined || x === '') return 1; if (y === null || y === undefined || y === '') return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : compareNames(String(x), String(y))) * (sort!.down ? -1 : 1) })
    return s
  }, [rows, sort, columns])
  return (
    <div className="data-table" tabIndex={0} onScroll={e => { const el = e.currentTarget; if (limit < rows.length && el.scrollTop + el.clientHeight > el.scrollHeight - 400) setLimit(limit + step) }}>
      <table className="table"><thead><tr>{columns.map(c => <th key={c.id} className={c.num ? 'num' : ''} aria-sort={!c.name ? undefined : sort?.id === c.id ? (sort.down ? 'descending' : 'ascending') : 'none'} style={c.width ? { width: c.width } : undefined}>{c.name && <button type="button" onClick={() => setSort(s => (s?.id !== c.id ? { id: c.id, down: !!c.num } : s.down === !!c.num ? { id: c.id, down: !c.num } : undefined))}>{c.name}{sort?.id === c.id && (sort.down ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}</button>}</th>)}</tr></thead>
        <tbody>{sorted.slice(0, limit).map((r, i) => <tr key={keyOf(r, i)} className={`${on?.(r) ? 'on' : ''} ${onRow ? 'click' : ''}`} onClick={e => { if (!(e.target as Element).closest('input,select,textarea,button,a')) onRow?.(r, e) }}>{columns.map(c => <td key={c.id} className={c.num ? 'num' : ''} dir={c.num ? undefined : 'auto'}>{c.view ? c.view(r) : c.value(r)}</td>)}</tr>)}</tbody></table>
      {!rows.length && empty}
    </div>
  )
}
