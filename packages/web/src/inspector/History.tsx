import { Undo2 } from 'lucide-react'
import type { Id } from '@pd/core'
import type { HistoryEntry } from '../lib/api.ts'
import { server } from '../lib/actions.ts'
import { ago, dateTime, useServer, useWs } from '../lib/hooks.ts'
import { IconButton } from '../ui/ui.tsx'

export function History({ id }: { id: Id }) {
  const ws = useWs(), { data, error } = useServer<HistoryEntry[]>(`/databases/${ws.id}/history?item=${id}&limit=60`, ['~history'])
  if (error) return <p className="muted">{error}</p>
  if (!data) return <p className="muted">Loading…</p>
  if (!data.length) return <p className="muted">No changes recorded.</p>
  return <HistoryList items={data} />
}
export function HistoryList({ items }: { items: HistoryEntry[] }) {
  const ws = useWs()
  return (
    <ol className="history">{items.map(h => (
      <li key={h.seq}><p><strong>{h.label}</strong></p><p className="muted" data-tip={dateTime(h.at)}>{h.user} · {ago(h.at)}</p>
        {h.changes?.length > 0 && <dl>{h.changes.slice(0, 6).map((c, i) => <div key={i}><dt>{c.label}</dt><dd>{c.before && <del>{c.before}</del>} {c.after ? <ins>{c.after}</ins> : <em>removed</em>}</dd></div>)}</dl>}
        <IconButton label="Take this change back" onClick={() => { void server(ws, 'POST', `/history/${h.seq}/revert`, {}, 'Change taken back') }}><Undo2 size={13} /></IconButton></li>
    ))}</ol>
  )
}
