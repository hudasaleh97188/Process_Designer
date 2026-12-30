import { useState } from 'react'
import { type Entity, compareModels, Repo } from '@pd/core'
import { api, type Review } from '../lib/api.ts'
import { label, openModel } from '../lib/actions.ts'
import { ago, useServer, useTopics, useWs } from '../lib/hooks.ts'
import { ModelIcon } from '../lib/icons.tsx'
import { prefs } from '../lib/prefs.ts'
import { ui } from '../lib/ui.ts'
import { showDiff } from '../shell/Dialogs.tsx'
import { toast } from '../ui/toast.tsx'
import { Avatar, Button, Dialog, Empty } from '../ui/ui.tsx'

export function Reviews() {
  const ws = useWs(), { data, error } = useServer<Review[]>(`/databases/${ws.id}/reviews`, ['~reviews']), portal = useServer<{ models: { id: string; number: number }[]; entities: Entity[] }>(`/databases/${ws.id}/portal`, ['~portal']).data
  const [deciding, setDeciding] = useState<{ r: Review; decision: 'approve' | 'publish' | 'reject' } | undefined>()
  useTopics(['kind:model'])
  if (error) return <Empty title={error} />
  if (!data) return <div className="spinner" />
  const open = data.filter(r => r.state === 'open'), past = data.filter(r => r.state !== 'open')
  const compare = (r: Review) => { const before = new Repo(portal!.entities); showDiff(ws, r.modelId, compareModels({ repo: before, modelId: r.modelId }, { repo: ws.repo, modelId: r.modelId }, prefs.get().locale), 'Compared with what is published'); ui.dialog('diff') }
  return (
    <section className="page-main"><header className="page-head"><h1>Reviews</h1></header><div className="page-scroll narrow wide">
      {!open.length && <Empty title="No open reviews">When somebody asks for a review of a model, it appears here.</Empty>}
      {open.map(r => { const m = ws.repo.as('model', r.modelId), decide = ws.access.can(m, 'manage'); return (
        <article key={r.id} className="review-item"><Avatar id={r.requestedBy} name={r.requestedName} size={32} /><div className="grow"><h2>{m && <ModelIcon type={m.type} size={17} />}<button className="link" onClick={() => { if (m) openModel(ws, m.id) }}>{m ? label(m) : 'Deleted model'}</button></h2><p className="muted">{r.requestedName} asked {ago(r.requestedAt)}</p>{r.note && <p>{r.note}</p>}
          <div className="row">{decide && <><Button kind="primary" onClick={() => setDeciding({ r, decision: 'publish' })}>Approve and publish</Button><Button onClick={() => setDeciding({ r, decision: 'approve' })}>Approve only</Button><Button onClick={() => setDeciding({ r, decision: 'reject' })}>Send back</Button></>}{m && portal?.models.some(x => x.id === m.id) && <Button kind="ghost" onClick={() => compare(r)}>See what changed</Button>}</div></div></article>) })}
      {past.length > 0 && <><h2 className="sub">Decided</h2><table className="table"><tbody>{past.slice(0, 50).map(r => <tr key={r.id}><td>{label(ws.repo.get(r.modelId)) || 'Deleted model'}</td><td><span className={`tag ${r.state === 'approved' ? 'added' : 'removed'}`}>{r.state === 'approved' ? 'Approved' : 'Sent back'}</span></td><td>{r.answer}</td><td className="muted">{r.decidedName}, {r.decidedAt && ago(r.decidedAt)}</td></tr>)}</tbody></table></>}
    </div>
      {deciding && <Decide {...deciding} onClose={() => setDeciding(undefined)} />}</section>
  )
}
function Decide({ r, decision, onClose }: { r: Review; decision: 'approve' | 'publish' | 'reject'; onClose: () => void }) {
  const ws = useWs(), [answer, setAnswer] = useState(''), verb = { approve: 'Approve', publish: 'Approve and publish', reject: 'Send back' }[decision]
  return <Dialog title={`${verb}: ${label(ws.repo.get(r.modelId))}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={decision === 'reject' && !answer.trim()} onClick={() => { void api('POST', `/databases/${ws.id}/reviews/${r.id}`, { decision, answer }).then(() => { toast(decision === 'reject' ? 'Sent back to the author' : decision === 'publish' ? 'Approved and published' : 'Approved', 'success'); onClose() }, (e: Error) => toast(e.message, 'error')) }}>{verb}</Button></>}><label className="field"><span className="field-label">{decision === 'reject' ? 'What needs to change' : 'Message'}</span><textarea data-autofocus rows={3} value={answer} onChange={e => setAnswer(e.target.value)} /></label></Dialog>
}
