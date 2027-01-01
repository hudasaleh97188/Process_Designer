import {parentPort} from 'node:worker_threads'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Tokenizer} from '@huggingface/tokenizers'
import * as ort from '../../node_modules/onnxruntime-web/dist/ort.node.min.js'

// One worker per open project. All inference assets are local, including the WASM loader.
const path=name=>join(__dirname,name)
ort.env.wasm.numThreads=1
ort.env.wasm.wasmPaths=pathToFileURL(__dirname+'/').href
ort.env.wasm.wasmBinary=readFileSync(path('ort-wasm-simd-threaded.wasm'))
const tokenizer=new Tokenizer(JSON.parse(readFileSync(path('tokenizer.json'),'utf8')), {})
const session=ort.InferenceSession.create(readFileSync(path('model_quantized.onnx')),{executionProviders:['wasm']})
const cache=new Map()
async function encode(input) {
  if(cache.has(input)) return cache.get(input)
  const model=await session
  const ids=tokenizer.encode(input).ids
  if(ids.length>192) ids.splice(191,ids.length-192)
  const inputs={}
  for(const key of model.inputNames) {
    const data=key==='input_ids'?ids:ids.map(()=>key==='attention_mask'?1:0)
    inputs[key]=new ort.Tensor('int64',BigInt64Array.from(data,BigInt),[1,ids.length])
  }
  const tensor=(await model.run(inputs))[model.outputNames[0]]
  const v=new Float32Array(384)
  if(tensor.data.length!==ids.length*v.length) throw Error('Unexpected embedding shape')
  for(let i=0;i<tensor.data.length;i++) v[i%384]+=tensor.data[i]
  const norm=Math.hypot(...v)
  if(!norm) throw Error('Invalid embedding')
  for(let i=0;i<384;i++) v[i]/=norm
  if(cache.size>=2048) cache.delete(cache.keys().next().value)
  cache.set(input,v)
  return v
}
parentPort.on('message',async({id,query,texts})=>{
  try {
    const q=await encode('query: '+query), scores=[]
    for(const text of texts) {
      const p=await encode('passage: '+text)
      scores.push(q.reduce((s,x,i)=>s+x*p[i],0))
    }
    parentPort.postMessage({id,scores})
  } catch {parentPort.postMessage({id,error:true})}
})
