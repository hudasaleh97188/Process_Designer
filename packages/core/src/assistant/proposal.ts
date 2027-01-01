import { ModelGraph } from '../checks/graph.ts'
import { stepsOf } from '../transform/steps.ts'
import type { Repo } from '../repo/repo.ts'
import { nameOf, textOf, normalize } from '../util.ts'
import { isStartSymbol, isEndSymbol } from '../method/index.ts'

export const kinds=['start','task','event','xor','and','or','end'] as const
export type StepKind=typeof kinds[number]
export type SourceReference=string
export type Clarification=string
export const fields=['role','system','input','output','risk'] as const
export interface ProposalStep {
  key:string; kind:StepKind; label:string
  role:string; system:string; input:string; output:string; risk:string; source:SourceReference
  next:{to:string;condition:string}[]
}
export interface ProcessProposal {
  name:string; purpose:string; steps:ProposalStep[]; questions:Clarification[]; assumptions:string[]
}
export const emptyStep=(key:string,label:string,kind:StepKind='task'):ProposalStep=>({
  key,label,kind,role:'',system:'',input:'',output:'',risk:'',source:'',next:[]
})
export const gateway=(s:ProposalStep)=>['xor','and','or'].includes(s.kind)
export const parts=(s:string)=>s.split(';').map(t=>t.trim()).filter(Boolean)
const valid=(ok:unknown,message:string)=>{if(!ok)throw Error(message)}
function record(v:unknown):Record<string,unknown>{
  valid(v && typeof v==='object' && !Array.isArray(v),'Expected a structured proposal.')
  return v as Record<string,unknown>
}
function array(v:unknown,n:number){
  valid(Array.isArray(v) && v.length<=n,'Unexpected list or too many items. Try a smaller section.')
  return v as unknown[]
}
function str(v:unknown,n=300){
  valid(typeof v==='string' && v.length<=n && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v),'Invalid or missing text in proposal.')
  return (v as string).trim()
}
// Never accept database identifiers, operations, arbitrary attributes or code from a model.
export function parseProposal(raw:unknown,sources?:Set<string>):ProcessProposal {
  const d=record(raw)
  const steps=array(d.steps,80).map(item=>{
    const v=record(item)
    const key=str(v.key,64),kind=str(v.kind) as StepKind
    valid(/^[\w-]+$/.test(key) && kinds.includes(kind),'Invalid step key or type.')
    const step=emptyStep(key,str(v.label),kind)
    step.source=str(v.source,60)
    valid(!step.source || !sources || sources.has(step.source),'Unknown source reference '+step.source)
    for (const field of fields) {
      step[field]=str(v[field],500)
      valid(!step[field] || kind==='task','Only activities can have resources.')
      valid(parts(step[field]).length<=10,'Too many resources on one step.')
    }
    step.next=array(v.next,15).map(a=>{const e=record(a);return {to:str(e.to,64),condition:str(e.condition,400)}})
    return step
  })
  const result={name:str(d.name),purpose:str(d.purpose,3000),steps,
    questions:array(d.questions,30).map(q=>str(q,1000)).filter(Boolean),
    assumptions:array(d.assumptions,80).map(a=>str(a,1000)).filter(Boolean)}
  valid(result.name && steps.length,'No process found. Select the procedure and describe its start and end.')
  valid(new Set(steps.map(s=>s.key)).size===steps.length,'Duplicate step key.')
  return result
}

