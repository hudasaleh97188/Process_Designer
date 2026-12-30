import { useState } from 'react'
import { api } from '../lib/api.ts'
import { Button, Checkbox, Field } from '../ui/ui.tsx'
import { SymbolThumb } from '../canvas/Thumb.tsx'

export function SignIn({ setup, code, onDone }: { setup: boolean; code: boolean; onDone: () => void }) {
  const [f, set] = useState({ login: '', name: '', password: '', code: '', sample: true })
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await api('POST', setup ? '/setup' : '/login', f); onDone() } catch (x) { setError((x as Error).message); setBusy(false) }
  }
  const text = (k: 'login' | 'name' | 'password' | 'code') => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [k]: e.target.value }), required: true })
  return (
    <main className="signin">
      <section className="signin-art" aria-hidden="true">
        <div className="signin-flow">{(['event', 'function', 'ruleXor', 'event', 'function', 'application', 'role'] as const).map((s, i) => <div key={i} className={`f${i}`}><SymbolThumb symbol={s} w={i === 2 ? 34 : 128} h={i === 2 ? 34 : 54} stroke={1.4} /></div>)}</div>
      </section>
      <form onSubmit={submit}>
        <h1>Process Designer</h1>
        <p>{setup ? 'Create the first account. It can manage users and databases.' : 'Sign in to continue.'}</p>
        {setup && <Field label="Your name"><input {...text('name')} autoComplete="name" autoFocus /></Field>}
        <Field label="User name"><input {...text('login')} autoComplete="username" autoCapitalize="none" autoFocus={!setup} /></Field>
        <Field label="Password" hint={setup ? 'At least 10 characters' : undefined}><input {...text('password')} type="password" autoComplete={setup ? 'new-password' : 'current-password'} minLength={setup ? 10 : undefined} /></Field>
        {setup && code && <Field label="Setup code" hint="Shown in the server log"><input {...text('code')} inputMode="numeric" /></Field>}
        {setup && <Checkbox checked={f.sample} onChange={sample => set({ ...f, sample })}>Add an example database</Checkbox>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <Button type="submit" kind="primary" busy={busy}>{setup ? 'Create account' : 'Sign in'}</Button>
      </form>
    </main>
  )
}
