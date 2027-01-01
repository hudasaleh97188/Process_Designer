// A real, isolated server for trying the editor and the reading portal.
// It receives internal messages only. No socket, credentials or company server is needed.
import { parentPort, workerData } from 'node:worker_threads'
import { randomUUID } from 'node:crypto'
import { buildApp } from '../server/src/app.ts'
import { Accounts } from '../server/src/accounts.ts'

async function start() {
  const app = await buildApp({ file: workerData.file })
  const accounts = new Accounts(app.store)
  const user = accounts.users()[0] ?? await accounts.create({
    login:'practice', name:'Practice author', role:'admin', password:randomUUID(),
  })
  const cookie = 'pd_session=' + accounts.open(user.id)
  async function api(method, path, payload) {
    const res = await app.inject({ method, url:'/api'+path, headers:{cookie}, payload })
    return { status:res.statusCode, data:res.headers['content-type']?.includes('json') ? res.json() : {} }
  }
  const existing = (await api('GET','/databases')).data
  let id = existing[0]?.id
  if (!id) {
    const result = await api('POST','/databases',{name:'Meridian Supplies',source:'sample'})
    if (result.status !== 200) throw Error('Could not create the sample database')
    id = result.data.id
  }
  const enabled = await api('PUT','/databases/'+id+'/offline',{enabled:true})
  if (enabled.status !== 200) throw Error('Could not enable practice downloads')
  parentPort.on('message',async ({key, method, path, body}) => {
    try {
      const response = await api(method,path,body)
      parentPort.postMessage({ key, response })
    } catch {
      parentPort.postMessage({ key, response:{status:500,data:{error:'Practice request failed'}} })
    }
  })
  parentPort.postMessage({ key:0, response:{ user:{ ...accounts.who(user), login:user.login }, id } })
}
start().catch(error=>{console.error(error);process.exit(1)})
