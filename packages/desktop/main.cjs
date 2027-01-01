const { app, BrowserWindow, ipcMain, protocol, safeStorage, net, dialog } = require('electron')
const { join, resolve, sep } = require('node:path')
const { readFile } = require('node:fs/promises')
const { createPractice } = require('./practice-client.cjs')
const { Vault, scope } = require('./vault.cjs')

protocol.registerSchemesAsPrivileged([{ scheme:'pd', privileges:{ secure:true, standard:true, supportFetchAPI:true } }])
const { createAssistant } = require('./assistant.cjs')
let window, vault, account, practice, assistant
const permitted = new Set()
const valid = id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id)
const active = () => account && Date.now() < account.until
const week = 7*24*60*60*1000
function overview() {
  const local = vault.list('private:info:')
  if (!active()) return {local, secure:!!vault.key}
  const {origin,user,until} = account
  const cached = account.practice || vault.key ? vault.list(scope(account)+'info:') : []
  return {local, secure:!!vault.key, origin,user,until,cached,practice:!!account.practice,paused:!!account.paused}

}
function authorize(e) {
  if (e.sender !== window?.webContents || e.senderFrame !== window.webContents.mainFrame ||
      !e.senderFrame.url.startsWith('pd://app/')) throw Error('Untrusted window')
}
function lock() {
  practice?.stop()
  practice = undefined
  account = undefined
  permitted.clear()
  vault.delete('session')
}
function dbKey(id) {
  if (!valid(id)) throw Error('Invalid project')
  if (id.startsWith('local-')) return 'private:'
  if (!active()) throw Error('Sign in again to unlock saved work')
  return scope(account)
}
function storage(action,id,value) {
  if (action === 'overview') return overview()
  if (action === 'pausePractice') {
    if (!active() || !account.practice || typeof value !== 'boolean') throw Error('Open the practice workspace first')
    account.paused = value
    return value
  }
  const prefix = dbKey(id), local = prefix === 'private:'
  const data = prefix+'data:'+id, meta = prefix+'info:'+id, outbox = prefix+'pending:'+id
  if (action === 'read' && !local && !permitted.has(id) && !vault.read(meta)) throw Error('Download this database first')
  if (action === 'read') return {snapshot:vault.load(data),pending:vault.load(outbox) ?? []}
  if (action === 'updatePrivate' && local) {
    const info = vault.load(meta)
    if (!info) throw Error('The private project could not be found.')
    if (typeof value?.archived === 'boolean') info.archived = value.archived
    if (typeof value?.name === 'string' && value.name.trim()) info.name = value.name.trim().slice(0,200)
    vault.save(meta,info)
    return
  }
  if (action === 'forget') {
    if (local || vault.load(outbox)?.length) throw Error('Synchronize pending edits first')
    vault.delete(meta); vault.delete(data); return
  }
  if (action !== 'save' || (!local && !permitted.has(id) && !vault.read(meta))) throw Error('Offline storage is unavailable')
  vault.transaction(()=>{
    if (value.snapshot) {
      vault.save(data,value.snapshot)
      const details = local ? {updated:Date.now(), models:value.snapshot.entities.filter(e=>e.kind==='model').length} : {}
      vault.save(meta,{id,name:String(value.name),pending:value.pending.length,...details})
    } else {
      const info = vault.load(meta)
      if (!info) throw Error('Download the database first')
      vault.save(meta,{...info,pending:value.pending.length})
    }
    vault.save(outbox,value.pending)
  })
}

