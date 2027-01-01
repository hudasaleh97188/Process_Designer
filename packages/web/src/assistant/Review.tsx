import {useEffect,useMemo,useRef,useState} from 'react'
import {normalize,renderSvg, type Repo} from '@pd/core'
import {compare,type SimilarityCandidate} from '@pd/core/assistant/compare'
import {preview,resources} from '@pd/core/assistant/compile'
import {fields,flowProblems,gateway,type ProposalStep,type ProcessProposal} from '@pd/core/assistant/proposal'
import {activeFilter} from '../canvas/ops.ts'
import {label,openModel,targetFolder} from '../lib/actions.ts'
import {useWs} from '../lib/hooks.ts'
import {ui} from '../lib/ui.ts'
import {FolderSelect} from '../shell/Dialogs.tsx'
import {profileFor} from '../shell/Designer.tsx'
import {Button,Field} from '../ui/ui.tsx'

export interface LibraryItem {id:string;model:ProcessProposal}
export function PreviewImage({repo,id,title,locale}:{repo:Repo;id:string;title:string;locale:string}){
  const [large,zoom]=useState(false)
  const url=useMemo(()=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(renderSvg(repo,id,{locale,background:'#ffffff'})),[repo,id,locale])
  return <section><h3>{title}</h3><div className={'ai-drawing'+(large?' expanded':'')}><button type="button" title="Toggle zoom" onClick={()=>zoom(!large)}><img alt={title} src={url}/></button></div></section>
}

export function Walkthrough({process}:{process:ProcessProposal}){
  const [trail,set]=useState<string[]>([])
  const step=process.steps.find(s=>s.key===trail.at(-1))??process.steps.find(s=>s.kind==='start')
  if(!step)return null
  return <details className="ai-card"><summary>Walk through a scenario</summary>
    <p>{trail.length?trail.map(id=>process.steps.find(s=>s.key===id)?.label).join(' → '):'Start at the first event. Choose one possible path at a time.'}</p>
    <h3 dir="auto">{step.label} {step.role?' · '+step.role:''}</h3>
    {step.kind==='and'&&<small>These paths run in parallel. Inspect each separately.</small>}
    <div className="row">{step.next.map(e=><Button key={e.to} small onClick={()=>set(t=>[...t,e.to])}>{e.condition||'Next'} → {process.steps.find(s=>s.key===e.to)?.label}</Button>)}
    <Button small kind="ghost" onClick={()=>set([])}>Restart</Button></div>
  </details>
}

