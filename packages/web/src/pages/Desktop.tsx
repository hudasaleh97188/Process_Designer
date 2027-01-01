import { useEffect, useRef, useState } from 'react'
import { Access, compose, createGroup, mergeEntities, nameOf, newId, Repo } from '@pd/core'
import { Cloud, HardDrive, Folder, ChevronRight, MoreHorizontal, FolderOpen } from 'lucide-react'
import { api, whenSignedOut, type DbInfo } from '../lib/api.ts'
import { overview, localUser, store, type Project, type Saved, type Snapshot } from '../lib/desktop.ts'
import { go, usePath } from '../lib/route.ts'
import { Workspace } from '../lib/workspace.ts'
import { createPrivate, downloadPrivate, restorePrivate } from '../lib/privateProject.ts'
import { Button, Dialog, Field, MenuButton } from '../ui/ui.tsx'
import { toast } from '../ui/toast.tsx'
import Database from './Database.tsx'
import Portal from './Portal.tsx'
import '../styles/desktop.css'

const problem = (e:unknown) => toast((e as Error).message,'error')
const open = (id:string) => go('/d/'+id)
export function Desktop() {
  const path=usePath()
  const [,area,id,...rest]=path.split('/')
  const [info,reload]=useState(overview)
  useEffect(()=>{
    const refresh=()=>{reload(overview());if(!location.pathname.startsWith('/d/local-'))go('/',true)}
    whenSignedOut(refresh)
    if (info.until) {
      const t=setTimeout(refresh,Math.max(0,info.until-Date.now()))
      return ()=>clearTimeout(t)
    }
  },[info.until])
  // Closed projects can still have durable work after a restart. Only one synchronizer owns each queue.
  useEffect(()=>{
    const running=new Map<string,Workspace>()
    const check=()=>{
      const account=overview()
      if (!account.user) return
      for (const db of account.cached ?? []) {
        if (area==='d' && id===db.id) continue
        if (!db.pending) {running.get(db.id)?.stop();running.delete(db.id);continue}
        if (!running.has(db.id)) {
          const ws=new Workspace(db.id,account.user)
          running.set(db.id,ws)
          ws.connect()
        }
      }
    }
    check()
    const timer=setInterval(check,5000)
    return ()=>{clearInterval(timer);for(const ws of running.values()) ws.stop()}
  },[area,id,info.user?.id,info.origin])
  const user=id?.startsWith('local-')?localUser:info.user
  if (id && user && area==='d') return <Database key={id} id={id} rest={rest} me={user} signOut={()=>go('/')} />
  if (id && info.user && area==='p') return <Portal id={id} modelId={rest[0]} me={info.user} />
  return <Projects key={info.user?.id} changed={()=>reload(overview())} />
}

