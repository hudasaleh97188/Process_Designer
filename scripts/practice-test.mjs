import { _electron as electron, expect } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const profile = mkdtempSync(join(tmpdir(),'designer-practice-'))
const shots = process.env.PD_SCREENSHOTS
const installed = process.env.PD_INSTALLED
const errors = []
let app, page
async function start() {
  const args = ['--user-data-dir='+profile]
  if (process.platform==='linux' && !process.env.DISPLAY) args.push('--ozone-platform=headless','--disable-gpu')
  if (!installed) args.push(resolve('packages/desktop'))
  app = await electron.launch({ args, executablePath:installed, timeout:45000 })
  page = await app.firstWindow()
  if (shots && process.env.PD_WIDE) await page.setViewportSize({width:1360,height:850})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  await expect(page.getByText('Your workspaces')).toBeVisible({timeout:15000})
}
async function capture(name) {
  if (!shots) return
  await expect(page.locator('.toast')).toHaveCount(0,{timeout:10000})
  await page.screenshot({path:join(shots,name+'.png')})
}
const button = name => page.getByRole('button',{name,exact:true})
const status = () => page.locator('.desktop-status')
const openPractice = async () => {
  await button('Open practice workspace').click()
  await expect(status()).toHaveText('Up to date',{timeout:30000})
  await expect(page.getByText('Practice',{exact:true})).toBeVisible()
}
const guided = async name => {
  await button('Build from steps').click()
  await page.getByLabel('Process name').fill(name)
  await page.getByLabel('task 1').fill('Review invoice')
  await page.getByLabel('role 1').fill('Buyer')
  await button('+ Add step').click()
  await page.getByLabel('task 2').fill('Approve payment')
  await page.getByLabel('role 2').fill('Manager')
  await capture('steps')
  await button('Create diagram').click()
  await expect(page.getByRole('tab',{name:new RegExp(name)})).toBeVisible()
}
try {
  await start()
  await capture('projects')
  await openPractice()
  await capture('practice')
  await guided('Travel expenses')
  await expect(status()).toHaveText('Up to date',{timeout:15000})
  await button('Go offline').click()
  await expect(status()).toContainText('Offline')
  await page.locator('.canvas .node').first().dblclick()
  const edit = page.locator('.name-editor textarea')
  await edit.fill('Expense submitted')
  await edit.press('Enter')
  await expect(status()).toContainText('1 pending')
  await capture('disconnected')
  await app.close()
  console.log('PASS isolated practice startup, guided model and disconnected edit')

  await start()
  await openPractice()
  await page.locator('.model-list').last().getByText('Travel expenses').click()
  await expect(page.locator('.canvas')).toContainText('Expense submitted')
  await button('Go offline').click()
  await button('Reconnect').click()
  await expect(status()).toHaveText('Up to date',{timeout:15000})
  await button('Model').click()
  await page.getByRole('menuitem',{name:'Publish to the portal…'}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Publish'}).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('link',{name:'Portal'}).click()
  await page.locator('.portal-main main').getByText('Travel expenses').first().click()
  await expect(page.locator('.portal-main main')).toContainText('Expense submitted')
  await capture('published')
  await page.getByText('Open designer').click()
  await button('Model').click()
  await page.getByRole('menuitem',{name:'Start a new draft'}).click()
  await expect(page.locator('.canvas .node').first()).toBeVisible()
  await expect(page.locator('.palette').first()).toBeVisible()
  await page.locator('.canvas .node').first().dblclick()
  await page.locator('.name-editor textarea').fill('Unpublished revision')
  await page.locator('.name-editor textarea').press('Enter')
  await expect(status()).toHaveText('Up to date',{timeout:15000})
  await page.getByRole('link',{name:'Portal'}).click()
  await page.locator('.portal-main main').getByText('Travel expenses').first().click()
  await expect(page.locator('.portal-main main')).toContainText('Expense submitted')
  await expect(page.locator('.portal-main main')).not.toContainText(/Unpublished\s*revision/)
  await page.getByText('Open designer').click()
  await expect(page.locator('.canvas')).toContainText(/Unpublished\s*revision/)
  console.log('PASS new draft remains separate from the published version')
  await button('Projects').click()
  await button('Exit practice').click()
  await expect(page.getByLabel('Server address')).toBeVisible()
  console.log('PASS automatic recovery, reconnection, publication and return to Projects')

  await page.getByLabel('Project name').fill('Finance')
  await button('Create project').click()
  await guided('Monthly expenses')
  await button('Projects').click()
  await button('More for Finance').click()
  await page.getByText('Rename project',{exact:true}).click()
  await page.getByLabel('New project name').fill('Finance team')
  await button('Save name').click()
  await button('More for Finance team').click()
  const saved = join(profile,'copy.pdb.json')
  await app.evaluate(({BrowserWindow},path)=>{
    BrowserWindow.getAllWindows()[0].webContents.session.once('will-download',(_event,item)=>item.setSavePath(path))
  },saved)
  await page.getByRole('menuitem',{name:'Save backup…'}).click()
  await expect.poll(()=>existsSync(saved)).toBe(true)
  const dump=JSON.parse(readFileSync(saved,'utf8'))
  expect(dump.entities.filter(e=>e.kind==='model')).toHaveLength(1)
  await button('More for Finance team').click()
  await page.getByRole('menuitem',{name:'Archive project'}).click()
  await button('Archived (1)').click()
  await button('Unarchive').click()
  await expect(button('More for Finance team')).toBeVisible()
  const choose = page.locator('input[type=file]')
  const broken = join(profile,'broken.pdb.json')
  writeFileSync(broken,JSON.stringify({...dump,entities:[...dump.entities,dump.entities[0]]}))
  await choose.setInputFiles(broken)
  await expect(page.getByText('This backup contains duplicate identifiers.')).toBeVisible()
  await choose.setInputFiles(saved)
  await expect(page.locator('.model-list').last()).toContainText('Monthly expenses')
  await button('Projects').click()
  for (const title of ['Finance team','Finance team (restored)']) await expect(button('More for '+title)).toBeVisible()
  await capture('recovered')
  expect(errors).toEqual([])
  console.log('PASS backup export, archive, rename, invalid backup rejection and restore as a copy')
} catch (error) {
  console.error(errors)
  if(page && !page.isClosed()) {
    await capture('error')
    console.error((await page.locator('body').innerText()).slice(-680))
  }
  throw error
} finally {
  await app?.close()
  rmSync(profile,{force:true,recursive:true,maxRetries:3})
}
