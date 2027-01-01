import { useState } from 'react'
import { connect, createModel, placeObject, setStepCell, type ModelEntity } from '@pd/core'
import { activeFilter } from '../canvas/ops.ts'
import { useTopics, useWs } from '../lib/hooks.ts'
import { label, openModel, targetFolder } from '../lib/actions.ts'
import { remember, savedIds } from '../lib/library.ts'
import { prefs, usePrefs } from '../lib/prefs.ts'
import { go } from '../lib/route.ts'
import { ui } from '../lib/ui.ts'
import { Button, Dialog, Field } from '../ui/ui.tsx'
import { FolderSelect } from './Dialogs.tsx'

export function Guide() {
  const ws = useWs(), filter = activeFilter(ws)
  const choices = ['epc','bpmn'].filter(t => !filter.modelTypes || filter.modelTypes.includes(t))
  const [type, setType] = useState(choices[0]), [name,setName] = useState('')
  const [folder,setFolder] = useState(() => {
    const preferred = ws.repo.as('group',targetFolder(ws))
    if (preferred && ws.access.can(preferred,'write')) return preferred.id
    return ws.repo.ofKind('group').find(g => ws.access.can(g,'write'))?.id ?? ''
  })
  const [steps,setSteps] = useState([{task:'',role:'',system:''}])
  const bpmn = type === 'bpmn'
  function create() {
    const id = ws.run('Created guided process',d => {
      const ctx = ws.ctx()
      const modelId = createModel(d,{type:type!,name:name.trim(),groupId:folder},ctx)
      let previous = '', index = 0
      const append = (symbol:string, title:string) => {
        if (filter.symbols && !filter.symbols.includes(symbol)) throw Error('This symbol is disabled by the method filter.')
        const occ = placeObject(d,{modelId,symbol,name:title,x:370,y:80+index++*150},ctx)
        if (previous) connect(d,{modelId,srcOcc:previous,dstOcc:occ})
        previous = occ
        return occ
      }
      append(bpmn ? 'bpmnStart' : 'event',name.trim()+' requested')
      for (const [i,s] of steps.entries()) {
        const occId = append(bpmn ? 'bpmnTask' : 'function',s.task.trim())
        if (s.role.trim()) setStepCell(d,{occId,column:'who',names:[s.role.trim()]},ctx)
        if (s.system.trim()) setStepCell(d,{occId,column:'system',names:[s.system.trim()]},ctx)
        if (!bpmn && i < steps.length-1) append('event',s.task.trim()+' completed')
      }
      append(bpmn ? 'bpmnEnd' : 'event',name.trim()+' completed')
      // Role and system assignments can create extra symbols and connections.
      // Validate the whole generated diagram before committing the draft.
      const {symbols, connections} = filter
      if (symbols && d.repo.occsIn(modelId).some(o=>!symbols.includes(o.symbol)))
        throw Error('A required symbol is disabled. Check the role and system fields or the method filter.')
      if (connections && d.repo.cxosIn(modelId).some(o=>!connections.includes(d.repo.need('cxn',o.cxnId).type)))
        throw Error('A required connection is disabled by the method filter.')
      return modelId
    })
    if (id) { ui.close(); openModel(ws,id) }
  }
  return <Dialog title="Build a process from steps" width={680} onClose={ui.close}
    footer={<><Button onClick={ui.close}>Cancel</Button><Button kind="primary" disabled={!type || !folder || !name.trim() || steps.some(s=>!s.task.trim())} onClick={create}>Create diagram</Button></>}>
    <div className="stack">
      <Field label="Process name"><input data-autofocus value={name} placeholder="Invoice approval" onChange={e=>setName(e.target.value)} /></Field>
      <Field label="Purpose"><select value={type} onChange={e=>setType(e.target.value)}>
        {choices.includes('epc') && <option value="epc">Explain when each step happens · EPC</option>}
        {choices.includes('bpmn') && <option value="bpmn">Map a standard task flow · BPMN 2.0</option>}
      </select></Field>
      <Field label="Folder"><FolderSelect value={folder} onChange={setFolder} /></Field>
      {(!folder || !type) && <p role="alert">Choose a writable folder with EPC or BPMN enabled.</p>}
      <p className="muted">Add the tasks in order. Each task is new. Matching roles and systems are reused. You can edit the start and end events on the diagram.</p>
      {steps.map((s,i)=><div className="guide-row" key={i}><strong>{i+1}</strong>
        {(['task','role','system'] as const).map(k=><input key={k} aria-label={k+' '+(i+1)} value={s[k]} placeholder={{task:'Task',role:'Role (optional)',system:'System (optional)'}[k]}
          onChange={e=>setSteps(steps.map((r,j)=>j===i?{...r,[k]:e.target.value}:r))}/>)}
        <Button disabled={steps.length===1} aria-label={'Remove step '+(i+1)} onClick={()=>setSteps(steps.filter((_,j)=>i!==j))}>×</Button>
      </div>)}
      <div><Button onClick={()=>setSteps([...steps,{task:'',role:'',system:''}])}>+ Add step</Button></div>
    </div>
  </Dialog>
}

export function ModelTrail({model}:{model:ModelEntity}) {
  const ws = useWs(), {simple} = usePrefs()
  useTopics(['~library','kind:assign','kind:group','kind:model','kind:occ'])
  const starred = savedIds(ws,'favorites').includes(model.id)
  const parents = new Set(ws.repo.assignmentsTo(model.id).flatMap(a=>ws.repo.occsOfDef(a.ownerId).map(o=>o.modelId)))
  parents.delete(model.id)
  return <div className="model-trail">
    <button className="link" onClick={()=>go('/d/'+ws.id)}>All models</button>
    <span className="grow">{ws.repo.groupPath(model.groupId).reverse().map(label).join(' / ')}</span>
    {[...parents].map(id=><button key={id} className="link" onClick={()=>openModel(ws,id)}>↑ {label(ws.repo.get(id))}</button>)}
    <button aria-pressed={starred} aria-label={starred?'Remove from favorites':'Add to favorites'} onClick={()=>remember(ws,model.id,'favorites')}>{starred?'★ Favorite':'☆ Favorite'}</button>
    <button aria-pressed={!!simple} onClick={()=>prefs.set({simple:!simple})}>{simple?'Show advanced tools':'Simple mode'}</button>
  </div>
}
