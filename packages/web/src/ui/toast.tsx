import { useSyncExternalStore } from 'react'
import { X } from 'lucide-react'

interface Toast { id: number; text: string; kind: 'info' | 'error' | 'success'; action?: { label: string; run: () => void } }
let list: Toast[] = [], next = 1
const listeners = new Set<() => void>()
const emit = () => { for (const l of [...listeners]) l() }
const drop = (id: number) => { list = list.filter(t => t.id !== id); emit() }
export function toast(text: string, kind: Toast['kind'] = 'info', action?: Toast['action']): void {
  if (list.some(t => t.text === text && !t.action)) return
  const id = next++
  list = [...list.slice(-3), { id, text, kind, ...(action ? { action } : {}) }]; emit()
  setTimeout(() => drop(id), kind === 'error' || action ? 8000 : 4000)
}
export function Toasts() {
  const items = useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l) }, () => list)
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map(t => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span>{t.text}</span>
          {t.action && <button className="link" onClick={() => { t.action!.run(); drop(t.id) }}>{t.action.label}</button>}
          <button className="icon-btn" aria-label="Dismiss" onClick={() => drop(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  )
}
