import {_electron as electron,expect} from '@playwright/test'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {zipSync,strToU8} from 'fflate'
import {fromLines} from '../packages/core/src/assistant/proposal.ts'

const profile=mkdtempSync(join(tmpdir(),'designer-ai-'))
const proposed=fromLines('Claim review','Review receipts | Director\nApprove claim | Finance\nPay claim | Payroll')
proposed.steps.forEach(s=>s.source='S1')
proposed.assumptions=[]
let requests=0,failed=true,invalid=false
const api=createServer(async(req,res)=>{
  if(req.url!=='/v1/chat/completions'||req.headers.authorization!=='Bearer fake-test-key'){
    res.writeHead(401).end();return
  }
  let body=''
  for await (const item of req)body+=item
  const data=JSON.parse(body)
  const mode=data.response_format.json_schema.name
  if(data.model!=='sample-model'||body.includes('Training project')||body.includes('Confidential appendix'))invalid=true
  if(mode==='generate'&&(!body.includes('Review receipts')||!body.includes('فحص المستندات')))invalid=true
  if(mode==='generate'&&requests===5&&!body.includes('data:image/png;base64,'))invalid=true
  requests++
  if(failed){failed=false;res.writeHead(503).end();return}
  const result=mode==='generate'?proposed:mode==='test'?{answer:'ready',references:[]}:{answer:'Verify payment ownership.',references:['E2']}
  res.setHeader('Content-Type','application/json')
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(result)}}]}))
})
await new Promise(ok=>api.listen(0,'127.0.0.1',ok))
let app,page
const errors=[]
const button=name=>page.getByRole('button',{name,exact:true})
const field=name=>page.getByLabel(name,{exact:true})
const dialog=()=>page.getByRole('dialog')
const open=async()=>{await button('Designer AI').click();await expect(dialog()).toBeVisible()}
const shot=async name=>{
  if(process.env.PD_SCREENSHOTS)await page.screenshot({path:join(process.env.PD_SCREENSHOTS,'ai-'+name+'.png')})
}
async function start(){
  const args=['--user-data-dir='+profile]
  if(process.platform==='linux'&&!process.env.DISPLAY)args.push('--ozone-platform=headless','--disable-gpu')
  if(!process.env.PD_INSTALLED)args.push(resolve('packages/desktop'))
  app=await electron.launch({args,executablePath:process.env.PD_INSTALLED,timeout:45000})
  page=await app.firstWindow()
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await page.setViewportSize({width:1360,height:850})
  await expect(page.getByText('Your workspaces')).toBeVisible({timeout:20000})
}
const save=async name=>{
  await button('Preview and validate').click()
  await page.getByLabel(/I reviewed the diagram/).check()
  if(name==='Create combined draft'){
    await expect(dialog()).toContainText('Director')
    await expect(dialog()).toContainText('Manager')
  }
  await shot('validated')
  await button(name).click()
  await expect(dialog()).toHaveCount(0)
}
try{
  await start()
  await field('Project name').fill('Training project')
  await button('Create project').click()
  await open()
  await shot('start')
  await page.getByText('Try an example',{exact:true}).click()
  await page.locator('summary').filter({hasText:'Edit routing'}).nth(2).click()
  await field('Condition 3 / 1').fill('No')
  await expect(button('Preview and validate')).toBeDisabled()
  await field('Condition 3 / 1').fill('Approved')
  await button('Preview and validate').click()
  await expect(page.getByLabel(/I reviewed the diagram/)).toBeVisible()
  await page.locator('summary').filter({hasText:'Walk through'}).click()
  await button('Next → Review claim').click()
  await button('Next → Claim approved?').click()
  await button('No → Explain rejection').click()
  await button('Next → Rejection sent').click()
  await expect(dialog()).toContainText('Review claim → Claim approved? → Explain rejection → Rejection sent')
  await button('Close').click()
  await open()
  console.log('PASS invalid branch blocked and rejection walkthrough without saving')
  await page.getByText('Build from a list',{exact:true}).click()
  await field('Process name').fill('Claim review')
  await field('Task | Role | System').fill('Review receipts | Manager\nApprove claim | Finance')
  await button('Prepare draft').click()
  await save('Save new draft')
  await expect(page.locator('.canvas')).toContainText(/Review\s*receipts/)
  console.log('PASS manual assisted creation without a provider')
  await open()
  await button('Find').click()
  await field('Find a process').fill('Claim review')
  await button('Search project').click()
  await expect(button('Open')).toBeVisible({timeout:55000})
  await expect(dialog()).not.toContainText('Semantic search unavailable')
  expect(requests).toBe(0)
  await button('AI settings').click()
  await field('API base URL').fill('http://127.0.0.1:'+api.address().port+'/v1')
  await field('Model ID').fill('sample-model')
  await shot('settings')
  await field('API key').fill('fake-test-key')
  await button('Save and test').click()
  await expect(dialog()).toContainText('HTTP 503')
  await button('Save and test').click()
  await expect(dialog()).toContainText('Verified sample-model')
  await button('Done').click()
  console.log('PASS local semantic search, explicit provider setup and failure recovery')
  await button('Create').click()
  const doc=zipSync({'word/document.xml':strToU8(
    '<w:document><w:body><w:p><w:r><w:t>Review receipts (Director). Approve claim (Finance). Pay claim (Payroll).</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>فحص المستندات من قبل المدير</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Confidential appendix · Exclude this section</w:t></w:r></w:p></w:body></w:document>')})
  await field('Source document').setInputFiles({name:'chart.png',mimeType:'image/png',buffer:readFileSync('packages/core/test/fixtures/branch.png')})
  await expect(dialog()).toContainText('1 of 1 sections')
  await button('Review AI request').click()
  await expect(dialog()).toContainText('text only')
  await field('Source document').setInputFiles({name:'example.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:Buffer.from(doc)})
  await expect(dialog()).toContainText('3 of 3 sections')
  await page.locator('.ai-list label').last().click()
  await shot('source')
  await button('Find similar locally').click()
  await expect(button('Open')).toBeVisible({timeout:50000})
  expect(requests).toBe(2)
  await button('Back to source').click()
  await expect(dialog()).toContainText('2 of 3 sections')
  await button('Review AI request').click()
  await expect(dialog()).not.toContainText('Confidential appendix')
  await expect(button('Send request')).toBeDisabled()
  expect(requests).toBe(2)
  await page.getByLabel(/I approve sending/).check()
  await button('Send request').click()
  await expect(page.getByText('Review the proposal')).toBeVisible({timeout:40000})
  await page.locator('.ai-choice').first().click()
  await expect(dialog()).toContainText('Manager')
  await expect(dialog()).toContainText('Director')
  await page.locator('.ai-diff label').filter({hasText:'Manager'}).click()
  await shot('compare')
  await save('Create combined draft')
  await expect(page.getByRole('tab',{name:/Revision/})).toBeVisible()
  await expect(page.locator('.canvas')).not.toContainText('Pay claim')
  console.log('PASS document preview, opt-in, filtering and selective merge')
  await open()
  await button('Coach').click()
  await button('Review question').click()
  await page.getByLabel(/I approve sending/).check()
  await button('Send request').click()
  await expect(dialog()).toContainText('Verify payment ownership.')
  expect(requests).toBe(4);expect(invalid).toBe(false)
  await button('AI settings').click()
  await field('Include images in the test').check()
  await button('Save and test').click()
  await expect(dialog()).toContainText('Text and image request accepted')
  await button('Done').click()
  await button('Create').click()
  const picture=zipSync({
    'word/document.xml':strToU8('<w:document><w:body><w:p><w:t>Review receipts · فحص المستندات</w:t></w:p><w:p><w:drawing><a:blip r:embed="img"/></w:drawing></w:p></w:body></w:document>'),
    'word/_rels/document.xml.rels':strToU8('<Relationships><Relationship Id="img" Target="media/branch.png"/></Relationships>'),
    'word/media/branch.png':readFileSync('packages/core/test/fixtures/branch.png')
  })
  await field('Source document').setInputFiles({name:'diagram.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:Buffer.from(picture)})
  await expect(dialog()).toContainText('2 of 2 sections')
  await button('Review AI request').click()
  await expect(page.getByAltText('Selected visual 1')).toBeVisible()
  expect(requests).toBe(5)
  await page.getByLabel(/I approve sending/).check()
  await button('Send request').click()
  await expect(page.getByText('Review the proposal')).toBeVisible({timeout:40000})
  expect(requests).toBe(6);expect(invalid).toBe(false)
  console.log('PASS picture excluded for text only and shared by consent with a simulated vision API')
  await button('Close').click()
  await app.close()
  await start()
  await page.getByText('Training project').first().click()
  await expect(page.locator('.overview')).toContainText('Claim review · Revision')
  const data=await page.evaluate(()=>{
    const id=window.desktop.store('overview').data.local[0].id
    return window.desktop.store('read',id).data.snapshot.entities
  })
  const models=data.filter(e=>e.kind==='model')
  expect(models).toHaveLength(2)
  const parent=models.find(m=>!m.masterId),variant=models.find(m=>!!m.masterId)
  expect(variant.masterId).toBe(parent.id)
  const actor=model=>data.filter(e=>e.kind==='occ'&&e.modelId===model.id).map(e=>data.find(d=>d.id===e.defId)).flatMap(task=>data.filter(e=>e.type==='executes'&&e.dst===task.id).map(e=>data.find(d=>d.id===e.src).attrs.name.en))
  expect(actor(parent)).toContain('Manager')
  expect(actor(variant)).toContain('Director')
  expect(actor(parent)).not.toContain('Director')
  expect(JSON.stringify(data)).not.toContain('fake-test-key')
  if(process.env.PD_CASES){
    await button('Projects').click()
    await page.locator('input[type=file]').setInputFiles(join(process.env.PD_CASES,'Training library.pdb.json'))
    await expect(page.locator('.model-list').last()).toContainText('Employee onboarding')
    await open()
    await field('Source document').setInputFiles(join(process.env.PD_CASES,'01-en.docx'))
    await expect(dialog()).toContainText('9 of 9 sections')
    await page.locator('.ai-list img').scrollIntoViewIfNeeded()
    await expect(page.locator('.ai-list img')).toBeVisible()
    await shot('word')
    await button('Find similar locally').click()
    await expect(dialog()).toContainText('Employee onboarding',{timeout:55000})
    await expect(dialog()).toContainText('Search 10 EPC')
    await shot('matches')
    expect(requests).toBe(6)
    console.log('PASS restored ten-model training library, embedded Word diagram and local lookup')
  }
  expect(errors).toEqual([])
  console.log('PASS grounded coaching, variant, original preservation and restart')
}catch(e){
  if(page&&!page.isClosed()){
    console.log((await page.locator('body').innerText()).slice(-980))
    await shot('error')
  }
  throw e
}finally{
  await app?.close()
  api.closeAllConnections();api.close()
  rmSync(profile,{recursive:true,force:true,maxRetries:4})
}
