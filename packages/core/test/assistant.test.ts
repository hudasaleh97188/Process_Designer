import {describe,it,expect} from 'vitest'
import {zipSync,strToU8} from 'fflate'
import {Repo} from '../src/repo/repo.ts'
import {nameOf,textOf} from '../src/util.ts'
import {fromLines,fromModel,flowProblems,parseProposal,emptyStep} from '../src/assistant/proposal.ts'
import {compare,rank} from '../src/assistant/compare.ts'
import {preview,resources} from '../src/assistant/compile.ts'
import {readWord} from '../src/assistant/word.ts'

const studio=()=>new Repo([{id:'root',kind:'group',parentId:null,order:1,attrs:{name:{en:'Root'}}}])
const options={groupId:'root',ctx:{locale:'en'},type:'bpmn'} as const
const claim=()=>fromLines('Pay claim','Review claim | Finance | Portal\nPay employee | Payroll')
function decision(){
  const p=claim()
  const gateway=emptyStep('choice','Approved?','xor')
  gateway.next=[{to:'s2',condition:'Yes'},{to:'declined',condition:'No'}]
  p.steps[1]!.next[0]!.to='choice'
  const no=emptyStep('declined','Notify applicant')
  no.next=[{to:'rejected',condition:''}]
  p.steps.push(gateway,no,emptyStep('rejected','Claim declined','end'))
  return p
}
describe('Untrusted proposals',()=>{
  it('keeps only process fields and rejects fabricated references',()=>{
    const raw={...claim(),id:'existing',ops:[{t:'delete'}],approved:true}
    expect(parseProposal(raw)).toEqual(claim())
    expect(()=>parseProposal(raw,new Set(['L1']))).toThrow(/reference/)
    expect(()=>parseProposal({...raw,steps:[{...raw.steps[0],kind:'script'}]})).toThrow(/type/)
    expect(()=>parseProposal({...raw,steps:[...raw.steps,raw.steps[0]]})).toThrow(/Duplicate/)
    expect(()=>parseProposal({...raw,name:'x'.repeat(400)})).toThrow(/text/)
    expect(()=>parseProposal({...raw,steps:Array(81).fill(raw.steps[0])})).toThrow(/too many/)
  })
  it('requires a complete path and distinct outcomes',()=>{
    const p=decision()
    expect(flowProblems(p)).toEqual([])
    p.steps[4]!.next[0]!.condition='NO'
    expect(flowProblems(p).join()).toContain('distinct condition')
    p.steps[1]!.next=[{to:'missing',condition:''}]
    expect(flowProblems(p).join()).toContain('Invalid')
    p.steps[1]!.next=[{to:'s2',condition:''}]
    p.steps[2]!.next=[{to:'s1',condition:''}]
    expect(flowProblems(p).join()).toContain('No complete path')
  })
  it('preserves the old flow unless a connected set of changes is selected',()=>{
    const original=claim(),newFlow=decision()
    newFlow.steps[1]!.role='Director'
    const diff=compare(original,newFlow)
    expect(diff.changes.map(c=>c.kind)).toEqual(['Modified','Added'])
    const merged=diff.combine(new Set(['0']))
    expect(merged.steps[1]!.role).toBe('Director')
    expect(merged.steps).toHaveLength(4)
    const both=diff.combine(new Set(['0','1']))
    expect(flowProblems(both)).toEqual([])
    expect(both.steps).toHaveLength(7)
    expect(original).toEqual(claim())
    const reverse=compare(both,original)
    const reduced=reverse.combine(new Set(reverse.changes.map(c=>c.id)))
    expect(flowProblems(reduced)).toEqual([])
    expect(reduced.steps).toHaveLength(4)
  })
  it('distinguishes Arabic, structural and unavailable search signals',()=>{
    const arabic=fromLines('تَوْظِيف موظف','توقيع العقد')
    const query={...arabic,name:'توظيف موظف',steps:[]}
    const results=rank(query,[{id:'1',model:claim()},{id:'2',model:arabic}])
    expect(results[0]!.id).toBe('2')
    expect(results[0]!.reasons).toContain('same title')
    expect(results[1]!.score).toBe(0)
    expect(rank(query,[{id:'1',model:claim()}],[.89])[0]!.reasons).toContain('related meaning')
  })
})
describe('Draft compiler',()=>{
  it.each(['bpmn','epc'] as const)('lays out %s with both outcomes without writing to the project',async type=>{
    const original=studio()
    const result=await preview(original,decision(),{...options,type})
    expect(result.ops.every(o=>o.t==='add')).toBe(true)
    expect(original.ofKind('model')).toHaveLength(0)
    const model=result.repo.need('model',result.id)
    expect(model.status).toBe('draft')
    expect(textOf(model.attrs.remark)).toContain('L1')
    const flow=fromModel(result.repo,result.id,'en')
    expect(flow.steps.find(s=>s.kind==='xor')?.next.map(e=>e.condition).sort()).toEqual(['No','Yes'])
    expect(flowProblems(flow)).toEqual([])
    if(type==='bpmn')expect(result.issues.filter(i=>i.severity==='error')).toEqual([])
  })
  it('new variants share a definition only on explicit selection',async()=>{
    const {repo,id}=await preview(studio(),claim(),options)
    const original=structuredClone([...repo.all()])
    const model=fromModel(repo,id,'en')
    const role=resources(repo,model,'en').find(r=>r.name==='Finance')!.ids[0]!
    const copy=await preview(repo,model,{...options,master:id})
    expect(copy.repo.need('model',copy.id).masterId).toBe(id)
    const count=(r:Repo)=>r.objsOfType('role').filter(o=>nameOf(o)==='Finance').length
    expect(count(copy.repo)).toBe(2)
    const linked=await preview(repo,model,{...options,master:id,reuse:new Set([role])})
    expect(count(linked.repo)).toBe(1)
    expect(linked.repo.cxnsFrom(role)).toHaveLength(2)
    expect([...repo.all()]).toEqual(original)
  })
  it('respects the active method and rejects incomplete previews atomically',async()=>{
    const repo=studio()
    await expect(preview(repo,claim(),{...options,filter:{symbols:[]}})).rejects.toThrow(/disabled/)
    await expect(preview(repo,claim(),{...options,filter:{connections:[]}})).rejects.toThrow(/disabled/)
    await expect(preview(repo,claim(),{...options,filter:{modelTypes:['epc']}})).rejects.toThrow(/disabled/)
    await expect(preview(repo,fromLines('Bad',''),options)).rejects.toThrow(/activity/)
    expect([...repo.all()]).toHaveLength(1)
  })
})

