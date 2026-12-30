import { useEffect, useState } from 'react'
import { Copy, KeyRound, LogOut, Moon, Trash2, Users } from 'lucide-react'
import { api, type Me } from '../lib/api.ts'
import { ago } from '../lib/hooks.ts'
import { prefs, usePrefs } from '../lib/prefs.ts'
import { go } from '../lib/route.ts'
import { toast } from '../ui/toast.tsx'
import { Avatar, Button, Checkbox, Dialog, Field, IconButton, MenuButton } from '../ui/ui.tsx'

export function UserMenu({ me, signOut }: { me: Me; signOut: () => void }) {
  const { theme } = usePrefs()
  const [open, setOpen] = useState(false)
  return (
    <>
      <MenuButton label={me.name} align="end" className="avatar-btn" items={[
        { heading: `${me.name} · ${{ admin: 'Administrator', designer: 'Designer', viewer: 'Viewer' }[me.role]}` },
        { label: 'Password and access tokens…', icon: <KeyRound size={14} />, run: () => setOpen(true) },
        me.role === 'admin' && { label: 'Users and server…', icon: <Users size={14} />, run: () => go('/admin/users') },
        { label: 'Appearance', icon: <Moon size={14} />, items: (['system', 'light', 'dark'] as const).map(t => ({ label: { system: 'Same as device', light: 'Light', dark: 'Dark' }[t], checked: theme === t, run: () => prefs.set({ theme: t }) })) },
        'line', { label: 'Sign out', icon: <LogOut size={14} />, run: signOut },
      ]}><Avatar id={me.id} name={me.name} size={26} /></MenuButton>
      {open && <Account onClose={() => setOpen(false)} />}
    </>
  )
}

interface Token { id: string; name: string; readOnly: boolean; createdAt: number; lastUsed: number | null }
function Account({ onClose }: { onClose: () => void }) {
  const [p, setP] = useState({ current: '', password: '' }), [error, setError] = useState('')
  const [tokens, setTokens] = useState<Token[]>([]), [name, setName] = useState(''), [write, setWrite] = useState(false), [fresh, setFresh] = useState('')
  const load = () => { void api<Token[]>('GET', '/me/tokens').then(setTokens) }
  useEffect(load, [])
  const change = async (e: React.FormEvent) => { e.preventDefault(); try { await api('POST', '/me/password', p); setP({ current: '', password: '' }); setError(''); toast('Password changed. Other devices were signed out', 'success') } catch (x) { setError((x as Error).message) } }
  const create = async (e: React.FormEvent) => { e.preventDefault(); try { setFresh((await api<{ token: string }>('POST', '/me/tokens', { name, readOnly: !write })).token); setName(''); load() } catch (x) { toast((x as Error).message, 'error') } }
  return (
    <Dialog title="Your account" onClose={onClose} width={520}>
      <form onSubmit={change} className="stack">
        <h3>Password</h3>
        <div className="cols"><Field label="Current password"><input type="password" autoComplete="current-password" required value={p.current} onChange={e => setP({ ...p, current: e.target.value })} /></Field><Field label="New password" hint="At least 10 characters" error={error || undefined}><input type="password" autoComplete="new-password" minLength={10} required value={p.password} onChange={e => setP({ ...p, password: e.target.value })} /></Field></div>
        <div><Button type="submit">Change password</Button></div>
      </form>
      <hr />
      <form onSubmit={create} className="stack">
        <h3>Access tokens</h3>
        <p className="muted">Let scripts use this server with your rights. Send the token as <code>Authorization: Bearer …</code></p>
        {tokens.length > 0 && <table className="table"><tbody>{tokens.map(t => <tr key={t.id}><td>{t.name}</td><td>{t.readOnly ? 'Read only' : 'Read and write'}</td><td className="muted">{t.lastUsed ? `Used ${ago(t.lastUsed)}` : 'Not used yet'}</td><td className="end"><IconButton label={`Delete ${t.name}`} onClick={() => { void api('DELETE', `/me/tokens/${t.id}`).then(load) }}><Trash2 size={14} /></IconButton></td></tr>)}</tbody></table>}
        {fresh && <div className="notice"><p>Copy this token now. It is not shown again.</p><div className="row"><code className="grow selectable">{fresh}</code><IconButton label="Copy token" onClick={() => { void navigator.clipboard.writeText(fresh); toast('Token copied') }}><Copy size={14} /></IconButton></div></div>}
        <div className="row"><input aria-label="Token name" placeholder="What is it for?" required value={name} onChange={e => setName(e.target.value)} className="grow" /><Checkbox checked={write} onChange={setWrite}>May change data</Checkbox><Button type="submit">Create token</Button></div>
      </form>
    </Dialog>
  )
}
