import {readWord,type ShapeMap} from '@pd/core/assistant/word'

// An approximate drawing of the extracted labels and explicit connectors, with no HTML or external resources.
function sketch(d:ShapeMap){
  if(!d.boxes.length || !d.boxes.every(b=>[b.x,b.y,b.w,b.h].every(Number.isFinite) && b.w>0 && b.h>0))return
  const x=Math.min(...d.boxes.map(b=>b.x)),y=Math.min(...d.boxes.map(b=>b.y))
  const scale=Math.min(1120/(Math.max(...d.boxes.map(b=>b.x+b.w))-x),760/(Math.max(...d.boxes.map(b=>b.y+b.h))-y))
  const canvas=new OffscreenCanvas(1160,800),c=canvas.getContext('2d')!
  c.fillStyle='#ffffff';c.fillRect(0,0,1160,800)
  c.strokeStyle='#255871';c.lineWidth=3
  const positions=d.boxes.map(b=>({...b,x:20+(b.x-x+b.w/2)*scale,y:20+(b.y-y+b.h/2)*scale,w:b.w*scale,h:b.h*scale}))
  for(const edge of d.links){
    const a=positions.find(b=>b.id===edge.start),b=positions.find(b=>b.id===edge.end)
    if(!a||!b)continue
    const angle=Math.atan2(b.y-a.y,b.x-a.x)
    const dx=(a.x+b.x)/2,dy=(a.y+b.y)/2
    c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y)
    for(const sign of [-1,1]){c.moveTo(dx,dy);c.lineTo(dx-16*Math.cos(angle+sign*.5),dy-16*Math.sin(angle+sign*.5))}
    c.stroke()
  }
  c.font='18px sans-serif';c.textAlign='center';c.textBaseline='middle'
  for(const b of positions){
    c.fillStyle='#e4f2ff';c.fillRect(b.x-b.w/2,b.y-b.h/2,b.w,b.h)
    c.strokeRect(b.x-b.w/2,b.y-b.h/2,b.w,b.h)
    c.fillStyle='#123652';c.fillText(b.label,b.x,b.y,b.w*.95)
  }
  return canvas.convertToBlob()
}
self.onmessage=async({data}:{data:ArrayBuffer})=>{
  try {
    const result=readWord(new Uint8Array(data))
    for(const block of result.blocks){
      if(!block.drawing)continue
      const blob=await sketch(block.drawing)
      if(blob)block.image=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(String(reader.result))
        reader.onerror=()=>reject(Error('Cannot render drawing'))
        reader.readAsDataURL(blob)
      })
    }
    self.postMessage(result)
  }catch(e){self.postMessage({error:(e as Error).message})}
}
