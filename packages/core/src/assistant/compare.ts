import {normalize} from '../util.ts'
import {similarity} from '../analyze/impact.ts'
import {fields, parts, type ProcessProposal, type ProposalStep} from './proposal.ts'

const norm=(s:string)=>normalize(s).replace(/[\u064b-\u065f\u0640]/g,'').replace(/[^\p{N}\p{L}]+/gu,' ').trim()
const tokens=(s:string)=>norm(s).split(' ').filter(Boolean)
function overlap(a:string[],b:string[]){
  const left=new Set(a),right=new Set(b)
  if(!left.size || !right.size)return undefined
  return 2*[...left].filter(s=>right.has(s)).length/(left.size+right.size)
}
export function searchText(p:ProcessProposal){
  return [p.name,...p.steps.filter(s=>s.kind==='task').map(s=>s.label),p.purpose].join(' · ').slice(0,1200)
}
// The local search worker receives text only. A diagram needs a description or a vision-capable provider.
export function sourceQuery(blocks:{kind:string;text:string}[],description=''):ProcessProposal{
  const sections=blocks.filter(b=>b.kind!=='Picture')
  const heading=sections.find(b=>b.kind==='Heading')??sections[0]
  const name=heading?.text??description
  const purpose=[heading?description:'',...sections.filter(b=>b!==heading).map(b=>b.text)].filter(Boolean).join(' · ')
  return {name,purpose,steps:[],questions:[],assumptions:[]}
}
function signature(p:ProcessProposal){
  const tasks=p.steps.filter(s=>s.kind==='task')
  const resources=tasks.flatMap(s=>[...parts(s.role),...parts(s.system)]).map(norm)
  const types=new Map(p.steps.map(s=>[s.key,s.kind]))
  const pattern=p.steps.flatMap(s=>s.next.map(e=>s.kind+'>'+types.get(e.to)))
  // Keep repeated transitions distinct. A two-step flow and a twenty-step flow differ.
  const counts=new Map<string,number>()
  const flow=pattern.map(t=>{const k=(counts.get(t)??0)+1;counts.set(t,k);return t+k})
  return {tasks:tasks.flatMap(s=>tokens(s.label)),resources,flow}
}
export interface SimilarityCandidate {id:string;name:string;score:number;reasons:string[]}
export function rank(query:ProcessProposal,items:{id:string;model:ProcessProposal}[],semantic:number[]=[]):SimilarityCandidate[]{
  const a=signature(query)
  return items.map(({id,model},i)=>{
    const b=signature(model)
    const title=overlap(tokens(query.name),tokens(model.name))??0
    const terms=overlap(tokens(searchText(query)),tokens(searchText(model)))??0
    const nameMatch=norm(query.name)===norm(model.name)
    const lexical=Math.max(title,terms)
    const signals:[number,number|undefined,string][]=[
      [0.4,Number.isFinite(semantic[i])?Math.min(1,Math.max(0,(semantic[i]!-0.79)/0.12)):undefined,'related meaning'],
      [0.3,overlap(a.tasks,b.tasks),'similar activities'],
      [0.2,overlap(a.flow,b.flow),'similar flow'],
      [0.1,overlap(a.resources,b.resources),'shared roles or systems']
    ]
    let sum=0,weight=0
    const reasons:string[]=[]
    if(nameMatch || lexical>.32)reasons.push(nameMatch?'same title':'matching words')
    for(const [w,s,why] of signals)if(s!==undefined){
      sum+=s*w;weight+=w
      if(s>=.42)reasons.push(why)
    }
    const score=Math.max(nameMatch?0.95:0,0.75*(weight?sum/weight:0)+0.25*lexical)
    if(!reasons.length)reasons.push('weak match')
    return {id,name:model.name,score,reasons}
  }).sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name)).slice(0,3)
}

