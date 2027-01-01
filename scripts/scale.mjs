// Isolated capacity probe. Uses only generated content and a local SQLite file.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compose, connect, createModel, placeObject, Repo } from '@pd/core'
import { buildApp } from '../packages/server/src/app.ts'

const models = Number(process.argv[2] ?? 500)
if (!Number.isInteger(models) || models < 1 || models > 2000) throw Error('Choose 1 to 2000 models')
const root = randomUUID()
const repo = new Repo([{ kind: 'group', id: root, attrs: { name: { en: 'Company' } }, parentId: null, order: 0 }])
const ctx = { locale: 'en', user: 'Modeler', userId: 'sample' }
let object
for (let m = 1; m <= models; m++) {
  const { ops } = compose(repo, d => {
    const modelId = createModel(d, { name: 'Process '+m, type: 'epc', groupId: root }, ctx)
    let previous
    for (let i = 0; i < 12; i++) {
      const occ = placeObject(d, { modelId, symbol: i%2 ? 'function' : 'event',
        x: 100, y: 80+i*150, name: 'Step '+m+' / '+i }, ctx)
      if (previous) connect(d, { modelId, srcOcc: previous, dstOcc: occ })
      previous = occ
      object ??= d.repo.need('occ', occ).defId
    }
  })
  repo.apply(ops)
}

const dir = mkdtempSync(join(tmpdir(), 'pd-scale-'))
const app = await buildApp({ file: join(dir, 'bench.db') })
try {
  const setup = await app.inject({ method:'POST', url:'/api/setup', payload:{login:'owner',name:'Admin',password:randomUUID(),sample:false} })
  assert.equal(setup.statusCode, 200)
  const headers = { cookie: setup.headers['set-cookie'].split(';')[0] }
  const call = async (method, url, payload) => {
    const r = await app.inject({method,url,payload,headers})
    assert.equal(r.statusCode,200)
    return r
  }
  const {id} = (await call('POST','/api/databases',{name:'Generated',entities:[...repo.all()]})).json()
  const base = '/api/databases/'+id
  const initial = (await call('GET',base+'/sync')).json()
  await call('POST',base+'/tx',{id:randomUUID(),ops:[{t:'set',id:object,p:['attrs','name','en'],v:'Revised'}]})
  const fullUrl = base+'/sync?revision='+initial.revision
  const deltaUrl = fullUrl+'&since='+initial.seq
  const full = (await call('GET',fullUrl)).json()
  const patch = (await call('GET',deltaUrl)).json()
  const byId = list => new Map(list.map(e=>[e.id,e]))
  const restored = byId(initial.entities)
  for (const id of patch.delta.removed) restored.delete(id)
  for (const e of patch.delta.changed) restored.set(e.id,e)
  assert.deepEqual(restored,byId(full.entities))
  const idleUrl=base+'/sync?revision='+full.revision+'&since='+full.seq
  async function measure(url, concurrency = 1) {
    const times = []
    let bytes
    for (let i=0;i<20;i++) {
      const start=performance.now()
      const responses=await Promise.all(Array.from({length:concurrency},()=>call('GET',url)))
      times.push(performance.now()-start)
      bytes=responses[0].rawPayload.length
    }
    times.sort((a,b)=>a-b)
    return { bytes, concurrency, p50ms:+times[9].toFixed(2), p95ms:+times[18].toFixed(2) }
  }
  const snapshot=await measure(fullUrl), incremental=await measure(deltaUrl)
  console.log(JSON.stringify({node:process.version,models,entities:initial.entities.length,runs:20,
    snapshot,incremental,unchanged:await measure(idleUrl),eightPollBatch:await measure(idleUrl,8),
    reductionPercent:100*(1-incremental.bytes/snapshot.bytes)},null,2))
} finally {
  await app.close()
  rmSync(dir,{recursive:true,force:true})
}
