import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight, BookOpen, FileText, FolderSearch, Settings2, Sparkles, Upload} from 'lucide-react'
import {stepsOf} from '@pd/core'
import {fromLines,fromModel,parseProposal,type ProcessProposal} from '@pd/core/assistant/proposal'
import {rank,searchText,sourceQuery,type SimilarityCandidate} from '@pd/core/assistant/compare'
import type {Procedure} from '@pd/core/assistant/word'
import {useWs} from '../lib/hooks.ts'
import {openModel} from '../lib/actions.ts'
import {ui} from '../lib/ui.ts'
import {Button,Dialog,Field} from '../ui/ui.tsx'
import {Settings} from './Settings.tsx'
import {Review,Walkthrough} from './Review.tsx'
import {example,exampleText,forProject,loadFile,request,type Provider,type Submission} from './client.ts'
import './assistant.css'

const help={
  start:'The trigger that starts a process. Example: a claim arrives.',
  end:'An outcome that ends a path, such as payment sent or a request declined.',
  task:'Work done by a person or system. Use an action and an object, such as Review claim.',
  event:'An event records something that happened, such as a document arriving.',
  xor:'An exclusive decision takes one path. A claim can be approved or declined. Label each outcome.',
  and:'A parallel split starts every path. A parallel join waits until all incoming paths finish.',
  or:'An inclusive decision can take more than one path, depending on which conditions apply.'
}
type Tab='Create'|'Find'|'Coach'
const empty={blocks:[],warnings:[]}
export default function Assistant(){
  const ws=useWs(), locale=ws.ctx().locale
  const service=useMemo(()=>forProject(ws.id),[ws])
  const library=useMemo(()=>ws.repo.ofKind('model').filter(m=>['epc','bpmn','epcLanes'].includes(m.type)&&ws.access.can(m,'read'))
    .map(m=>({id:m.id,model:fromModel(ws.repo,m.id,locale)})),[ws,ws.repo.revision,locale])
  const active=library.find(m=>m.id===ui.get().active)
  const [tab,navigate]=useState<Tab>('Create'),[settings,configure]=useState(false)
  const [provider,update]=useState<Provider>({hasKey:false,used:0,secure:false})
  const [error,fail]=useState(''),[busy,status]=useState(''),[notice,note]=useState('')
  const [procedure,load]=useState<Procedure>(empty),[selected,select]=useState(new Set<string>())
  const [fromSource,markSource]=useState(false)
  const [name,title]=useState(''),[text,write]=useState(''),[query,find]=useState(''),[fileName,file]=useState('')
  const [context,base]=useState<ProcessProposal>(),[original,master]=useState('')
  const [pending,review]=useState<Submission>(),[consent,confirm]=useState(false)
  const [proposal,set]=useState<ProcessProposal>(),[matches,results]=useState<SimilarityCandidate[]>([])
  const [answer,reply]=useState<{answer:string;references:string[]}>()
  const [question,ask]=useState('Explain this process and tell me what is missing.')
  const [focus,focusOn]=useState(active?.id??library[0]?.id??'')
  const coach=library.find(i=>i.id===focus)
  const [symbol,teach]=useState<keyof typeof help>(()=>{
    const sel=ui.get().selection[0]
    return active?.model.steps[stepsOf(ws.repo,active.id,locale).findIndex(s=>s.occId===sel)]?.kind??'xor'
  })
  const [lines,asLines]=useState(false)
  const controller=useRef<AbortController|undefined>(undefined)
  const input=useRef<HTMLInputElement>(null),root=useRef<HTMLDivElement>(null)
  const chosen=procedure.blocks.filter(s=>selected.has(s.id))
  const references=new Map(chosen.map(s=>[s.id,s.text]))
  references.set('description',text)
  const refresh=()=>void service<Provider>('settings').then(update).catch(e=>fail(e.message))
  useEffect(()=>{refresh();return ()=>{controller.current?.abort();void service('cancel').catch(()=>{})}},[service])
  useEffect(()=>{root.current?.parentElement?.scrollTo(0,0)},[settings,tab,!!proposal,!!pending,!!busy])
  const cancel=()=>{controller.current?.abort();status('');void service('cancel').catch(()=>{})}
  const run=async(message:string,fn:(signal:AbortSignal)=>Promise<void>)=>{
    const c=new AbortController()
    controller.current=c;fail('');note('');status(message)
    try{await fn(c.signal)}catch(e){if(!c.signal.aborted)fail((e as Error).message)}
    finally{if(controller.current===c){status('');refresh()}}
  }
  const compare=async(p:ProcessProposal,signal:AbortSignal)=>{
    let scores:number[]=[]
    if(library.length)try{
      const texts=library.map(m=>searchText(m.model))
      for(let i=0;i<texts.length;i+=500){
        scores.push(...await service<number[]>('search',{query:searchText(p),texts:texts.slice(i,i+500)}))
        signal.throwIfAborted()
      }
    }catch{scores=[];note('Semantic search unavailable. Showing local word and structure matches.')}
    signal.throwIfAborted()
    results(rank(p,library,scores))
  }
  const ready=async(p:ProcessProposal,signal:AbortSignal)=>{
    await compare(p,signal);signal.throwIfAborted();set(p)
  }
  const read=(f:File)=>run('Reading on this computer…',async signal=>{
    const doc=await loadFile(f,signal)
    signal.throwIfAborted()
    load(doc);select(new Set(doc.blocks.map(s=>s.id)));file(f.name);asLines(false)
  })
  const prepare=(action:Submission['action'],instruction:string,process?:ProcessProposal)=>{
    try {
      fail('');confirm(false)
      const b=action==='generate'?chosen:[]
      if(!provider.vision&&b.some(s=>s.kind==='Picture'))throw Error('The active model is text only. Deselect pictures or test image support in AI settings.')
      review(request(action,instruction,b,!!provider.vision,process))
    }catch(e){fail((e as Error).message)}
  }
  const send=()=>run('Waiting for '+provider.model+'…',async signal=>{
    if(!pending||!consent)return
    const result=await service<Record<string,unknown>>(pending.action,{input:pending.input,images:pending.images,
      version:provider.version,confirmed:true,synthetic:provider.profile==='openrouter'})
    signal.throwIfAborted()
    const refs=new Set(pending.references)
    if(pending.action==='generate'){
      const p=parseProposal(result,refs)
      status('Finding similar processes in this project…')
      await ready(p,signal);review(undefined)
    }else{
      if(typeof result.answer!=='string'||!result.answer.trim()||result.answer.length>16000||!Array.isArray(result.references)||result.references.length>80||!result.references.every(r=>typeof r==='string'&&refs.has(r)))
        throw Error('The assistant returned invalid references. Try again.')
      reply({answer:result.answer,references:result.references});review(undefined)
    }
  })
  const startOver=()=>{base(undefined);master('');load(empty);file('');write('');title('');asLines(false);note('');fail('')}
  const open=(id:string)=>{ui.close();openModel(ws,id)}
  const providerButton=<Button small onClick={()=>{fail('');configure(true)}}><Settings2 size={14}/>AI settings</Button>
  const verification=!provider.verified&&<div className="ai-row ai-note"><span>Connect a model in AI settings for document drafting. Examples, lists and search work offline.</span></div>
  const modify=(p:ProcessProposal,id:string,refine=false)=>{
    if(!refine)startOver()
    else{load(empty);file('');note('Only the proposal and your changes will be sent for refinement.');fail('')}
    set(undefined);navigate('Create');master(id);base(p)
    write(p.questions.length?'Revise the proposal using my answers. Keep unresolved questions.':'')
  }
  const top=<div className="ai-row ai-nav">
    {([['Create',Sparkles],['Find',FolderSearch],['Coach',BookOpen]] as const).map(([t,Icon])=>
      <Button key={t} aria-pressed={t===tab} onClick={()=>{navigate(t);reply(undefined);markSource(false);results([]);fail('');note('')}}><Icon size={15}/>{t}</Button>)}
    <span className="grow"/><small>{provider.verified?provider.model+' · '+provider.used+'/'+provider.limit:'This private project'}</small>{providerButton}
  </div>
  return <Dialog title="Designer AI" width={970} tall onClose={ui.close}>
    <div className="assistant ai-stack" ref={root}>
      {error&&<p role="alert">{error}</p>}{notice&&<p className="ai-warning">{notice}</p>}
      {busy?<div className="ai-busy"><Sparkles size={30}/><h2 role="status">{busy}</h2><Button onClick={cancel}>Cancel</Button></div>
      :settings?<Settings service={service} value={provider} change={update} close={()=>configure(false)}/>
      :pending?<div className="ai-stack">
        <div className="ai-row"><Button onClick={()=>review(undefined)}>← Back</Button><h2>Review before sending</h2></div>
        <div className="ai-card"><h3>{provider.model}</h3><p>{provider.base}/chat/completions</p>
          <p>The content below travels to this endpoint with the assistant instructions. No project library or Word file is attached. Pictures may contain metadata.</p></div>
        <pre className="ai-payload" dir="auto">{pending.input}</pre>
        {pending.images.map((s,i)=><img className="ai-source" key={i} src={s} alt={'Selected visual '+(i+1)}/>)}
        <label className={provider.profile==='openrouter'?'ai-warning':'ai-note'}>
          <input type="checkbox" checked={consent} onChange={e=>confirm(e.target.checked)}/>
          {provider.profile==='openrouter'?' I confirm this is synthetic test content and authorize sharing it with OpenRouter and its inference provider.':' I approve sending the displayed content to this endpoint.'}</label>
        <div className="ai-row"><Button kind="primary" disabled={!consent} onClick={()=>void send()}>Send request</Button>
          <Button onClick={()=>review(undefined)}>Cancel</Button><small>No automatic retries.</small></div>
      </div>
      :proposal?<Review proposal={proposal} initial={original} library={library} matches={matches}
        warnings={procedure.warnings} source={references} edit={set} revise={p=>modify(p,original,true)} back={()=>set(undefined)}/>
      :<>{top}
        {tab==='Create'&&<>
          <div className="ai-intro">
            <div><span className="ai-kicker">ASSISTED DESIGN</span><h1>{context?'Revise a process':'What would you like to design?'}</h1>
              <p>{context?'Describe a change to '+context.name+'. The original stays intact.':'Start with a document, describe the work or explore a complete sample.'}</p></div>
            <svg width="176" height="90" viewBox="0 0 176 90" aria-hidden="true"><path d="M19 45H110V17H140M110 45V73H140" fill="none" stroke="#a8caed" strokeWidth="2"/><circle cx="11" cy="45" r="8" stroke="#60dfce" strokeWidth="2" fill="#183755"/><rect x="34" y="30" width="48" height="30" rx="7" fill="#d7e8fc"/><path d="M110 29L126 45 110 61 94 45Z" fill="#ffd087"/><rect x="139" y="5" width="36" height="24" rx="6" fill="#97dfce"/><rect x="139" y="61" width="36" height="24" rx="6" fill="#d7e8fc"/></svg>
          </div>
          {!context?<div className="ai-grid three">
            <button className="ai-choice" onClick={()=>input.current?.click()}><Upload size={18}/><strong>Open document</strong><small>Word (.docx), PNG or JPEG</small></button>
            <button className="ai-choice" aria-pressed={lines} onClick={()=>{asLines(!lines);load(empty);file('')}}><FileText size={18}/><strong>Build from a list</strong><small>One task per line · Offline</small></button>
            <button className="ai-choice" onClick={()=>{startOver();write(exampleText);void run('Checking your project…',s=>ready(structuredClone(example),s))}}><BookOpen size={18}/><strong>Try an example</strong><small>Travel expenses · Offline</small></button>
          </div>:<div className="ai-row"><strong>Based on {context.name}</strong><Button small onClick={startOver}>Start over</Button></div>}
          <input ref={input} hidden type="file" accept=".docx,.png,.jpg,.jpeg" aria-label="Source document" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void read(f)}}/>
          {fileName&&<div className="ai-stack">
            <div className="ai-row"><h3>{fileName} · {chosen.length} of {procedure.blocks.length} sections</h3><span className="grow"/>
              <Button small onClick={()=>select(new Set(procedure.blocks.map(b=>b.id)))}>All</Button><Button small onClick={()=>select(new Set())}>None</Button>
              <Button small onClick={()=>{load(empty);file('')}}>Remove</Button></div>
            {procedure.warnings.map(w=><p key={w} className="ai-warning">{w}</p>)}
            <div className="ai-list">{procedure.blocks.map(b=><label key={b.id}><input type="checkbox" checked={selected.has(b.id)} onChange={()=>{const next=new Set(selected);if(!next.delete(b.id))next.add(b.id);select(next)}}/>
              <span><small>{b.id} · {b.kind}{b.drawing?' · Approximate positions':''}</small><span dir="auto">{b.text}</span>
                {b.image&&<img className="ai-source" src={b.image} alt={b.id}/>}</span></label>)}</div>
          </div>}
          {lines&&<Field label="Process name"><input value={name} dir="auto" onChange={e=>title(e.target.value)}/></Field>}
          <Field label={lines?'Task | Role | System':context?'Requested changes':'Describe your process or add instructions'}>
            <textarea dir="auto" rows={4} value={text} onChange={e=>write(e.target.value)}
              placeholder={lines?'Review invoice | Buyer | Finance system\nApprove payment | Manager':context?'Add a rejection path that returns the request to the employee.':'An employee submits a claim. The manager checks receipts. If approved, Finance pays the claim…'}/></Field>
          {lines?<div className="ai-row"><Button kind="primary" disabled={!name.trim()||!text.trim()} onClick={()=>void run('Checking your project…',s=>ready(fromLines(name,text),s))}>Prepare draft</Button>
            <Button onClick={()=>asLines(false)}>Use AI instead</Button></div>
          :<>{verification}<div className="ai-row">
            <Button kind="primary" disabled={!provider.verified} onClick={()=>prepare('generate',text,context)}>Review AI request <ArrowRight size={15}/></Button>
            {!context&&!!library.length&&<Button disabled={!text.trim()&&!chosen.some(b=>b.kind!=='Picture')} onClick={()=>{
              const search=sourceQuery(chosen,text)
              void run('Finding similar processes on this computer…',async signal=>{
                await compare(search,signal)
                markSource(true);find(search.name);navigate('Find')
              })
            }}>Find similar locally</Button>}
            {active&&!context&&<Button onClick={()=>modify(active.model,active.id)}>Improve open process</Button>}
            {!context&&!fileName&&<Button kind="ghost" onClick={()=>write(exampleText)}>Fill sample text</Button>}</div></>}
        </>}
        {tab==='Find'&&<>
          <h2>Does this process already exist?</h2><p>Search {library.length} EPC and BPMN models in this private project. Search runs on this computer.</p>
          {fromSource&&<div className="ai-row ai-note">Searched the first 1,200 characters of selected text. Pictures stay out of this search.
            <Button onClick={()=>{navigate('Create');markSource(false)}}>Back to source</Button></div>}
          <form className="ai-row" onSubmit={e=>{e.preventDefault();markSource(false);void run('Searching this project…',s=>compare({name:query,purpose:'',steps:[],questions:[],assumptions:[]},s))}}>
            <input className="grow" aria-label="Find a process" placeholder="Try employee onboarding or approving an invoice" dir="auto" value={query} onChange={e=>find(e.target.value)}/>
            <Button kind="primary" type="submit" disabled={!query.trim()}>Search project</Button>
          </form>
          {!library.length&&<p className="ai-note">No processes yet. Create one in the Create tab.</p>}
          {matches.map(m=><div key={m.id} className="ai-card ai-row"><div className="grow"><h3 dir="auto">{m.name}</h3>
            <small>{m.score>=.7?'Strong':m.score>=.36?'Possible':'Weak'} match · {m.reasons.join(', ')}</small></div>
            <Button onClick={()=>open(m.id)}>Open</Button>
            <Button onClick={()=>modify(library.find(x=>x.id===m.id)!.model,m.id)}>Suggest changes</Button></div>)}
        </>}
        {tab==='Coach'&&<>
          <h2>Understand a diagram</h2>
          <div className="ai-card ai-stack"><Field label="Explain a symbol"><select value={symbol} onChange={e=>teach(e.target.value as typeof symbol)}>
            {Object.keys(help).map(k=><option key={k} value={k}>{k==='xor'?'Exclusive decision':k==='or'?'Inclusive decision':k==='and'?'Parallel paths':k}</option>)}
          </select></Field><p>{help[symbol]}</p></div>
          <Field label="Process to discuss"><select value={focus} onChange={e=>{focusOn(e.target.value);reply(undefined)}}>
            {library.map(m=><option key={m.id} value={m.id}>{m.model.name}</option>)}</select></Field>
          {coach&&<><Walkthrough key={coach.id} process={coach.model}/>
            <div className="ai-row">{['Explain this process','Find missing controls','Suggest improvements','Write a procedure'].map(q=><Button small key={q} onClick={()=>ask(q)}>{q}</Button>)}</div>
            <textarea aria-label="Question" value={question} onChange={e=>ask(e.target.value)} rows={2} dir="auto"/>
            {verification}<div className="ai-row"><Button kind="primary" disabled={!provider.verified} onClick={()=>prepare('explain',question,coach.model)}>Review question</Button>
              <Button onClick={()=>modify(coach.model,coach.id)}>Improve this process</Button></div>
            {answer&&<div className="ai-card ai-stack"><h3>Suggestions · verify with the owner</h3><p dir="auto" style={{whiteSpace:'pre-wrap'}}>{answer.answer}</p>
              {answer.references.map((id,i)=>{const idx=coach.model.steps.findIndex(s=>s.key===id)
                return idx>=0?<Button key={i} onClick={()=>{ui.close();openModel(ws,coach.id,[stepsOf(ws.repo,coach.id,locale)[idx]!.occId])}}>{id} · {coach.model.steps[idx]!.label}</Button>:null})}</div>}
          </>}
        </>}
      </>}
    </div>
  </Dialog>
}
