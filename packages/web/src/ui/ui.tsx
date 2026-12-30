import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronRight, X } from 'lucide-react'

export function Button({ kind = 'plain', small, busy, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'plain' | 'primary' | 'danger' | 'ghost'; small?: boolean; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={`btn ${kind} ${small ? 'small' : ''} ${className}`} />
}
export function IconButton({ label, active, tip = true, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean | undefined; tip?: boolean }) {
  return <button type="button" aria-label={label} {...(tip ? { 'data-tip': label } : {})} {...(active !== undefined ? { 'aria-pressed': active } : {})} {...p} className={`icon-btn ${active ? 'on' : ''} ${className}`} />
}

/** One tooltip for the whole page; any element with `data-tip` gets it. */
export function Tooltips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; up: boolean } | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, current: Element | null = null
    const over = (e: Event) => {
      const el = (e.target as Element).closest?.('[data-tip]') ?? null
      if (el === current) return
      clearTimeout(timer); setTip(null); current = el
      if (!el) return
      timer = setTimeout(() => { const text = el.getAttribute('data-tip'); if (!text || !el.isConnected) return; const r = el.getBoundingClientRect(), up = r.bottom > innerHeight - 60; setTip({ text, x: r.left + r.width / 2, y: up ? r.top - 6 : r.bottom + 6, up }) }, e.type === 'focusin' ? 600 : 400)
    }
    const hide = () => { clearTimeout(timer); current = null; setTip(null) }
    document.addEventListener('pointerover', over); document.addEventListener('focusin', over); document.addEventListener('pointerdown', hide, true); document.addEventListener('keydown', hide, true)
    return () => { document.removeEventListener('pointerover', over); document.removeEventListener('focusin', over); document.removeEventListener('pointerdown', hide, true); document.removeEventListener('keydown', hide, true) }
  }, [])
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { const el = ref.current; if (!el) return; const w = el.offsetWidth; el.style.left = `${Math.min(innerWidth - w - 6, Math.max(6, tip!.x - w / 2))}px` })
  return tip && <div ref={ref} className="tooltip" role="tooltip" style={tip.up ? { bottom: innerHeight - tip.y } : { top: tip.y }}>{tip.text}</div>
}

export function Dialog({ title, children, footer, width = 480, onClose, tall }: { title: string; children: ReactNode; footer?: ReactNode; width?: number; onClose: () => void; tall?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current!, before = document.activeElement as HTMLElement | null
    d.showModal()
    const f = d.querySelector<HTMLElement>('[autofocus],[data-autofocus]') ?? d.querySelector<HTMLElement>('.dialog-body input,.dialog-body textarea,.dialog-body select,.dialog-body button')
    f?.focus(); if (f instanceof HTMLInputElement && f.type === 'text') f.select()
    return () => { d.close(); before?.focus?.() }
  }, [])
  return createPortal(
    <dialog ref={ref} className={`dialog ${tall ? 'tall' : ''}`} style={{ width }} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose() }} onKeyDown={e => e.stopPropagation()} onPointerDown={e => { if (e.target === ref.current) onClose() }}>
      <div className="dialog-box">
        <header><h2 id={id}>{title}</h2><IconButton label="Close" onClick={onClose}><X size={16} /></IconButton></header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>, document.body)
}

export interface MenuItem { label: string; run?: () => void; icon?: ReactNode; keys?: string; disabled?: boolean | string; danger?: boolean; checked?: boolean; items?: MenuEntry[] }
export type MenuEntry = MenuItem | 'line' | { heading: string } | false | undefined
const isItem = (e: MenuEntry): e is MenuItem => typeof e === 'object' && 'label' in e

export function MenuList({ items, onClose, autoFocus = true }: { items: MenuEntry[]; onClose: () => void; autoFocus?: boolean }) {
  const [at, setAt] = useState(-1)
  const [open, setOpen] = useState(-1)
  const ref = useRef<HTMLDivElement>(null)
  const list = items.filter(i => i !== false && i !== undefined)
  useEffect(() => { if (autoFocus) ref.current?.focus({ preventScroll: true }) }, [autoFocus])
  const step = (d: number) => { for (let i = 1; i <= list.length; i++) { const n = (at + d * i + list.length * 2) % list.length; if (isItem(list[n])) { setAt(n); return } } }
  const pick = (i: MenuItem, n: number) => { if (i.disabled) return; if (i.items) { setOpen(n); return } onClose(); i.run?.() }
  return (
    <div ref={ref} role="menu" tabIndex={-1} className="menu" onKeyDown={e => {
      if (e.key === 'ArrowDown') step(1); else if (e.key === 'ArrowUp') step(at < 0 ? 0 : -1)
      else if (e.key === 'Enter' || e.key === ' ') { const i = list[at]; if (isItem(i)) pick(i, at) }
      else if (e.key === 'ArrowRight') { const i = list[at]; if (isItem(i) && i.items) setOpen(at) } else if (e.key === 'ArrowLeft') { if (open >= 0) setOpen(-1); else return }
      else if (e.key === 'Escape') onClose(); else return
      e.preventDefault(); e.stopPropagation()
    }}>
      {list.map((i, n) => i === 'line' ? <div key={n} className="menu-line" role="separator" /> : !isItem(i) ? <div key={n} className="menu-heading">{i.heading}</div> : (
        <div key={n} role="menuitem" aria-disabled={!!i.disabled} aria-haspopup={i.items ? 'menu' : undefined} data-active={at === n || open === n} className={`menu-item ${i.danger ? 'danger' : ''}`} onPointerEnter={() => { setAt(n); setOpen(i.items ? n : -1) }} onClick={e => { e.stopPropagation(); pick(i, n) }} title={typeof i.disabled === 'string' ? i.disabled : undefined}>
          <span className="menu-icon">{i.checked ? <Check size={14} /> : i.icon}</span><span className="menu-label">{i.label}</span>{i.keys && <kbd>{i.keys}</kbd>}{i.items && <ChevronRight size={14} />}
          {open === n && i.items && <div className="submenu"><MenuList items={i.items} onClose={onClose} autoFocus={false} /></div>}
        </div>
      ))}
    </div>
  )
}

