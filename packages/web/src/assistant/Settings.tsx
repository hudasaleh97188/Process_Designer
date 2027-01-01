import {useState} from 'react'
import {Button, Field} from '../ui/ui.tsx'
import type {AIProvider,Provider} from './client.ts'

export function Settings({service,value,change,close}:{service:AIProvider;value:Provider;change:(s:Provider)=>void;close:()=>void}){
  const [profile,setProfile]=useState(value.profile??'private')
  const [base,setBase]=useState(value.profile==='private'?value.base??'':'')
  const [model,setModel]=useState(value.model??''),[key,setKey]=useState('')
  const [limit,setLimit]=useState(value.limit??25)
  const [vision,setVision]=useState(value.vision??false),[strict,setStrict]=useState(value.strict??true)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const testing=profile==='openrouter'
  const keep=profile===value.profile && (testing || base===value.base) && value.hasKey
  const run=async(forget:boolean)=>{
    setBusy(true);setError('')
    try{
      if(forget){
        change(await service('forget'));setBase('');setModel('');setKey('')
      }else{
        const saved=await service<Provider>('configure',{base,profile,model:model.trim(),key,keepKey:keep&&!key,vision,strict,limit})
        change(saved);setKey('')
        change(await service('test',{version:saved.version}))
      }
    }catch(e){setError((e as Error).message)}
    finally {setBusy(false)}
  }
  return <div className="ai-settings stack">
    <h2>AI settings</h2>
    <p>Choose one endpoint. A test sends a short readiness prompt and, if enabled, a tiny test image. Your documents stay out of this check.</p>
    <fieldset className="ai-fields" disabled={busy}>
      <Field label="AI provider"><select value={profile} onChange={e=>{setProfile(e.target.value as typeof profile);setKey('');setModel('')}}>
        <option value="private">My OpenAI-compatible API</option><option value="openrouter">OpenRouter · External testing</option>
      </select></Field>
      <Field label="API base URL"><input type="url" disabled={testing} placeholder="https://ai.example.org/v1" value={testing?'https://openrouter.ai/api/v1':base} onChange={e=>{setKey('');setBase(e.target.value)}}/></Field>
      <Field label="Model ID"><input value={model} placeholder={testing?'provider/model':'Model identifier'} onChange={e=>setModel(e.target.value)}/></Field>
      <Field label="API key"><input type="password" autoComplete="off" placeholder={keep?'Leave empty to keep current key':testing?'Required':'Optional'} value={key} onChange={e=>setKey(e.target.value)}/></Field>
      <Field label="Requests per app session"><input type="number" min="1" max="500" value={limit} onChange={e=>setLimit(e.target.valueAsNumber||0)}/></Field>
      <div className="stack"><label><input type="checkbox" checked={vision} onChange={e=>setVision(e.target.checked)}/> Include images in the test</label>
        <label><input type="checkbox" checked={strict} onChange={e=>setStrict(e.target.checked)}/> Request JSON schema support</label></div>
    </fieldset>
    <p className="muted">{value.secure?'Credentials use operating-system protection.':'Protected storage unavailable. Settings last only until exit.'} Replacing the provider clears its saved credential. Test again after restarting. Requests may incur charges.</p>
    {testing&&<p className="ai-warning">OpenRouter sends data to an external service. Use synthetic examples only.</p>}
    {error&&<p role="alert">{error}</p>}
    {value.verified&&!error&&<p className="ai-ok" role="status">Verified {value.model} at {value.base} · {value.vision?'Text and image request accepted':'Text only'} · {value.used}/{value.limit} requests</p>}
    <div className="row"><Button kind="primary" busy={busy} onClick={()=>void run(false)}>{busy?'Testing…':'Save and test'}</Button>
      <Button disabled={busy} onClick={close}>Done</Button><span className="grow"/>{value.profile&&<Button disabled={busy} onClick={()=>void run(true)}>Forget provider</Button>}</div>
  </div>
}
