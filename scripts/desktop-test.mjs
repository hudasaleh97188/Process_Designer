import { _electron as electron, expect } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID, randomBytes } from 'node:crypto'
import { buildApp } from '../packages/server/src/app.ts'
const dir=mkdtempSync(join(tmpdir(),'pd-desktop-'))
const server=await buildApp({file:':memory:'})
let offline=false, deltas=0, dropAck=false, lost=0
server.addHook('onSend',async(req,reply,payload)=>{
  if (dropAck && req.method==='POST' && req.url.endsWith('/sync') && reply.statusCode===200) {
    dropAck=false
    lost++
    reply.code(503)
    return JSON.stringify({error:'Acknowledgement lost after commit'})
  }
  return payload
})
server.addHook('preSerialization',async(_req,_reply,data)=>{
  if (data?.delta) deltas++
  return data
})
server.addHook('onRequest',async(req,reply)=>{
  if(offline && !req.headers['x-test-local']) return reply.status(503).send({error:'Offline'})
})
const password=randomUUID()
const fake=process.platform==='linux' && process.env.PD_TEST_KEYRING==='1' && !process.env.PD_INSTALLED
if(fake) console.log('Testing with simulated OS key storage')
const testKey=randomBytes(32).toString('hex')
const url=await server.listen({host:'127.0.0.1',port:0})
const setup=await server.inject({method:'POST',url:'/api/setup',payload:{login:'owner',password,name:'Designer',sample:false}})
const headers={'x-test-local':'true',cookie:setup.headers['set-cookie'].split(';')[0]}
const db=(await server.inject({method:'POST',url:'/api/databases',headers,payload:{name:'Company'}})).json().id
await server.inject({method:'PUT',url:'/api/databases/'+db+'/offline',headers,payload:{enabled:true}})
let app
async function start(){
  const args=['--user-data-dir='+dir]
  if(process.platform==='linux' && !process.env.DISPLAY) args.push('--ozone-platform=headless','--disable-gpu')
  if(process.env.PD_TEST_NO_SANDBOX) args.push('--no-sandbox')
  if(!process.env.PD_INSTALLED) args.push(resolve(fake?'scripts/test-keyring.cjs':'packages/desktop'))
  app=await electron.launch({executablePath:process.env.PD_INSTALLED,args,env:{...process.env,...(fake?{PD_EPHEMERAL_TEST_KEY:testKey}:{})},timeout:45000})
  const page=await app.firstWindow()
  page.on('pageerror',e=>console.error(e.message))
  page.setDefaultTimeout(10000)
  await expect(page.getByText('Your workspaces')).toBeVisible({timeout:12000})
  return page
}
try {
  let p=await start()
  await p.getByLabel('Project name').fill('Private invoices')
  await p.getByText('Create project').click()
  await p.getByText('Build from steps').click()
  await p.getByLabel('Process name').fill('Invoice approval')
  await p.getByLabel('task 1').fill('Review invoice')
  await p.getByLabel('role 1').fill('Buyer')
  await p.getByLabel('system 1').fill('ERP')
  await p.getByText('Create diagram').click()
  await expect(p.getByRole('tab',{name:/Invoice approval/})).toBeVisible()
  await expect(p.getByText('Saved locally')).toBeVisible()
  console.log('PASS private project and guided diagram')
  await app.close()
  p=await start()
  await p.getByText('Private invoices').click()
  await expect(p.getByRole('heading',{name:'All models'})).toBeVisible()
  await expect(p.locator('.model-list').last().getByText('Invoice approval')).toBeVisible()
  await p.getByText('Projects',{exact:true}).click()
  console.log('PASS restart and SQLite recovery')
  await p.getByLabel('Server address').fill(url)
  await p.getByLabel('User name').fill('owner')
  await p.getByLabel('Password').fill(password)
  await p.getByText('Connect',{exact:true}).click()
  await p.getByText('Link to server').click()
  await p.getByLabel('Destination folder').selectOption({index:1})
  await p.getByText('Create shared drafts').click()
  await expect(p.getByText('Up to date')).toBeVisible()
  const models=(await server.inject({url:'/api/databases/'+db+'/models',headers})).json()
  expect(models).toMatchObject([{name:'Invoice approval',status:'draft'}])
  console.log('PASS sign-in and first server link')
  await p.getByText('Projects',{exact:true}).click()
  await expect(p.getByRole('button',{name:/^Company /})).toBeVisible()
  if(await p.getByText('Make available offline').count()){
    await p.getByText('Make available offline').click()
    await p.getByText('Available offline').waitFor()
    await app.close()
    p=await start()
    await p.getByText('Available offline').click()
    await expect(p.getByText('Up to date')).toBeVisible()
    console.log('PASS encrypted cache reopened')
    await p.locator('.model-list').last().getByText('Invoice approval').click()
    const status=p.locator('.desktop-status')
    const rename=async title=>{
      await p.locator('.canvas .node').first().dblclick()
      const field=p.locator('.name-editor textarea')
      await field.fill(title)
      await field.press('Enter')
      await expect(p.locator('.desktop-status')).toContainText('pending')
    }
    offline=true
    await expect(status).toContainText('Offline',{timeout:15000})
    await rename('Offline draft')
    await app.close()
    p=await start()
    await p.getByText(/1 pending/).click()
    await expect(p.locator('.desktop-status')).toContainText('1 pending')
    await p.locator('.model-list').last().getByText('Invoice approval').click()
    await expect(p.locator('.canvas .node').first()).toContainText('Offline draft')
    offline=false
    await expect(p.locator('.desktop-status')).toHaveText('Up to date',{timeout:20000})
    const syncPath='/api/databases/'+db+'/sync'
    const snapshot=async()=> (await server.inject({url:syncPath,headers})).json()
    const saved=(await snapshot()).entities.find(e=>e.attrs?.name?.en==='Offline draft')
    expect(saved).toBeTruthy()
    expect(deltas).toBeGreaterThan(0)
    console.log('PASS offline restart and automatic server sync with incremental refresh')
    offline=true
    await expect(p.locator('.desktop-status')).toContainText('Offline',{timeout:15000})
    await p.locator('.canvas .node').first().dblclick()
    const field=p.locator('.name-editor textarea')
    await field.fill('My draft'); await field.press('Enter')
    await expect(p.locator('.desktop-status')).toContainText('pending')
    await server.inject({method:'POST',url:'/api/databases/'+db+'/tx',headers,payload:{ops:[{t:'set',id:saved.id,p:['attrs','name','en'],v:'Team draft'}]}})
    offline=false
    await p.getByText('Review changes').click()
    await expect(p.getByRole('dialog')).toContainText('Team draft')
    await p.getByText('Apply my edit').click()
    await expect(p.locator('.desktop-status')).toHaveText('Up to date',{timeout:15000})
    expect((await snapshot()).entities.find(e=>e.id===saved.id).attrs.name.en).toBe('My draft')
    console.log('PASS explicit same-field conflict resolution')
    if (process.env.PD_STRESS==='1') {
      const first=(await snapshot()).seq
      offline=true
      await expect(p.locator('.desktop-status')).toContainText('Offline',{timeout:15000})
      for (let i=1;i<=100;i++) await rename('Offline revision '+i)
      await expect(p.locator('.desktop-status')).toContainText('100 pending')
      await app.close()
      p=await start()
      await p.getByText('100 pending').click()
      await p.locator('.model-list').last().getByText('Invoice approval').click()
      await expect(p.locator('.canvas')).toContainText(/Offline\s*revision\s*100/)
      dropAck=true
      offline=false
      await expect(p.locator('.desktop-status')).toHaveText('Up to date',{timeout:120000})
      const final=await snapshot()
      expect(lost).toBe(1)
      expect(final.seq-first).toBe(100)
      expect(final.entities.find(e=>e.id===saved.id).attrs.name.en).toBe('Offline revision 100')
      console.log('PASS 100 offline edits across restart and one missing acknowledgement with exactly 100 commits')
    }
    offline=true
    await expect(p.locator('.desktop-status')).toContainText('Offline',{timeout:15000})
    await p.locator('.canvas .node').first().dblclick()
    await p.locator('.name-editor textarea').fill('Held draft'); await p.locator('.name-editor textarea').press('Enter')
    await expect(p.locator('.desktop-status')).toContainText('pending')
    const allow=enabled=>server.inject({method:'PUT',url:'/api/databases/'+db+'/offline',headers,payload:{enabled}})
    await allow(false)
    offline=false
    await expect(p.getByText(/Offline access has been disabled/)).toBeVisible({timeout:15000})
    expect((await snapshot()).entities.find(e=>e.id===saved.id).attrs.name.en).toBe(process.env.PD_STRESS==='1'?'Offline revision 100':'My draft')
    await allow(true)
    await p.getByRole('button',{name:'All databases'}).click()
    await p.getByText('Make available offline').click()
    await expect.poll(async()=> (await snapshot()).entities.find(e=>e.id===saved.id).attrs.name.en,{timeout:20000}).toBe('Held draft')
    console.log('PASS policy revocation and recovery of pending work')
    await p.getByRole('button',{name:'Sign out'}).click()
    await expect(p.getByLabel('Server address')).toBeVisible()
    await expect(p.getByText('Private invoices')).toBeVisible()
    await expect(p.getByRole('button',{name:/^Company /})).toHaveCount(0)
    console.log('PASS sign-out locks company work and preserves private projects')
  } else if(process.platform==='win32') throw Error('Windows secure storage unavailable')
  else console.log('SKIP OS cache without a secure keyring')
} catch(e) {
  if (app) console.error((await app.windows()[0]?.locator('body').innerText({timeout:1000}))?.slice(0,800))
  throw e
} finally {
  await app?.close()
  await server.close()
  rmSync(dir,{recursive:true,force:true,maxRetries:3})
}
