import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const out='packages/desktop/dist/assistant'
mkdirSync(out,{recursive:true})
const model='node_modules/researchbook-e5-multi/'
const manifest=JSON.parse(readFileSync(model+'manifest.json','utf8'))
for(const file of ['model_quantized.onnx','tokenizer.json']){
  const data=readFileSync(model+file)
  if(createHash('sha256').update(data).digest('hex')!==manifest.files[file].sha256) throw Error('Invalid embedding asset '+file)
  copyFileSync(model+file,out+'/'+file)
}
copyFileSync(model+'manifest.json',out+'/manifest.json')
copyFileSync('node_modules/@huggingface/tokenizers/LICENSE',out+'/tokenizer-LICENSE')
const ort='node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded'
for (const ext of ['mjs','wasm']) copyFileSync(ort+'.'+ext,out+'/ort-wasm-simd-threaded.'+ext)
writeFileSync(out+'/NOTICE.txt',[
  'Multilingual E5 small by Microsoft Research. MIT license. Quantized ONNX by Xenova via researchbook-e5-multi 1.0.0.',
  manifest.source,'ONNX Runtime Web. Copyright (c) Microsoft Corporation.',
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
  'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
].join('\n\n'))
await build({entryPoints:['packages/desktop/embedding.mjs'],bundle:true,platform:'node',format:'cjs',target:'node24',outfile:out+'/embed.cjs',legalComments:'eof'})