async function request(origin,method,path,body,cookie='') {
  const url = new URL('/api'+path,origin)
  if (url.origin !== origin || !url.pathname.startsWith('/api/')) throw Error('Invalid address')
  const res = await net.fetch(url.href,{method,redirect:'error',credentials:'omit',
    headers:{'content-type':'application/json', ...(cookie?{cookie}:{})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)})
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : {}
  return {status:res.status,data,cookie:res.headers.get('set-cookie')?.split(';')[0]}
}
async function remote(method,path,body) {
  if (method === 'PRACTICE') {
    if (active()) throw Error('Sign out before starting another workspace.')
    lock()
    const worker = createPractice(
      join(app.isPackaged ? process.resourcesPath : join(__dirname,'dist'), 'practice.cjs'),
      join(app.getPath('userData'),'practice.sqlite'))
    practice = worker
    try {
      const {user,id} = await worker.ready
      const {status,data} = await worker.request('GET','/databases/'+id+'/sync')
      if (status !== 200 || !data.offline) throw Error('Could not open the sample database')
      account = {origin:'practice://local',user,practice:true,until:Date.now()+week}
      permitted.add(id)
      const {pending} = storage('read',id)
      storage('save',id,{name:'Meridian Supplies',snapshot:data,pending})
      return {status:200,data:{id}}
    } catch (error) { lock(); throw error }
  }
  if (method === 'LOGIN') {
    if (practice && !active()) lock()
    if (practice) throw Error('Close practice before connecting to a company.')
    const url = new URL(body.origin)
    if (url.username || url.password || url.pathname!=='/' || url.search || url.hash ||
        !(url.protocol==='https:' || (url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) throw Error('Use an HTTPS server address.')
    const signed = await request(url.origin,'POST','/login',{login:body.login,password:body.password})
    if (signed.status!==200 || !signed.cookie?.startsWith('pd_session=') || !valid(signed.data.user?.id))
      return {status:signed.status===200?400:signed.status,data:{error:signed.data.error || 'Invalid server response'}}
    lock()
    account = {origin:url.origin, user:signed.data.user, cookie:signed.cookie, until:Date.now()+week}
    if (vault.key) vault.save('session',account)
    return {status:200,data:overview()}
  }
  if (method === 'LOGOUT') {
    const prev = account
    lock()
    if (prev && !prev.practice) await request(prev.origin,'POST','/logout',{},prev.cookie).catch(()=>{})
    return {status:200,data:{}}
  }
  if (!active()) return {status:401,data:{error:'Sign in again to unlock saved work'}}
  if (!['GET','PUT','POST','DELETE'].includes(method) || !/^\/(people|databases)(\/|\?|$)/.test(path) ||
      path.includes('..') || /[\\#]/.test(path)) throw Error('Unsupported request')
  const current = account
  const {status,data} = current.practice
    ? current.paused ? {status:503,data:{error:'Practice is offline'}} : await practice.request(method,path,body)
    : await request(current.origin,method,path,body,current.cookie)
  if (current !== account) throw Error('Account changed')
  if (status===401) lock()
  if (method==='GET' && path==='/databases' && status===200 && vault.key) {
    const prefix=scope(current)
    for (const cached of vault.list(prefix+'info:')) {
      if (data.some(d=>d.id===cached.id && d.offline)) continue
      permitted.delete(cached.id)
      vault.delete(prefix+'info:'+cached.id)
      vault.delete(prefix+'data:'+cached.id)
    }
  }
  const match = /^\/databases\/([\w-]+)\/sync(?:\?|$)/.exec(path)
  if (match && method==='GET') {
    const id = match[1], prefix = scope(current)
    if (status===200 && data.offline) permitted.add(id)
    else if ([200,403,404].includes(status)) {
      permitted.delete(id)
      vault.delete(prefix+'info:'+id)
      vault.delete(prefix+'data:'+id)
      // Keep the encrypted queue for recovery after access is restored.
    }
  }
  return {status,data}
}
async function start() {
  const root = resolve(__dirname,app.isPackaged?'web':'../web/dist')
  const mime = {js:'text/javascript',css:'text/css',svg:'image/svg+xml',woff2:'font/woff2',woff:'font/woff',html:'text/html'}
  protocol.handle('pd',async req=>{
    const url = new URL(req.url)
    const file = url.pathname.startsWith('/assets/') || url.pathname==='/icon.svg' ? decodeURIComponent(url.pathname.slice(1)) : 'index.html'
    const path = resolve(root,file)
    if (url.host!=='app' || !path.startsWith(root+sep)) return new Response(null,{status:404})
    return new Response(await readFile(path),{headers:{
      'content-type':mime[path.split('.').pop()] || 'application/octet-stream',
      'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src blob: 'self'; worker-src blob: 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
    }})
  })
  vault = new Vault(join(app.getPath('userData'),'projects.sqlite'))
  // A keyring failure must leave the encrypted records intact and private work accessible.
  try {
    await vault.unlock(safeStorage)
    account = vault.key && vault.load('session')
  } catch {
    vault.key = undefined
    console.warn('Could not unlock secure storage. Company projects are online only.')
  }
  assistant=createAssistant(vault,join(app.isPackaged ? process.resourcesPath : join(__dirname,'dist'),'assistant'))
  ipcMain.handle('assistant',async(e,id,action,params)=>{
    authorize(e)
    if(!valid(id) || !id.startsWith('local-') || new URL(e.senderFrame.url).pathname.split('/').slice(1,3).join('/')!=='d/'+id)
      return {error:'Open your private project first.'}
    return assistant.invoke(id,action,params)
  })
  ipcMain.on('store',(e,...args)=>{
    try { authorize(e); e.returnValue = {data:storage(...args)} }
    catch(err) { e.returnValue = {error:err.message} }
  })
  ipcMain.handle('request',async(e,...args)=>{authorize(e); return remote(...args)})
  window = new BrowserWindow({width:1440,height:920,minWidth:850,minHeight:610,autoHideMenuBar:true,
    webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,preload:join(__dirname,'preload.cjs')}})
  window.webContents.on('did-navigate-in-page',(_,url,main)=>{
    if(main && !new URL(url).pathname.startsWith('/d/local-')) assistant.stop()
  })
  window.webContents.on('render-process-gone',()=>assistant.stop())
  window.webContents.on('will-prevent-unload', event=>{
    const answer = dialog.showMessageBoxSync(window,{
      type:'warning', title:'Unsent edits', buttons:['Keep working','Close and lose edits'],
      defaultId:0, cancelId:0, message:'This online-only workspace has unsent edits.',
      detail:'Wait for “Up to date” before closing to keep your changes.'
    })
    if (answer===1) event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  window.webContents.on('will-navigate',e=>e.preventDefault())
  window.webContents.session.setPermissionRequestHandler((_w,_p,done)=>done(false))
  await window.loadURL('pd://app/')
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',()=>{window?.restore();window?.focus()})
  app.on('window-all-closed',()=>app.quit())
  app.on('will-quit',()=>{assistant?.stop();practice?.stop();vault?.close()})
  app.whenReady().then(start).catch(e=>{console.error(e);app.exit(1)})
}