const doc=(body:string,entries:Record<string,Uint8Array>={})=>zipSync({
  'word/document.xml':strToU8('<w:document><w:body>'+body+'</w:body></w:document>'),...entries
})
const p=(s:string)=>'<w:p><w:r><w:t>'+s+'</w:t></w:r></w:p>'
describe('Local Word extraction',()=>{
  it('reads bilingual headings and tables once, skipping deletions and field instructions',()=>{
    const parsed=readWord(doc('<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:t>توظيف</w:t></w:p>'+
      '<w:del>'+p('deleted')+'</w:del><w:instrText>INCLUDETEXT</w:instrText>'+
      '<w:tbl><w:tr><w:tc>'+p('HR')+'</w:tc><w:tc>'+p('مراجعة')+'</w:tc></w:tr></w:tbl>'))
    expect(parsed.blocks).toEqual([{id:'S1',kind:'Heading',text:'توظيف'},{id:'S2',kind:'Table',text:'HR | مراجعة'}])
  })
  it('separates shapes, SmartArt hierarchy and pictures from linked content',()=>{
    const shape=(id:string,name:string)=>'<wps:wsp><wps:cNvPr id="'+id+'"/><wps:txbx>'+p(name)+'</wps:txbx></wps:wsp>'
    const body='<w:p><w:drawing>'+shape('1','Receive')+shape('2','Check')+
      '<a:cxnSp><a:stCxn id="1"/><a:endCxn id="2"/></a:cxnSp></w:drawing></w:p>'+
      '<w:drawing><dgm:relIds r:dm="diagram"/></w:drawing>'+
      '<mc:AlternateContent><mc:Choice><w:drawing><a:blip r:embed="img"/></w:drawing></mc:Choice>'+
      '<mc:Fallback>'+p('fallback')+'</mc:Fallback></mc:AlternateContent><w:pict><v:imagedata r:id="ext"/></w:pict>'
    const result=readWord(doc(body,{
      'word/_rels/document.xml.rels':strToU8('<Relationships><Relationship Id="diagram" Target="diagrams/data1.xml"/><Relationship Id="img" Target="media/a.png"/><Relationship Id="ext" TargetMode="External" Target="https://example.org/test"/></Relationships>'),
      'word/diagrams/data1.xml':strToU8('<dgm:dataModel><dgm:pt modelId="n"><dgm:t><a:t>Approve</a:t></dgm:t></dgm:pt><dgm:cxn srcId="n" destId="c"/></dgm:dataModel>'),
      'word/media/a.png':Uint8Array.of(137,80,78,71)
    }))
    expect(result.blocks.map(b=>b.kind)).toEqual(['Word shapes','SmartArt','Picture'])
    expect(result.blocks[0]!.text).toContain('1 → 2')
    expect(result.blocks[1]!.text).toContain('n contains c')
    expect(result.blocks[2]!.image).toMatch(/^data:image\/png/)
    expect(result.warnings.join()).toMatch(/External/)
    expect(JSON.stringify(result)).not.toContain('example.org')
  })
  it('rejects XML declarations, missing parts and expansion beyond limits',()=>{
    expect(()=>readWord(doc('<!DOCTYPE x>'))).toThrow(/Unsafe/)
    expect(()=>readWord(zipSync({}))).toThrow(/docx/)
    expect(()=>readWord(doc(p('This is a step').repeat(601)))).toThrow(/Split/)
    expect(()=>readWord(doc(p('a'.repeat(8*1024*1024))))).toThrow(/expanded/)
  })
})
