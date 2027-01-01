import {it,expect} from 'vitest'
import {createRequire} from 'node:module'
const {createAssistant}=createRequire(import.meta.url)('../assistant.cjs')
const id='local-fixture'
const settings={base:'http://127.0.0.1:3212/v1',profile:'private',key:'fake-credential',limit:10,model:'pilot',strict:true}
const sample={input:'Fictional text',images:[],confirmed:true}
function setup(secure=false){
  const storage=new Map<string,unknown>()
  const vault={key:secure,read:(key:string)=>key==='private:info:'+id,
    load:(key:string)=>structuredClone(storage.get(key)),
    save:(key:string,data:unknown)=>storage.set(key,structuredClone(data)),delete:(key:string)=>storage.delete(key)}
  const calls:{url:string;body:string;headers:Record<string,string>;redirect:string}[]=[]
  let reply='{"answer":"ready","references":[]}'
  const send=async(url:string,opts:typeof calls[number]&{signal:AbortSignal})=>{
    calls.push({...opts,url})
    if(reply==='wait')return new Promise((_res,rej)=>opts.signal.addEventListener('abort',()=>rej(Error('canceled'))))
    if(reply==='bad')throw Error('internal data '+settings.key)
    return new Response(JSON.stringify({choices:[{message:{content:reply}}]}))
  }
  const {invoke}=createAssistant(vault,'',send)
  return {run:(action:string,body?:unknown)=>invoke(id,action,body),invoke,calls,storage,
    respond:(r:string)=>{reply=r},restart:()=>createAssistant(vault,'',send).invoke}
}
it('rejects company workspaces, unknown projects and unsafe provider addresses',async()=>{
  const {run,invoke,calls}=setup()
  expect(await invoke('db-1','settings')).toHaveProperty('error')
  expect(await invoke('local-other','configure',settings)).toHaveProperty('error')
  for(const base of ['http://company.example/v1','https://user@host/v1','https://openrouter.ai/api/v1','https://host/?secret','file:///example'])
    expect(await run('configure',{...settings,base})).toHaveProperty('error')
  expect(calls).toHaveLength(0)
})
it('requires a successful test and fresh consent, and never returns keys',async()=>{
  const {run,calls,storage}=setup()
  const {version}=await run('configure',settings)
  const body={...sample,version}
  expect(await run('generate',body)).toHaveProperty('error')
  const tested=await run('test',body)
  expect(tested.verified).toBe(true)
  expect(JSON.stringify(tested)).not.toContain(settings.key)
  expect(calls[0]!.body).not.toContain(body.input)
  expect(calls[0]!.headers.Authorization).toBe('Bearer '+settings.key)
  expect(calls[0]!.redirect).toBe('error')
  expect(storage.size).toBe(0)
  for(const invalid of [{confirmed:false},{version:'stale'},{input:'a'.repeat(48001)},{images:['data:image/png;base64,AAAA']}]){
    expect(await run('generate',{...body,...invalid})).toHaveProperty('error')
  }
  expect(calls).toHaveLength(1)
  await run('generate',body)
  expect(JSON.parse(calls[1]!.body).response_format.json_schema.strict).toBe(true)
  await run('configure',{...settings,base:'https://new.example/v1',key:'',keepKey:true})
  expect((await run('settings')).hasKey).toBe(false)
})
it('always uses the fixed OpenRouter endpoint with external testing consent and request limits',async()=>{
  const {run,calls}=setup()
  const {version}=await run('configure',{...settings,profile:'openrouter',limit:2,vision:true})
  const body={...sample,version,synthetic:true}
  await run('test',body)
  expect(calls[0]!.body).toContain('image_url')
  expect(await run('explain',{...body,synthetic:false})).toHaveProperty('error')
  expect(await run('explain',{...body,images:['https://invalid.example/image']})).toHaveProperty('error')
  await run('explain',body)
  expect(calls[1]!.url).toBe('https://openrouter.ai/api/v1/chat/completions')
  expect(JSON.parse(calls[1]!.body).provider).toEqual({allow_fallbacks:false,require_parameters:true,data_collection:'deny'})
  expect((await run('explain',body)).error).toMatch(/limit/)
  expect(calls).toHaveLength(2)
})
it('requires a new test after relaunch and supports forgetting the stored provider',async()=>{
  const {run,restart,storage}=setup(true)
  const {version}=await run('configure',settings)
  await run('test',{version})
  const invoke=restart()
  expect((await invoke(id,'settings')).verified).toBe(false)
  expect(await invoke(id,'generate',{version,...sample})).toHaveProperty('error')
  await invoke(id,'forget')
  expect(storage.size).toBe(0)
})
it('cancels requests, sanitizes errors, rejects malformed JSON and never retries',async()=>{
  const {run,calls,respond}=setup()
  const {version}=await run('configure',settings)
  await run('test',{version})
  respond('wait')
  const pending=run('generate',{version,...sample})
  await run('cancel')
  expect((await pending).error).toMatch(/Canceled/)
  respond('bad')
  expect((await run('generate',{version,...sample})).error).not.toContain(settings.key)
  respond('{')
  expect((await run('generate',{version,...sample})).error).toMatch(/JSON/)
  expect(calls).toHaveLength(4)
})
