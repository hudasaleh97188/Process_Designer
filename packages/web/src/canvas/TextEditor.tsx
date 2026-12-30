import { useState } from 'react'
import type { ShapeEntity } from '@pd/core'
import { useWs } from '../lib/hooks.ts'
import { ui } from '../lib/ui.ts'

export function TextEditor({ shape, box, scale, onDone }: { shape: ShapeEntity; box: { x: number; y: number; w: number; h: number }; scale: number; onDone: () => void }) {
  const ws = useWs(), [text, setText] = useState(shape.text ?? '')
  const save = () => {
    if (!text.trim() && shape.shape === 'text') { ws.run('Removed text', d => { d.del(shape.id); return true }); ui.select([]) } else if (text !== (shape.text ?? '')) ws.run('Changed text', d => { d.set(shape.id, 'text', text); return true })
    onDone()
  }
  return <div className="name-editor" style={{ left: box.x, top: box.y, width: Math.max(140, box.w) }} onPointerDown={e => e.stopPropagation()}><textarea autoFocus dir="auto" aria-label="Text" value={text} style={{ minHeight: Math.max(40, box.h), textAlign: shape.style?.align ?? 'left', fontSize: Math.max(11, (shape.style?.fontSize ?? 13) * scale) }} onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); save() } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save() }} /></div>
}
