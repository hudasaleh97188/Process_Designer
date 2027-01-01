import {Unzip, UnzipInflate, strFromU8} from 'fflate'
import {parseXml, type XmlNode} from '../interop/xml.ts'

export interface ShapeMap {
  boxes:{id:string;label:string;x:number;y:number;w:number;h:number}[]
  links:{start:string;end:string}[]
}
export interface SourceBlock {id:string;kind:string;text:string; image?:string; drawing?:ShapeMap}
export interface Procedure {blocks:SourceBlock[];warnings:string[]}
const maxFile=16*1024*1024
// Stream small chunks and bound actual decompressed output, including archives with no size fields.
function unpack(bytes:Uint8Array){
  if(bytes.length>maxFile)throw Error('Choose a Word file under 16 MB.')
  const entries=new Map<string,Uint8Array>()
  let count=0, total=0,started=0
  const zip=new Unzip(file=>{
    if(++count>1600)throw Error('Too many entries in the Word file.')
    if(!/^word\/(document\.xml|_rels\/document\.xml\.rels|diagrams\/data\d+\.xml|media\/[^/]+\.(png|jpe?g))$/i.test(file.name))return
    if(entries.has(file.name))throw Error('Duplicate Word section.')
    const chunks:Uint8Array[]=[]
    started++
    let length=0,oversized=false
    file.ondata=(err,chunk,end)=>{
      if(oversized)throw Error('The expanded Word file is too large.')
      if(err)throw Error('Cannot decompress the Word file.')
      length+=chunk.length;total+=chunk.length
      oversized=length>8*1024*1024 || total>32*1024*1024
      if(oversized)throw Error('The expanded Word file is too large.')
      chunks.push(chunk)
      if(end){
        const body=new Uint8Array(length)
        let start=0
        for(const c of chunks){body.set(c,start);start+=c.length}
        entries.set(file.name,body)
        started--
      }
    }
    file.start()
  })
  zip.register(UnzipInflate)
  for(let i=0;i<bytes.length;i+=4096)zip.push(bytes.subarray(i,i+4096),i+4096>=bytes.length)
  if(started || !entries.has('word/document.xml'))throw Error('Choose an unencrypted .docx file with a document body.')
  return entries
}
function xml(bytes:Uint8Array){
  const body=strFromU8(bytes)
  if(/<!DOCTYPE|<!ENTITY/i.test(body))throw Error('Unsafe XML declaration in Word content.')
  return parseXml(body,{nodes:120000,depth:90})
}
function* walk(n:XmlNode):Generator<XmlNode>{
  if(['del','moveFrom','instrText'].includes(n.local))return
  yield n
  if(n.local==='AlternateContent'){
    const child=n.children.find(c=>c.local==='Choice')??n.children[0]
    if(child)yield*walk(child)
  }else for(const c of n.children)yield*walk(c)
}
const sub=(n:XmlNode,name:string)=>[...walk(n)].filter(c=>c.local===name)
function bodyText(n:XmlNode):string{
  if(['del','moveFrom','instrText','drawing','pict','object'].includes(n.local))return ''
  if(n.local==='t')return n.text
  if(n.local==='tab'||n.local==='br')return ' '
  return n.children.map(bodyText).join(n.local==='tc'?' ':'')
}
function drawing(n:XmlNode):ShapeMap{
  const boxes:ShapeMap['boxes']=[],links:ShapeMap['links']=[]
  for(const s of walk(n)){
    if(!['wsp','sp','cxnSp','shape','rect','roundrect','oval','line','polyline','connector'].includes(s.local))continue
    const start=sub(s,'stCxn')[0]?.attrs.id??s.attrs['o:connectfrom']?.split(',')[0]
    const end=sub(s,'endCxn')[0]?.attrs.id??s.attrs['o:connectto']?.split(',')[0]
    if(boxes.length+links.length>=200)throw Error('Split this diagram into smaller sections.')
    if(start || end){links.push({start:start??'?',end:end??'?'});continue}
    const id=sub(s,'cNvPr')[0]?.attrs.id??s.attrs.id??'shape'+(boxes.length+1)
    const label=sub(s,'t').map(t=>t.text).join(' ').trim()
    const offset=sub(s,'off')[0]?.attrs,extent=sub(s,'ext')[0]?.attrs
    if(label)boxes.push({id,label,x:Number(offset?.x),y:Number(offset?.y),w:Number(extent?.cx),h:Number(extent?.cy)})
  }
  return {boxes,links}
}
export function readWord(bytes:Uint8Array):Procedure{
  const files=unpack(bytes),doc=xml(files.get('word/document.xml')!)
  const blocks:SourceBlock[]=[],warnings=new Set<string>(),rels=new Map<string,string>()
  const relFile=files.get('word/_rels/document.xml.rels')
  if(relFile)for(const {attrs:r} of xml(relFile).children){
    if(r.TargetMode==='External' || !r.Target || r.Target.includes('..')){warnings.add('External links and linked files are excluded.');continue}
    rels.set(r.Id!,r.Target.startsWith('/')?r.Target.slice(1):'word/'+r.Target)
  }
  let chars=0
  function add(kind:string,text:string,extra:Partial<SourceBlock>={}){
    const value=text.trim()
    if(!value && !extra.image)return
    chars+=value.length
    if(blocks.length>=600 || chars>250000)throw Error('Split the document into smaller procedures.')
    blocks.push({id:'S'+(blocks.length+1),kind,text:value,...extra})
  }
  const body=sub(doc,'body')[0]
  if(!body)throw Error('The Word document has no body.')
  const handled=new Set<string>()
  const embedded=new Set<XmlNode>()
  for(const n of walk(body)){
    if(n.local==='p'&&!embedded.has(n)){
      const heading=/heading|title/i.test(sub(n,'pStyle')[0]?.attrs['w:val']??'')
      add(heading?'Heading':'Paragraph',bodyText(n))
    }
    if(n.local==='tbl'&&!embedded.has(n)){
      // Table rows are added here. Descendant paragraphs are skipped on the main walk.
      for(const row of sub(n,'tr'))add('Table',row.children.filter(t=>t.local==='tc').map(bodyText).join(' | '))
      for(const p of walk(n))embedded.add(p)
    }
    if(n.local==='drawing'||n.local==='pict'){
      for(const p of walk(n))embedded.add(p)
      const map=drawing(n)
      if(map.boxes.length){
        const text=[...map.boxes.map(b=>b.id+' = '+b.label),...map.links.map(c=>c.start+' → '+c.end)].join('\n')
        add('Word shapes',text,{drawing:map})
        if(!map.links.length || map.links.length<map.boxes.length-1 || map.links.some(c=>[c.start,c.end].some(k=>!map.boxes.some(b=>b.id===k))))
          warnings.add('Some shape connections are missing. Confirm the arrows before drafting.')
      }else if(!sub(n,'blip').length&&!sub(n,'relIds').length&&!sub(n,'imagedata').length)
        warnings.add('An unsupported drawing was skipped. Add a screenshot or describe the connections.')
    }
    if(n.local==='object')warnings.add('Embedded objects were not executed. Check their preview or describe them.')
    if(n.local==='blip'||n.local==='imagedata'||n.local==='relIds'){
      const rel=n.attrs['r:embed']??n.attrs['r:id']??n.attrs['r:dm']
      const path=rels.get(rel??'')??'',file=files.get(path)
      if(!file){warnings.add('A visual could not be read. Attach a PNG or JPEG screenshot for this part.');continue}
      if(handled.has(path))continue
      handled.add(path)
      if(n.local==='relIds' && /^word\/diagrams\/data\d+\.xml$/i.test(path)){
        const data=xml(file)
        const nodes=sub(data,'pt').map(p=>({id:p.attrs.modelId,label:sub(p,'t').map(x=>x.text).join('').trim()})).filter(x=>x.label)
        const links=sub(data,'cxn').map(c=>c.attrs).filter(a=>a.type==='parOf' || !a.type)
        add('SmartArt',[...nodes.map(b=>b.id+' = '+b.label),...links.map(c=>c.srcId+' contains '+c.destId)].join('\n'))
        warnings.add('SmartArt shows relationships. Confirm the sequence and decisions independently.')
        continue
      }
      const mime=file[0]===137&&file[1]===80?'png':file[0]===255&&file[1]===216?'jpeg':''
      if(!mime || file.length>2_900_000){warnings.add('A large or unsupported picture was skipped. Use a PNG or JPEG under 2.9 MB.');continue}
      let binary=''
      for(let i=0;i<file.length;i+=8192)binary+=String.fromCharCode(...file.subarray(i,i+8192))
      add('Picture','Embedded '+mime.toUpperCase(),{image:'data:image/'+mime+';base64,'+btoa(binary)})
    }
  }
  if(!blocks.length)throw Error('No readable content found. Paste the steps or attach a screenshot.')
  return {blocks,warnings:[...warnings]}
}
