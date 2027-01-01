import {useState} from 'react'
import {label} from '../lib/actions.ts'
import type {Workspace} from '../lib/workspace.ts'
import {Button, Dialog} from '../ui/ui.tsx'

export function SyncConflict({ws}:{ws:Workspace}) {
  const sync=ws.desktop!, conflict=sync.conflict
  const [show,setShow]=useState(false)
  if (!conflict) return null
  return <div className="offline">Synchronization paused · {conflict.edit.label} <Button small onClick={()=>setShow(true)}>Review changes</Button>
    {show && <Dialog title="Resolve saved edit" onClose={()=>setShow(false)} footer={<>
      <Button onClick={()=>sync.resolve('retry')}>Retry</Button>
      <Button onClick={()=>sync.resolve('server')}>Discard this edit</Button>
      {conflict.replacement && <Button kind="primary" disabled={ws.connection!=='online'} onClick={()=>sync.resolve('mine')}>Apply my edit</Button>}
    </>}>
      <p>{conflict.reason}</p>
      {conflict.fields.map((f,i)=><section className="notice" key={i}><strong>{label(ws.repo.get(f.item)) || f.item} · {f.field}</strong>
        <p>Before · {JSON.stringify(f.original)??'Empty'}</p><p>Server · {JSON.stringify(f.server)??'Empty'}</p><p>Mine · {JSON.stringify(f.local)??'Empty'}</p></section>)}
      {!conflict.fields.length && <details><summary>Saved changes</summary><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(conflict.edit.ops,null,2)}</pre></details>}
      <p>Closing keeps the local edit for later. Discarding removes this transaction and retries the remaining edits.</p>
    </Dialog>}
  </div>
}