/** React passes events on to the component that opened a layer. The canvas, for one, must not take a click on its menu as its own. */
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
const own = { onPointerDown: stop, onPointerMove: stop, onPointerUp: stop, onClick: stop, onDoubleClick: stop, onWheel: stop }

/** Floating layer next to an anchor or a point; stays on screen and closes on a click elsewhere. */
export function Floating({ at, anchor, children, onClose, align = 'start', className = '' }: { at?: { x: number; y: number }; anchor?: HTMLElement | null; children: ReactNode; onClose: () => void; align?: 'start' | 'end'; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!, w = el.offsetWidth, h = el.offsetHeight
    let x: number, y: number
    if (anchor) { const r = anchor.getBoundingClientRect(); x = align === 'end' ? r.right - w : r.left; y = r.bottom + 4; if (y + h > innerHeight - 6 && r.top - h - 4 > 6) y = r.top - h - 4 } else { x = at!.x; y = at!.y; if (y + h > innerHeight - 6) y = Math.max(6, innerHeight - h - 6) }
    el.style.left = `${Math.max(6, Math.min(x, innerWidth - w - 6))}px`; el.style.top = `${Math.max(6, y)}px`; el.style.visibility = 'visible'
  })
  useEffect(() => {
    const down = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !anchor?.contains(t)) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true) }
  })
  const host = anchor?.closest('dialog') ?? document.body
  return createPortal(<div ref={ref} className={`floating ${className}`} style={{ visibility: 'hidden' }} onContextMenu={e => { e.preventDefault(); e.stopPropagation() }} {...own}>{children}</div>, host)
}

export function MenuButton({ items, children, label, align = 'start', className = 'btn ghost', disabled }: { items: MenuEntry[] | (() => MenuEntry[]); children: ReactNode; label?: string; align?: 'start' | 'end'; className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={ref} type="button" disabled={disabled} className={`${className} ${open ? 'on' : ''}`} aria-haspopup="menu" aria-expanded={open} {...(label ? { 'aria-label': label, 'data-tip': label } : {})} onClick={() => setOpen(!open)}>{children}</button>
      {open && <Floating anchor={ref.current} align={align} onClose={() => setOpen(false)}><MenuList items={typeof items === 'function' ? items() : items} onClose={() => { setOpen(false); ref.current?.focus() }} /></Floating>}
    </>
  )
}

export function Field({ label, hint, children, error }: { label: string; hint?: ReactNode; children: ReactNode; error?: string | undefined }) {
  return <label className="field"><span className="field-label">{label}</span>{children}{error ? <span className="field-error" role="alert">{error}</span> : hint && <span className="field-hint">{hint}</span>}</label>
}
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode; tip?: string }[]; onChange: (v: T) => void; label: string }) {
  return <div className="segmented" role="radiogroup" aria-label={label}>{options.map(o => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} {...(o.tip ? { 'data-tip': o.tip, 'aria-label': o.tip } : {})} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>
}
export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { id: T; label: ReactNode; count?: number }[]; onChange: (v: T) => void }) {
  return <div className="tabs" role="tablist">{tabs.map(t => <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>{t.label}{t.count ? <span className="count">{t.count}</span> : null}</button>)}</div>
}
export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) { return <div className="empty">{icon}<strong>{title}</strong>{children && <div>{children}</div>}</div> }
export function Checkbox({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) { return <label className="check"><input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} /><span>{children}</span></label> }

const TONES = ['#2f6f8f', '#8a4b9c', '#a8571b', '#3b7a4b', '#b03a5b', '#4a5fae', '#7a6a14', '#1c7c78']
export const toneOf = (id: string): string => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TONES[h % TONES.length]! }
export function Avatar({ id, name, size = 24 }: { id: string; name: string; size?: number }) {
  const parts = name.trim().split(/\s+/), text = (parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts.at(-1)![0] : '')
  return <span className="avatar" style={{ width: size, height: size, background: toneOf(id), fontSize: size * 0.42 }} data-tip={name} aria-label={name}>{text.toUpperCase()}</span>
}

/** Drag handle that resizes a neighbouring panel. */
export function Splitter({ onResize, value, vertical, invert }: { onResize: (v: number) => void; value: number; vertical?: boolean; invert?: boolean }) {
  return <div className={`splitter ${vertical ? 'v' : 'h'}`} role="separator" aria-orientation={vertical ? 'horizontal' : 'vertical'} tabIndex={-1} onPointerDown={e => {
    e.preventDefault(); const el = e.currentTarget, start = vertical ? e.clientY : e.clientX
    el.setPointerCapture(e.pointerId); el.classList.add('on')
    const move = (m: PointerEvent) => onResize(value + ((vertical ? m.clientY : m.clientX) - start) * (invert ? -1 : 1))
    const up = () => { el.classList.remove('on'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }} />
}
