import { useState } from 'react'
import { Check, CornerDownRight, RotateCcw, Trash2 } from 'lucide-react'
import { atLeast, newId, type CommentEntity, type Id } from '@pd/core'
import { ago, useTopics, useWs } from '../lib/hooks.ts'
import { Avatar, Button, Checkbox, IconButton } from '../ui/ui.tsx'

export function Comments({ targetId }: { targetId: Id }) {
  const ws = useWs(), [done, setDone] = useState(false)
  useTopics(['kind:comment'])
  const all = ws.repo.commentsOn(targetId).filter(c => !c.replyTo).sort((a, b) => b.at - a.at), open = all.filter(c => c.status === 'open'), rest = all.filter(c => c.status !== 'open')
  const may = ws.access.can(ws.repo.get(targetId), 'comment')
  return (
    <div className="stack">
      {may && <Write targetId={targetId} />}
      {open.map(c => <Thread key={c.id} c={c} may={may} />)}
      {!all.length && <p className="muted">No comments yet.</p>}
      {rest.length > 0 && <Checkbox checked={done} onChange={setDone}>Show {rest.length} closed</Checkbox>}
      {done && rest.map(c => <Thread key={c.id} c={c} may={may} />)}
    </div>
  )
}
function Write({ targetId, replyTo, onDone }: { targetId: Id; replyTo?: Id; onDone?: () => void }) {
  const ws = useWs(), [text, setText] = useState(''), [proposal, setProposal] = useState(false)
  const send = () => {
    if (!text.trim()) return
    const c: CommentEntity = { kind: 'comment', id: newId(), targetId, type: proposal ? 'proposal' : 'comment', status: 'open', text: text.trim(), authorId: ws.me.id, author: ws.me.name, at: Date.now(), ...(replyTo ? { replyTo } : {}) }
    ws.run(replyTo ? 'Replied' : proposal ? 'Proposed a change' : 'Commented', d => { d.add(c); return true }); setText(''); setProposal(false); onDone?.()
  }
  return (
    <div className="comment-write">
      <textarea rows={replyTo ? 2 : 3} aria-label={replyTo ? 'Reply' : 'Comment'} placeholder={replyTo ? 'Reply' : proposal ? 'What should change, and why?' : 'Write a comment'} autoFocus={!!replyTo} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); if (e.key === 'Escape') onDone?.() }} />
      {(text || replyTo) && <div className="row">{!replyTo && <Checkbox checked={proposal} onChange={setProposal}>This is a change proposal</Checkbox>}<span className="grow" />{onDone && <Button small kind="ghost" onClick={onDone}>Cancel</Button>}<Button small kind="primary" onClick={send} disabled={!text.trim()}>{replyTo ? 'Reply' : proposal ? 'Propose' : 'Comment'}</Button></div>}
    </div>
  )
}
function Thread({ c, may }: { c: CommentEntity; may: boolean }) {
  const ws = useWs(), [reply, setReply] = useState(false)
  const target = ws.repo.get(c.targetId), decides = ws.access.can(target, 'write') && atLeast(ws.access.of(target), 'write')
  const set = (status: CommentEntity['status'], l: string) => ws.run(l, d => { d.set(c.id, 'status', status); return true })
  const one = (q: CommentEntity) => <div key={q.id} className="comment"><Avatar id={q.authorId} name={q.author} size={22} /><div><p><strong>{q.author}</strong> <span className="muted">{ago(q.at)}</span></p><p className="comment-text" dir="auto">{q.text}</p></div>{q.authorId === ws.me.id && <IconButton label="Delete" onClick={() => ws.run('Deleted comment', d => { d.del(q.id); return true })}><Trash2 size={13} /></IconButton>}</div>
  return (
    <article className={`thread ${c.status}`}>
      {c.type === 'proposal' && <p className="thread-kind">{{ open: 'Change proposal', accepted: 'Accepted proposal', rejected: 'Rejected proposal', done: 'Closed proposal' }[c.status]}</p>}
      {one(c)}{ws.repo.repliesTo(c.id).sort((a, b) => a.at - b.at).map(one)}
      {reply ? <Write targetId={c.targetId} replyTo={c.id} onDone={() => setReply(false)} /> : may && <div className="row">
        <Button small kind="ghost" onClick={() => setReply(true)}><CornerDownRight size={13} />Reply</Button>
        {c.status === 'open' ? (c.type === 'proposal' && decides ? <><Button small kind="ghost" onClick={() => set('accepted', 'Accepted proposal')}>Accept</Button><Button small kind="ghost" onClick={() => set('rejected', 'Rejected proposal')}>Reject</Button></> : (decides || c.authorId === ws.me.id) && <Button small kind="ghost" onClick={() => set('done', 'Closed comment')}><Check size={13} />Close</Button>) : <Button small kind="ghost" onClick={() => set('open', 'Reopened comment')}><RotateCcw size={13} />Reopen</Button>}
      </div>}
    </article>
  )
}
