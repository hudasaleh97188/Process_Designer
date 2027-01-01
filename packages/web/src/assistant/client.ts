import type {Procedure,SourceBlock} from '@pd/core/assistant/word'
import type {ProcessProposal} from '@pd/core/assistant/proposal'
import {emptyStep} from '@pd/core/assistant/proposal'

export interface Provider {
  version?:string; profile?:'private'|'openrouter'; base?:string; model?:string; limit?:number; used:number
  strict?:boolean; vision?:boolean; verified?:boolean; secure:boolean; hasKey:boolean
}
export interface AIProvider {
  <T>(action:'settings'|'configure'|'test'|'forget'|'cancel'|'search'|'generate'|'explain',body?:unknown):Promise<T>
}
export function forProject(id:string):AIProvider{
  return async<T>(action:string,body?:unknown)=>{
    const value=await window.desktop!.assistant(id,action,body)
    if(!value || typeof value!=='object')throw Error('Invalid response.')
    if('error' in value)throw Error(String(value.error))
    return value as T
  }
}
export interface Submission {
  action:'generate'|'explain'; input:string; images:string[]; references:string[]
}
export function request(action:Submission['action'],instruction:string,blocks:SourceBlock[],includeImages:boolean,context?:ProcessProposal):Submission{
  const images:string[]=[], references:string[]=action==='generate'&&instruction.trim()?['description']:[]
  const sources=blocks.map(b=>{
    references.push(b.id)
    const image=b.image&&includeImages?images.push(b.image):undefined
    return {id:b.id,kind:b.kind,text:b.text,image}
  })
  if(context)for(const s of context.steps){
    references.push(s.key)
    if(s.source && action==='generate')references.push(s.source)
  }
  const input=JSON.stringify({instruction,sources,process:context},null,2)
  if(images.length>6||input.length>48000)throw Error('Choose a smaller section. Each request supports 48,000 characters and six images.')
  if(!instruction.trim()&&!sources.length)throw Error('Describe a process or choose a source.')
  return {action,input,images,references}
}

export async function loadFile(file:File,signal:AbortSignal):Promise<Procedure>{
  if(file.size>16*1024*1024)throw Error('Choose a document under 16 MB.')
  if(/\.(png|jpe?g)$/i.test(file.name)){
    if(file.size>2_900_000)throw Error('Choose a screenshot under 2.9 MB.')
    const image=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(String(reader.result))
      reader.onerror=()=>reject(Error('Cannot read this image.'))
      reader.readAsDataURL(file)
    })
    if(!/^data:image\/(jpeg|png);base64,/.test(image))throw Error('Choose a PNG or JPEG.')
    return {blocks:[{id:'S1',kind:'Picture',text:'Flowchart',image}],warnings:[]}
  }
  if(!/\.docx$/i.test(file.name))throw Error('Use a .docx, .png or .jpg file.')
  const bytes=await file.arrayBuffer()
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./document.worker.ts',import.meta.url),{type:'module'})
    const timer=setTimeout(()=>close('Document processing timed out.'),16000)
    const cancel=()=>close('Canceled.')
    function close(reason?:string){
      signal.removeEventListener('abort',cancel);clearTimeout(timer);worker.terminate()
      if(reason)reject(Error(reason))
    }
    signal.addEventListener('abort',cancel)
    worker.onerror=()=>close('Unable to open the Word file.')
    worker.onmessage=({data})=>{close(data.error);if(!data.error)resolve(data)}
    worker.postMessage(bytes,[bytes])
  })
}

export const example:ProcessProposal={
  name:'Travel expenses',purpose:'Review a claim and notify the employee of the outcome.',
  steps:[
    {...emptyStep('s1','Claim received','start'),next:[{to:'s2',condition:''}]},
    {...emptyStep('s2','Review claim'),role:'Manager',input:'Receipts',next:[{to:'s3',condition:''}]},
    {...emptyStep('s3','Claim approved?','xor'),next:[{to:'s4',condition:'Yes'},{to:'s5',condition:'No'}]},
    {...emptyStep('s4','Reimburse employee'),role:'Finance',system:'Payroll',next:[{to:'s6',condition:''}]},
    {...emptyStep('s5','Explain rejection'),role:'Manager',next:[{to:'s7',condition:''}]},
    emptyStep('s6','Claim paid','end'),emptyStep('s7','Rejection sent','end'),
  ],assumptions:[],questions:[]
}
export const exampleText='An employee submits a travel claim with receipts. The manager reviews the claim. If approved, Finance reimburses the employee through Payroll. Otherwise the manager explains the rejection.'