interface Props {
  proposal:ProcessProposal; library:LibraryItem[]; matches:SimilarityCandidate[]; initial:string
  revise:(p:ProcessProposal)=>void; edit:(p:ProcessProposal)=>void; back:()=>void; source:Map<string,string>; warnings:string[]
}
export function Review({proposal,library,matches,initial,revise,edit,back,source,warnings}:Props){
  const ws=useWs(), locale=ws.ctx().locale,filter=activeFilter(ws)
  const [origin]=useState(ws.seq)
  const [master,choose]=useState(initial)
  const base=library.find(m=>m.id===master)?.model
  const comparison=useMemo(()=>base?compare(base,proposal):undefined,[base,proposal])
  const [picks,pick]=useState(new Set<string>()),[reuse,setReuse]=useState(new Set<string>())
  const [title,setTitle]=useState(proposal.name+(initial?' · Revision':''))
  const [folder,setFolder]=useState(()=>targetFolder(ws))
  const [type,setType]=useState<'bpmn'|'epc'>(()=>ws.repo.as('model',initial)?.type==='epc'||(filter.modelTypes&&!filter.modelTypes.includes('bpmn'))?'epc':'bpmn')
  const [confirmed,confirm]=useState(false),[error,fail]=useState('')
  const [ready,setReady]=useState<Awaited<ReturnType<typeof preview>>>()
  const view=useRef<HTMLDivElement>(null)
  useEffect(()=>{view.current?.closest('.dialog-body')?.scrollTo(0,0)},[!!ready])
  const [busy,setBusy]=useState(false)
  const process=useMemo(()=>({...(comparison?.combine(picks)??proposal),name:title}),[comparison,picks,proposal,title])
  const problems=flowProblems(process)
  const reuseChoices=useMemo(()=>resources(ws.repo,process,locale),[ws,process,locale])
  const [answers,answer]=useState<string[]>([])
  const [ack,accept]=useState(false)
  const unresolved=proposal.questions.length>0&&!ack
  const selected=(id:string)=>{
    choose(id);pick(new Set());setReuse(new Set());fail('');confirm(false)
    setTitle(proposal.name+(id?' · Revision':''))
    const t=ws.repo.as('model',id)?.type
    if(t==='bpmn'||t==='epc')setType(t)
  }
  const change=(key:string,field:string,value:string)=>{
    edit({...proposal,steps:proposal.steps.map(s=>s.key===key?{...s,[field]:value}:s)})
    pick(new Set());setReuse(new Set())
  }
  const route=(step:ProposalStep,next:ProposalStep['next'])=>{
    edit({...proposal,steps:proposal.steps.map(s=>s===step?{...s,next}:s)})
    pick(new Set());setReuse(new Set())
  }
  const build=async()=>{
    setBusy(true);fail('');confirm(false)
    try{
      if(ws.seq!==origin)throw Error('Your project changed. Close and compare again.')
      const draft=ack?{...process,purpose:[process.purpose,'Open questions',...proposal.questions.map((q,i)=>answers[i]?q+' — '+answers[i]:q)].join('\n')}:process
      const prepared=await preview(ws.repo,draft,{ctx:ws.ctx(),groupId:folder,type,master:master||undefined,reuse,filter,profile:profileFor(ws)})
      setReady(prepared)
    }catch(e){fail((e as Error).message)}
    finally{setBusy(false)}
  }
  const save=()=>{
    if(!ready||!confirmed||ready.issues.some(i=>i.severity==='error'))return
    try{
      if(ws.seq!==origin || !ws.desktop?.local || !ws.access.can(ws.repo.need('group',folder),'write'))throw Error('Project access or content changed. Compare again.')
      ws.commit(master?'Created combined draft':'Created assisted draft',ready.ops)
      ui.close();openModel(ws,ready.id)
    }catch(e){fail((e as Error).message)}
  }
  const footerError=error&&<p role="alert">{error}</p>
  if(ready)return <div ref={view} className="ai-stack">
    <div className="ai-row"><Button onClick={()=>setReady(undefined)}>← Change selection</Button><h2 dir="auto">{title}</h2>
      <span className="ai-tag">{type.toUpperCase()} · {ready.issues.length} checks to review</span></div>
    <div className={master?'ai-grid':''}>
      {master&&<PreviewImage title="Existing process" id={master} repo={ws.repo} locale={locale}/>}
      <PreviewImage title="New draft" id={ready.id} repo={ready.repo} locale={locale}/>
    </div>
    {comparison&&<div className="ai-diff">
      <div><b>Selected change</b><b>Existing</b><b>New draft</b></div>
      {comparison.changes.filter(c=>picks.has(c.id)).map(c=><div key={c.id}>
        <span>{c.description}</span><span dir="auto">{c.before||'—'}</span><span dir="auto">{c.after||'—'}</span>
      </div>)}
    </div>}
    <Walkthrough process={process}/>
    <small>Source IDs are saved in the new model’s Remark. Review assumptions against the original procedure before sharing.</small>
    {!ready.issues.length&&<p className="ai-ok">No model issues detected. Confirm the business rules and every decision path.</p>}
    {ready.issues.map((issue,i)=><p key={i} className={issue.severity==='error'?'ai-error':'ai-warning'}><strong>{issue.severity}</strong> · {issue.message}</p>)}
    {footerError}
    <label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/> I reviewed the diagram, assumptions and exceptions. Save a separate draft.</label>
    <div className="ai-row"><Button kind="primary" onClick={save} disabled={!confirmed||ready.issues.some(i=>i.severity==='error')}>{master?'Create combined draft':'Save new draft'}</Button>
      <span className="muted">Originals stay unchanged. Undo with Ctrl Z.</span></div>
  </div>
  return <div ref={view} className="ai-stack">
    <div className="ai-row"><Button onClick={back}>← Source</Button><h2>Review the proposal</h2>
      <Button onClick={()=>revise(proposal)}>Refine with AI</Button></div>
    <div className="ai-grid three">
      <Field label="Draft name"><input value={title} dir="auto" onChange={e=>setTitle(e.target.value)}/></Field>
      <Field label="Diagram"><select value={type} onChange={e=>setType(e.target.value as typeof type)}><option value="bpmn">Task flow · BPMN</option><option value="epc">Events and actions · EPC</option></select></Field>
      <Field label="Destination"><FolderSelect value={folder} onChange={setFolder}/></Field>
    </div>
    {proposal.purpose&&<p dir="auto">{proposal.purpose}</p>}
    {warnings.concat(proposal.assumptions).map((a,i)=><p key={i} className="ai-warning">Review · {a}</p>)}
    {proposal.questions.length>0&&<div className="ai-card ai-stack"><h3>Clarifications</h3>
      {proposal.questions.map((q,i)=><Field key={i} label={q}><input dir="auto" placeholder="Answer to include when refining" value={answers[i]??''} onChange={e=>{const a=[...answers];a[i]=e.target.value;answer(a)}}/></Field>)}
      <div className="ai-row"><Button onClick={()=>revise({...proposal,questions:proposal.questions.map((q,i)=>q+' — '+(answers[i]||'Unanswered'))})}>Refine with answers</Button>
      <label><input type="checkbox" checked={ack} onChange={e=>accept(e.target.checked)}/> Keep open questions in the draft description</label></div>
    </div>}
    <details className="ai-card" open={!base}><summary>Proposed steps · {proposal.steps.length}</summary>
      {proposal.steps.map((s,i)=><div className="ai-step" key={s.key}>
        <span>{i+1} · {s.kind}</span>
        <div><input aria-label={'Step '+(i+1)} value={s.label} dir="auto" onChange={e=>change(s.key,'label',e.target.value)}/>
          {s.next.length>0&&<small>{s.next.map(e=>(e.condition?e.condition+' ':'')+'→ '+(proposal.steps.find(t=>t.key===e.to)?.label??'?')).join(' / ')}</small>}
          {s.kind!=='end'&&<details>
            <summary>Edit routing</summary>
            {s.next.map((edge,j)=><div key={j} className="ai-route">
              <input aria-label={'Condition '+(i+1)+' / '+(j+1)} dir="auto" placeholder="Condition" maxLength={400} value={edge.condition}
                onChange={e=>route(s,s.next.map(x=>x===edge?{...x,condition:e.target.value}:x))}/>
              <select aria-label={'Destination '+(i+1)+' / '+(j+1)} value={edge.to} onChange={e=>route(s,s.next.map(x=>x===edge?{...x,to:e.target.value}:x))}>
                <option value="">Choose next step</option>
                {proposal.steps.map((t,k)=>t!==s&&t.kind!=='start'&&<option key={t.key} value={t.key}>{k+1} · {t.label}</option>)}
              </select>
              <Button small onClick={()=>route(s,s.next.filter(x=>x!==edge))}>Remove</Button>
            </div>)}
            {(!s.next.length||gateway(s)&&s.next.length<15)&&<Button small onClick={()=>route(s,[...s.next,{to:'',condition:''}])}>Add connection</Button>}
          </details>}
          <small dir="auto">{source.get(s.source)?s.source+' · '+source.get(s.source):s.source||'Inferred · confirm against your source'}</small>
        </div>
        {s.kind==='task'?<details><summary>{s.role||'Set details'}{s.system?' · '+s.system:''}</summary>
          {fields.map(f=><Field key={f} label={f}><input dir="auto" value={s[f]} onChange={e=>change(s.key,f,e.target.value)}/></Field>)}</details>:<span/>}
      </div>)}
    </details>
    {!!library.length&&<section className="ai-stack">
      <h3>Compare with this project</h3>
      <div className="ai-grid three">{matches.map(m=><button className="ai-choice" key={m.id} aria-pressed={master===m.id} onClick={()=>selected(m.id)}>
        <strong dir="auto">{m.name}</strong><small>{m.score>=.7?'Strong':m.score>=.36?'Possible':'Weak'} match · {m.reasons.join(', ')}</small></button>)}</div>
      <div className="ai-row"><select aria-label="Compare with" value={master} onChange={e=>selected(e.target.value)}>
        <option value="">Create independently</option>
        {library.map(m=><option key={m.id} value={m.id}>{m.model.name}</option>)}</select>
        {master&&<Button onClick={()=>{ui.close();openModel(ws,master)}}>Open existing</Button>}
      </div>
    </section>}
    {comparison&&base&&<div className="ai-stack">
      <p className="ai-warning">A linked variant starts with the existing flow. Choose changes to apply. Steps and connections that depend on each other move together. Layout, lanes, annotations, assignments and custom symbols are not copied. Review the new drawing.</p>
      <div className="ai-row"><Button small onClick={()=>{pick(new Set(comparison.changes.map(c=>c.id)));setReuse(new Set())}}>Select all changes</Button>
        <Button small onClick={()=>{pick(new Set());setReuse(new Set())}}>Keep existing</Button><strong>{picks.size} of {comparison.changes.length} selected</strong></div>
      <div className="ai-diff">
        <div><b>Change</b><b>Existing · {base.name}</b><b>Proposed · {proposal.name}</b></div>
        {comparison.changes.map(c=><label key={c.id} data-kind={c.kind}>
          <span><input type="checkbox" checked={picks.has(c.id)} onChange={()=>{const next=new Set(picks);if(!next.delete(c.id))next.add(c.id);pick(next);setReuse(new Set())}}/><b>{c.kind}</b> · {c.description}</span>
          <span dir="auto">{c.before||'—'}</span><span dir="auto">{c.after||'—'}</span>
        </label>)}
      </div>
      {!comparison.changes.length&&<p>No changes to the supported process fields. Open the existing process to avoid a duplicate.</p>}
    </div>}
    {!!reuseChoices.length&&<div className="ai-stack"><h3>Use existing definitions?</h3><p>By default, Designer makes independent copies. Changes to reused definitions can affect multiple processes.</p>
      {reuseChoices.map(r=><Field key={r.field+r.name} label={r.field+' · '+r.name}>
        <select value={r.ids.find(id=>reuse.has(id))??''} onChange={e=>{const next=new Set(reuse);for(const id of r.ids)next.delete(id);if(e.target.value)next.add(e.target.value);setReuse(next)}}>
          <option value="">Create a separate definition</option>
          {r.ids.map(id=><option key={id} value={id}>Reuse {ws.repo.groupPath(ws.repo.need('obj',id).groupId).reverse().map(label).join(' / ')} · {id.slice(0,8)}</option>)}
        </select></Field>)}</div>}
    {problems.map(m=><p key={m} role="alert">{m}</p>)}
    {footerError}
    <div className="ai-row"><Button kind="primary" disabled={!folder||!!problems.length||unresolved||!!master&&!picks.size} busy={busy} onClick={()=>void build()}>Preview and validate</Button>
      <span className="muted">{!!master&&!picks.size?'Select changes above or create independently.':normalize(title)===normalize(base?.name??'')?'Choose a distinct name to identify this draft.':'Nothing has been saved.'}</span></div>
  </div>
}