function Projects({changed}:{changed:()=>void}) {
  const [info,setInfo]=useState(overview), [list,setList]=useState<DbInfo[]>()
  const [name,setName]=useState(''), [origin,setOrigin]=useState(''), [login,setLogin]=useState(''), [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false), [error,setError]=useState(''), [link,setLink]=useState<Project>()
  const [starting,setStarting]=useState(false), [offline,setOffline]=useState(false)
  const [rename,setRename]=useState<Project>(), [showArchive,setShowArchive]=useState(false)
  const chooser=useRef<HTMLInputElement>(null)
  const refresh=()=>{setInfo(overview());changed()}
  useEffect(()=>{
    if (!info.user) {setList(undefined);setOffline(false);return}
    let live=true
    const update=()=>api<DbInfo[]>('GET','/databases').then(rows=>{
      if(live){setList(rows);setInfo(overview());setOffline(false)}
    },()=>{if(live){setList(undefined);setInfo(overview());setOffline(true)}})
    void update()
    const t=setInterval(update,5000)
    return ()=>{live=false;clearInterval(t)}
  },[info.user?.id,info.origin])
  const local=()=>{
    if (!name.trim()) return
    try {open(createPrivate(name))} catch(e){problem(e)}
  }
  const auth=async()=>{
    setBusy(true);setError('')
    try {
      const res=await window.desktop!.request(info.user?'LOGOUT':'LOGIN','',{origin,login,password})
      if(res.status!==200) throw Error(res.data.error)
      setList(undefined)
      refresh()
    } catch(e){ setError((e as Error).message) }
    finally {setBusy(false);setPassword('')}
  }
  const practice=async()=>{
    setStarting(true);setError('')
    try {
      const res=await window.desktop!.request('PRACTICE','')
      if(res.status!==200) throw Error(res.data.error)
      refresh()
      open(res.data.id)
    } catch(e) {problem(e)}
    finally {setStarting(false)}
  }
  const cache=async(db:DbInfo)=>{
    setBusy(true)
    try {
      const snapshot=await api<Snapshot>('GET','/databases/'+db.id+'/sync')
      if (!snapshot.offline) throw Error('Offline access is disabled')
      const {pending}=store<Saved>('read',db.id)
      store('save',db.id,{snapshot,pending,name:db.name})
      refresh()
    } catch(e){problem(e)}
    finally {setBusy(false)}
  }
  const updatePrivate=(p:Project, update:{name?:string;archived?:boolean})=>{
    try {store('updatePrivate',p.id,update);setRename(undefined);refresh()} catch(e){problem(e)}
  }
  const company:Project[]=list ?? info.cached ?? []
  const archived=info.local.filter(p=>p.archived)
  const privateProjects=info.local.filter(p=>!p.archived).sort((a,b)=>(b.updated??0)-(a.updated??0))
  return <main className="workspace-home">
    <header><img width="30" height="30" src="/icon.svg" alt=""/> Process Designer<span className="grow"/><small>Desktop</small></header>
    <div className="workspace-intro"><h1>Your workspaces</h1><p>Create a private project or connect to your team’s repository.</p></div>
    {!info.user && <div className="practice-intro">
      <div><h2>Explore a working example</h2>
        <p>Try modeling, offline sync and publishing with a fictional company. Everything stays on this computer.</p>
        <Button busy={starting} disabled={busy} onClick={()=>void practice()}>{starting?'Opening practice…':'Open practice workspace'} <ChevronRight size={16}/></Button>
      </div>
      <svg className="practice-flow" viewBox="0 0 390 122" aria-hidden="true">
        <g fill="none" stroke="#a3ccff" strokeWidth="1.7">
          <path d="M34 62H65 M176 62H208 M252 62H273V26H300 M273 62V97H300"/>
          <path d="m60 58 5 4-5 4 M203 58l5 4-5 4 M295 22l5 4-5 4 M295 93l5 4-5 4"/>
        </g>
        <circle cx="19" cy="62" r="14" stroke="#62dacc" strokeWidth="2" fill="#17536c"/>
        <rect x="67" y="42" width="109" height="40" rx="7" fill="#e6efff"/>
        <path d="M230 40 252 62 230 84 208 62Z" fill="#f6d18d"/>
        <path d="m224 56 12 12m0-12-12 12" stroke="#634419" strokeWidth="2"/>
        <rect x="302" y="8" width="86" height="36" rx="7" fill="#a0e9db"/>
        <rect x="302" y="79" width="86" height="36" rx="7" fill="#e6efff"/>
        <g textAnchor="middle" fill="#122d57" fontWeight="600" fontSize="13"><text x="121" y="67">Check credit</text><text x="345" y="31">Confirm</text><text x="345" y="102">Review</text></g>
      </svg>
    </div>}
    <div className="workspace-columns">
      <section><h2><HardDrive size={20}/> On this computer</h2>
        <p>Private projects work without a connection.</p>
        <form className="row new-private" onSubmit={e=>{e.preventDefault();local()}}>
          <input className="grow" aria-label="Project name" required maxLength={200} placeholder="Project name" value={name} onChange={e=>setName(e.target.value)}/>
          <Button type="submit" kind="primary" disabled={!name.trim() || starting}>Create project</Button>
        </form>
        {privateProjects.map(p=><div className="project" key={p.id}>
          <button className="open-project" onClick={()=>open(p.id)}><Folder size={17}/><span>{p.name}
            {p.updated && <small>{p.models} {p.models===1?'model':'models'} · {new Date(p.updated).toLocaleString()}</small>}</span></button>
          {!info.practice && !!list?.length && <Button small onClick={()=>setLink(p)}>Link to server</Button>}
          <MenuButton align="end" className="icon-btn" label={'More for '+p.name} items={[
            {label:'Rename project',run:()=>setRename(p)},
            {label:'Save backup…',run:()=>{try{downloadPrivate(p)}catch(e){problem(e)}}},
            {label:'Archive project',run:()=>updatePrivate(p,{archived:true})},
          ]}><MoreHorizontal size={18}/></MenuButton>
        </div>)}
        <div className="private-tools">
          <input hidden ref={chooser} type="file" accept=".json" aria-label="Choose backup file" onChange={e=>{
            const file=e.target.files?.[0]; e.target.value=''
            if (file) void restorePrivate(file).then(open,problem)
          }}/>
          <button className="link" onClick={()=>chooser.current?.click()}><FolderOpen size={15}/>Restore a backup</button>
          {!!archived.length && <button className="link" aria-expanded={showArchive} onClick={()=>setShowArchive(!showArchive)}>Archived ({archived.length})</button>}
        </div>
        {showArchive && archived.map(p=><div className="project archive-entry" key={p.id}><span className="grow">{p.name}</span><Button small onClick={()=>updatePrivate(p,{archived:false})}>Unarchive</Button></div>)}
      </section>
      <section><h2><Cloud size={20}/> {info.practice?'Practice workspace':'Company server'}</h2>
      {!info.user ? <form className="stack" onSubmit={e=>{e.preventDefault();void auth()}}>
        <p>Sign in with your company account.</p>
        <Field label="Server address"><input type="url" placeholder="https://designer.example.com" required value={origin} onChange={e=>setOrigin(e.target.value)}/></Field>
        <Field label="User name"><input required autoComplete="username" value={login} onChange={e=>setLogin(e.target.value)}/></Field>
        <Field label="Password"><input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></Field>
        <Button kind="primary" busy={busy} disabled={starting} type="submit">Connect</Button>
      </form> : <>
        <p>{info.practice?'Fictional data · Saved on this computer':info.user.name+' · '+info.origin} <Button small busy={busy} onClick={()=>void auth()}>{info.practice?'Exit practice':'Sign out'}</Button></p>
        <p role="status">{info.practice?(info.paused?'Practice is offline. Reopen the example to reconnect.':'Reopen the example to continue. Exit practice to connect to a company.')
          :offline?'Cannot reach the server. Showing downloaded work. Retrying automatically.':!list?'Contacting server…':info.secure?'Offline access expires '+new Date(info.until!).toLocaleString():'Secure storage unavailable. Company work is online only.'}</p>
        {company.map(p=>{
          const saved=info.cached?.find(x=>x.id===p.id),db=list?.find(d=>d.id===p.id)
          return <div className="project" key={p.id}>
            <button className="open-project" onClick={()=>open(p.id)}><Folder size={17}/><span>{p.name}<small>{saved?(saved.pending?saved.pending+' pending':'Available offline'):'Online only'}</small></span><ChevronRight size={16}/></button>
            {!info.practice && (saved?<Button small disabled={!!saved.pending} onClick={()=>{try{store('forget',p.id);refresh()}catch(e){problem(e)}}}>Remove download</Button>:
              db?.offline&&info.secure&&<Button small busy={busy} onClick={()=>void cache(db)}>Make available offline</Button>)}
          </div>
        })}
        {list && !list.length && <p>No databases are available to this account.</p>}
      </>}
      {error && <p className="field-error" role="alert">{error}</p>}
      </section>
    </div>
    {link && list && !info.practice && <LinkProject local={link} list={list} close={()=>setLink(undefined)}/>}
    {rename && <Dialog title="Rename project" onClose={()=>setRename(undefined)} footer={<Button form="rename-project" type="submit" kind="primary" disabled={!rename.name.trim()}>Save name</Button>}>
      <form id="rename-project" onSubmit={e=>{e.preventDefault();if(rename.name.trim())updatePrivate(rename,{name:rename.name.trim()})}}>
        <Field label="New project name"><input data-autofocus required maxLength={200} value={rename.name} onChange={e=>setRename({...rename,name:e.target.value})}/></Field>
      </form>
    </Dialog>}
  </main>
}