export function flowProblems(p:ProcessProposal):string[] {
  const errors=new Set<string>(), byKey=new Map(p.steps.map(s=>[s.key,s]))
  const starts=p.steps.filter(s=>s.kind==='start'), ends=p.steps.filter(s=>s.kind==='end')
  if(!p.name.trim()) errors.add('Enter a process name.')
  if(byKey.size!==p.steps.length || !p.steps.length || p.steps.length>80) errors.add('Use 1–80 steps with distinct keys.')
  if(starts.length!==1 || !ends.length) errors.add('Specify one start and at least one end.')
  if(!p.steps.some(s=>s.kind==='task')) errors.add('Add at least one activity.')
  const back=new Map<string,string[]>()
  for(const s of p.steps){
    const to=new Set<string>()
    if(!s.label.trim()) errors.add('Name each step.')
    if(s.label.length>300||fields.some(f=>s[f].length>500||parts(s[f]).length>10))errors.add('Shorten the step or its resource list.')
    if(s.next.length>15)errors.add('Use at most 15 connections per step.')
    for(const edge of s.next){
      if(!byKey.has(edge.to) || edge.to===s.key || to.has(edge.to)) errors.add('Invalid or repeated connection from '+s.label)
      to.add(edge.to)
      const entries=back.get(edge.to)??[]
      entries.push(s.key);back.set(edge.to,entries)
    }
    if(s.kind==='end'?s.next.length:!s.next.length) errors.add('Check outgoing flow at '+s.label)
    if(!gateway(s) && s.next.length>1) errors.add('Add a decision or parallel split after '+s.label)
    if(['xor','or'].includes(s.kind) && s.next.length>1 && (s.next.some(e=>!e.condition.trim()) ||
      new Set(s.next.map(e=>normalize(e.condition))).size!==s.next.length)) errors.add('Give each outcome a distinct condition at '+s.label)
  }
  for(const s of p.steps){
    const ins=back.get(s.key)?.length??0
    if(s.kind==='start' && ins) errors.add('Remove incoming flow to the start.')
    if(gateway(s) && (ins>1)===(s.next.length>1)) errors.add('A gateway must split or join at '+s.label)
  }
  const walk=(seeds:ProposalStep[],prev:boolean)=>{
    const keys=new Set(seeds.map(s=>s.key))
    for(const k of keys)for(const key of (prev?back.get(k):byKey.get(k)?.next.map(e=>e.to))??[])keys.add(key)
    return keys
  }
  const forward=walk(starts,false),reverse=walk(ends,true)
  for(const s of p.steps)if(!forward.has(s.key)||!reverse.has(s.key))errors.add('No complete path through '+s.label)
  return [...errors]
}

export function fromModel(repo:Repo,id:string,locale:string):ProcessProposal{
  const g=new ModelGraph(repo,id,locale)
  const rows=stepsOf(repo,id,locale)
  const keys=new Map(rows.map((r,i)=>[r.occId,'E'+(i+1)]))
  const steps=rows.map(r=>{
    const n=g.nodes.get(r.occId)!
    const kind:StepKind=r.kind==='rule'?r.rule??'xor':r.kind==='function'?'task':
      isStartSymbol(n.occ.symbol)||(!g.flowIn(n).length && n.occ.symbol==='event')?'start':
      isEndSymbol(n.occ.symbol)||(!g.flowOut(n).length && n.occ.symbol==='event')?'end':'event'
    const step=emptyStep(keys.get(r.occId)!,g.name(n),kind)
    step.source=step.key
    for(const field of fields)step[field]=r.cells[field==='role'?'who':field].map(x=>x.name).join('; ')
    step.next=g.flowOut(n).map(e=>({to:keys.get(e.to.occ.id)??'',condition:nameOf(e.cxn,locale)}))
    return step
  })
  return {name:nameOf(g.model,locale),purpose:textOf(g.model.attrs.description,locale),steps,questions:[],assumptions:[]}
}

export function fromLines(name:string,lines:string):ProcessProposal{
  const tasks=lines.split(/\r?\n/).filter(t=>t.trim()).map((line,i)=>{
    const [label,role='',system='']=line.split('|').map(t=>t.trim())
    const step=emptyStep('s'+(i+1),label!)
    return {...step,role,system,source:'L'+(i+1)}
  })
  const steps=[emptyStep('begin',name+' requested','start'),...tasks,emptyStep('finish',name+' completed','end')]
  for(let i=1;i<steps.length;i++)steps[i-1]!.next.push({to:steps[i]!.key,condition:''})
  return parseProposal({name,purpose:'',steps,questions:[],assumptions:['The listed activities run in order. The start and end labels are inferred.']})
}
