import {Repo} from '../repo/repo.ts'
import {compose} from '../commands/draft.ts'
import {completeTransaction} from '../repo/cascade.ts'
import {validateEntity} from '../repo/validate.ts'
import {createModel,placeObject,connect,type Ctx} from '../commands/edit.ts'
import {setStepCell,stepsOf,STEP_COLUMNS} from '../transform/steps.ts'
import {checkModel, type Profile} from '../checks/index.ts'
import {isLocalized,nameOf,normalize} from '../util.ts'
import type {MethodFilter} from '../method/index.ts'
import {fields,parts,flowProblems,type ProcessProposal,type StepKind} from './proposal.ts'
import type {Op} from '../types.ts'

const symbols:Record<'bpmn'|'epc',Record<StepKind,string>>={
  bpmn:{start:'bpmnStart',task:'bpmnTask',event:'bpmnIntermediate',xor:'bpmnXor',and:'bpmnAnd',or:'bpmnOr',end:'bpmnEnd'},
  epc:{start:'event',task:'function',event:'event',xor:'ruleXor',and:'ruleAnd',or:'ruleOr',end:'event'}
}
export function resources(repo:Repo,p:ProcessProposal,locale:string){
  const found=new Map<string,{field:string;name:string;ids:string[]}>()
  for(const s of p.steps)for(const field of fields){
    const column=STEP_COLUMNS.find(c=>c.id===(field==='role'?'who':field))!
    for(const name of parts(s[field])){
      const key=field+'|'+normalize(name)
      if(found.has(key))continue
      const ids=column.types.flatMap(t=>repo.objsOfType(t)).filter(o=>!o.restricted&&!o.lock &&
        normalize(nameOf(o,locale))===normalize(name)).map(o=>o.id)
      if(ids.length)found.set(key,{field,name,ids})
    }
  }
  return [...found.values()]
}
export interface CompileOptions {
  ctx:Ctx; groupId:string; type:'bpmn'|'epc'; master?:string; reuse?:Set<string>
  filter?:MethodFilter; profile?:Profile
}

/** Work on a scratch graph. setStepCell can only find definitions explicitly made available. */
export async function preview(original:Repo,p:ProcessProposal,options:CompileOptions) {
  const {ctx,groupId,type,master,reuse,filter}=options
  const errors=flowProblems(p)
  if(errors.length)throw Error(errors.join(' · '))
  if(filter?.modelTypes && !filter.modelTypes.includes(type))throw Error('This model type is disabled in the current method.')
  const permit=new Set<string>()
  for(const r of resources(original,p,ctx.locale)) {
    const ids=r.ids.filter(id=>reuse?.has(id))
    if(ids.length>1)throw Error('Choose just one definition for '+r.name)
    if(ids[0])permit.add(ids[0])
  }
  const repo=new Repo([...original.all()].filter(e=>e.kind==='group'||e.kind==='config'||permit.has(e.id)))
  const masterRows=master?stepsOf(original,master,ctx.locale):[]
  const build=compose(repo,d=>{
    const remark=['Designer AI · Review sources',...p.steps.map(s=>(s.source||'Inferred')+' · '+s.label)].join('\n')
    const modelId=createModel(d,{type,groupId,name:p.name.trim(),attrs:{
      description:{[ctx.locale]:p.purpose},remark:{[ctx.locale]:remark}
    }},ctx)
    if(master)d.set(modelId,'masterId',master)
    const occs=new Map<string,string>()
    for(const [i,s] of p.steps.entries()){
      const old=master && /^E\d+$/.test(s.key)?masterRows[Number(s.key.slice(1))-1]:undefined
      const def=old && original.as('obj',old.defId)
      const id=placeObject(d,{modelId,symbol:symbols[type][s.kind],name:s.label,x:360,y:80+180*i,attrs:def?.attrs},ctx)
      const obj=d.repo.need('occ',id).defId
      if(def){
        d.set(obj,'masterId',def.id)
        if(isLocalized(def.attrs.name))d.set(obj,['attrs','name'],{...def.attrs.name,[ctx.locale]:s.label})
      }
      occs.set(s.key,id)
      for(const field of fields)if(s[field])setStepCell(d,{occId:id,column:field==='role'?'who':field,names:parts(s[field])},ctx)
    }
    for(const s of p.steps)for(const link of s.next){
      const from=occs.get(s.key)!,to=occs.get(link.to)!
      const edge=connect(d,{modelId,srcOcc:from,dstOcc:to,attrs:link.condition?{name:{[ctx.locale]:link.condition}}:{}})
      if(repo.need('cxo',edge).srcOcc!==from)throw Error('The method would reverse a connection. Check '+s.label)
    }
    return modelId
  })
  const id=build.result
  repo.apply(build.ops)
  const {computeLayout,applyLayout}=await import('../layout/index.ts')
  const layout=await computeLayout(repo,id)
  repo.apply(compose(repo,d=>applyLayout(d,layout)).ops)
  const ops:Op[]=[]
  for(const e of repo.all()){
    if(original.has(e.id))continue
    validateEntity(e)
    if(e.kind==='occ' && filter?.symbols && !filter.symbols.includes(e.symbol))throw Error('A required symbol is disabled by the method.')
    if(e.kind==='cxn' && filter?.connections && !filter.connections.includes(e.type))throw Error('A required connection is disabled by the method.')
    ops.push({t:'add',e})
  }
  const full=new Repo(original.all())
  const safe=completeTransaction(full,ops)
  if(safe.some(op=>op.t!=='add'))throw Error('A proposal cannot change existing records.')
  full.apply(safe,{strict:true})
  const issues=checkModel(full,id,{locale:ctx.locale,profile:options.profile})
  return {repo:full,id,ops:safe,issues}
}