type Link={from:string;to:string;condition:string}
export interface ProposedChange {
  id:string; kind:'Added'|'Removed'|'Modified'|'Flow'; description:string; before:string; after:string
  apply:(p:ProcessProposal)=>void
}
const links=(steps:ProposalStep[])=>steps.flatMap(s=>s.next.map(e=>({from:s.key,...e})))
const linkId=(e:Link)=>JSON.stringify([e.from,e.to,e.condition])
const describe=(edges:Link[],steps:ProposalStep[])=>{
  const names=new Map(steps.map(s=>[s.key,s.label]))
  return edges.map(e=>[names.get(e.from),e.condition,names.get(e.to)].filter(Boolean).join(' → ')).join('\n')
}
// Matching never uses an identifier supplied by an LLM as a repository reference.
// Pair only unique labels or unambiguous anchors, then conservatively align close renames.
export function compare(base:ProcessProposal,incoming:ProcessProposal){
  const old=base.steps, fresh=structuredClone(incoming.steps)
  const paired=new Map<string,string>(), taken=new Set<string>()
  for(const test of [
    (a:ProposalStep,b:ProposalStep)=>norm(a.label)===norm(b.label),
    (a:ProposalStep)=>a.kind==='start'||a.kind==='end',
    (a:ProposalStep,b:ProposalStep)=>similarity(a.label,b.label)>=.78,
  ]){
    const match=(a:ProposalStep,b:ProposalStep)=>!taken.has(a.key) && !paired.has(b.key) && a.kind===b.kind && test(a,b)
    for(const b of fresh){
      const hits=old.filter(a=>match(a,b))
      if(hits.length===1 && fresh.filter(x=>match(hits[0]!,x)).length===1){
        paired.set(b.key,hits[0]!.key);taken.add(hits[0]!.key)
      }
    }
  }
  const ids=new Map(fresh.map((s,i)=>[s.key,paired.get(s.key)??'import_'+i]))
  for(const s of fresh){
    s.key=ids.get(s.key)!
    for(const e of s.next)e.to=ids.get(e.to)??'missing'
  }
  const changes:ProposedChange[]=[]
  const add=(change:Omit<ProposedChange,'id'>)=>changes.push({...change,id:String(changes.length)})
  if(base.purpose!==incoming.purpose)add({kind:'Modified',description:'Process description',before:base.purpose,after:incoming.purpose,apply:p=>{p.purpose=incoming.purpose}})
  for(const b of fresh){
    const a=old.find(s=>s.key===b.key)
    if(!a)continue
    for(const field of ['label',...fields] as const)if(a[field]!==b[field])add({
      kind:'Modified',description:a.label+' · '+field,before:a[field],after:b[field],
      apply:p=>{const n=p.steps.find(s=>s.key===b.key)!;n[field]=b[field];n.source=b.source}
    })
  }
  // Each connected component of changed edges must be applied together. This keeps
  // inserted tasks with their incoming/outgoing connections and both arms of a split.
  const before=links(old),after=links(fresh)
  const difference=(a:Link[],b:Link[])=>{const known=new Set(b.map(linkId));return a.filter(e=>!known.has(linkId(e)))}
  const removed=difference(before,after),added=difference(after,before)
  const delta=removed.concat(added)
  const pending=new Set(delta.flatMap(l=>[l.from,l.to]))
  const onlyNew=fresh.filter(s=>!taken.has(s.key)),onlyOld=old.filter(s=>!taken.has(s.key))
  for(const s of [...onlyNew,...onlyOld])pending.add(s.key)
  while(pending.size){
    const group=new Set([pending.values().next().value!])
    for(const id of group){
      pending.delete(id)
      for(const l of delta)if(l.from===id||l.to===id){group.add(l.from);group.add(l.to)}
    }
    const minus=onlyOld.filter(s=>group.has(s.key)),plus=onlyNew.filter(s=>group.has(s.key))
    const drop=removed.filter(e=>group.has(e.from)),insert=added.filter(e=>group.has(e.from))
    const detail=[...minus.map(s=>'− '+s.label),...plus.map(s=>'+ '+s.label)].join(', ')
    add({kind:plus.length&&!minus.length?'Added':minus.length&&!plus.length?'Removed':'Flow',
      description:detail||'Routing or condition',before:describe(drop,old),after:describe(insert,fresh),
      apply:p=>{
        p.steps=p.steps.filter(s=>!minus.some(m=>m.key===s.key))
        for(const s of plus)p.steps.push({...s,next:[]})
        for(const s of p.steps){
          s.next=s.next.filter(e=>!drop.some(l=>l.from===s.key&&l.to===e.to))
          for(const e of insert)if(e.from===s.key)s.next.push({to:e.to,condition:e.condition})
        }
      }})
  }
  return {changes,combine(selected:Set<string>){
    const p=structuredClone(base)
    for(const change of changes)if(selected.has(change.id))change.apply(p)
    p.assumptions=[...incoming.assumptions];p.questions=[...incoming.questions]
    return p
  }}
}
