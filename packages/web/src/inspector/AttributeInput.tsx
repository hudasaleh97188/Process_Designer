import { lower } from '../lib/text.ts'
import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { attributeTypes, displayValue, isLocalized, parseDuration, setAttribute, type AttrValue, type Id } from '@pd/core'
import { useRepo, useWs } from '../lib/hooks.ts'
import { LOCALES, usePrefs } from '../lib/prefs.ts'
import { IconButton } from '../ui/ui.tsx'

const own = (v: AttrValue | undefined, attr: string, locale: string): string => {
  if (v === undefined) return ''
  if (isLocalized(v)) return v[locale] ?? ''
  return attributeTypes.get(attr)?.type === 'duration' ? displayValue(attr, v) : String(v)
}

/** Edits one attribute of one or several items. Text is saved when the field is left or Enter is pressed. */
export function AttributeInput({ id, attr, autoFocus, onDone, disabled, labelledBy }: { id: Id | Id[]; attr: string; autoFocus?: boolean; onDone?: () => void; disabled?: boolean; labelledBy?: string }) {
  const ws = useWs(), { locale } = usePrefs(), ids = Array.isArray(id) ? id : [id], t = attributeTypes.get(attr)!
  const values = useRepo(ids, () => ids.map(i => { const e = ws.repo.get(i); return e && 'attrs' in e ? e.attrs[attr] : undefined }), [ids.join(), attr])
  const stored = own(values[0], attr, locale), mixed = values.some(v => JSON.stringify(v) !== JSON.stringify(values[0]))
  const [text, setText] = useState(mixed ? '' : stored), [bad, setBad] = useState(''), cancelled = useRef(false)
  useEffect(() => { setText(mixed ? '' : stored); setBad('') }, [stored, mixed, ids.join(), locale])
  const other = isLocalized(values[0]) && !stored ? Object.entries(values[0]).find(([, v]) => v) : undefined
  const save = (raw: string) => {
    if (cancelled.current) { cancelled.current = false; return }
    if (raw === (mixed ? '' : stored)) { onDone?.(); return }
    let value: AttrValue | null = raw
    if (!raw.trim()) value = null
    else if (t.type === 'duration') { const m = parseDuration(raw); if (m === undefined) { setBad('Write a time such as 30 min, 1 h 15 min or 2 d'); return } value = m }
    else if (t.type === 'number' || t.type === 'percent' || t.type === 'money') { const n = Number(raw.replace(/[\s,]/g, '')); if (!Number.isFinite(n)) { setBad('Write a number'); return } value = n }
    else if (t.type === 'bool') value = raw === 'true'
    setBad('')
    ws.run(`Changed ${lower(t.name)}`, d => { for (const i of ids) setAttribute(d, { id: i, attr, value }, ws.ctx()); return true })
    onDone?.()
  }
  const dir = LOCALES.find(l => l.id === locale)?.dir
  const common = { disabled, autoFocus, 'aria-labelledby': labelledBy, ...(labelledBy ? {} : { 'aria-label': t.name }), 'aria-invalid': !!bad, placeholder: mixed ? 'Different values' : other ? `${other[0]}: ${other[1]}` : '' }
  const keys = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => { e.stopPropagation(); if (e.key === 'Enter' && (t.type !== 'longtext' || e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.blur() } if (e.key === 'Escape') { cancelled.current = true; setText(mixed ? '' : stored); setBad(''); e.currentTarget.blur(); onDone?.() } }
  if (t.type === 'enum' || t.type === 'bool') {
    const options = t.type === 'bool' ? [{ id: 'true', name: 'Yes' }, { id: 'false', name: 'No' }] : t.values!
    return <select {...common} value={mixed ? '~' : stored} onChange={e => save(e.target.value)}>{mixed && <option value="~">Different values</option>}<option value="">–</option>{options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
  }
  if (t.type === 'date') return <input {...common} type="date" value={text} onChange={e => setText(e.target.value)} onBlur={e => save(e.target.value)} onKeyDown={keys} />
  if (t.type === 'longtext') return <Grow {...common} dir={dir ?? 'auto'} value={text} onChange={e => setText(e.target.value)} onBlur={e => save(e.target.value)} onKeyDown={keys} />
  return (
    <>
      <span className="with-end"><input {...common} dir={t.localized ? dir ?? 'auto' : undefined} inputMode={t.type === 'number' || t.type === 'percent' || t.type === 'money' ? 'decimal' : undefined} value={text} onChange={e => setText(e.target.value)} onBlur={e => save(e.target.value)} onKeyDown={keys} />
        {t.type === 'percent' && <em>%</em>}
        {t.type === 'link' && /^https?:\/\//i.test(stored) && <IconButton label="Open link" onClick={() => window.open(stored, '_blank', 'noopener,noreferrer')}><ExternalLink size={14} /></IconButton>}</span>
      {bad && <span className="field-error" role="alert">{bad}</span>}
    </>
  )
}
function Grow(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const el = ref.current!; el.style.height = 'auto'; el.style.height = `${Math.min(320, el.scrollHeight + 2)}px` }, [p.value])
  return <textarea ref={ref} rows={1} {...p} />
}