function LinkProject({local,list,close}:{local:Project;list:DbInfo[];close:()=>void}) {
  const [db,setDb]=useState(list[0]!.id),[folder,setFolder]=useState(''),[target,setTarget]=useState<Snapshot>()
  const [busy,setBusy]=useState(false)
  const prepared=useRef<{db:string; folder:string; body:unknown} | undefined>(undefined)
  const [{snapshot}]=useState(()=>store<Saved>('read',local.id))
  const source=snapshot!.entities.filter(e=>e.kind!=='config' && e.kind!=='comment')
  useEffect(()=>{
    let live=true
    setTarget(undefined);setFolder('')
    api<Snapshot>('GET','/databases/'+db+'/sync').then(r=>{if(live)setTarget(r)},problem)
    return ()=>{live=false}
  },[db])
  const repo=new Repo(target?.entities ?? []), user=overview().user!
  const access=new Access(repo,target?.acl ?? [],user)
  const folders=repo.ofKind('group').filter(g=>access.can(g,'write'))
  const send=async()=>{
    setBusy(true)
    try {
      if (prepared.current?.db!==db || prepared.current.folder!==folder) {
        const ctx={locale:'en',user:user.name,userId:user.id}
        const {ops}=compose(repo,d=>{
          const groupId=createGroup(d,{name:local.name,parentId:folder},ctx)
          mergeEntities(d,source,{groupId,mode:'copy'})
        })
        if (ops.some(o=>o.t!=='add' && repo.has(o.id))) throw Error('Link would modify existing content')
        const before=repo.apply(ops,{strict:true})
        prepared.current={db,folder,body:{id:newId(),userId:user.id,label:'Linked '+local.name,ops,before}}
      }
      await api('POST','/databases/'+db+'/sync',prepared.current.body)
      toast('Created a shared draft. Continue editing in the company workspace.','success')
      open(db)
    } catch(e){problem(e);setBusy(false)}
  }
  return <Dialog title="Link a private project" onClose={close} footer={<><Button onClick={close}>Cancel</Button><Button kind="primary" busy={busy} disabled={!folder} onClick={()=>void send()}>Create shared drafts</Button></>}>
    <div className="stack">
      <Field label="Company database"><select value={db} onChange={e=>setDb(e.target.value)}>{list.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <Field label="Destination folder"><select value={folder} onChange={e=>setFolder(e.target.value)}><option value="">Choose a writable folder</option>{folders.map(g=><option key={g.id} value={g.id}>{repo.groupPath(g.id).reverse().map(x=>nameOf(x)).join(' / ')}</option>)}</select></Field>
      {target && !folders.length && <p role="alert">This account has no writable folder in this database.</p>}
      <p>A new folder “{local.name}” will inherit access from its parent. It will contain {source.filter(e=>e.kind==='model').length} models and {source.filter(e=>e.kind==='obj').length} objects with new identifiers.</p>
      <p>The private original stays separate. Comments, settings and approvals stay behind. Only edits made in the company workspace synchronize.</p>
    </div>
  </Dialog>
}
