import { useCallback, useEffect, useState } from 'react'
import { Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { api, type Me } from '../lib/api.ts'
import { plural } from '../lib/hooks.ts'
import { go, link } from '../lib/route.ts'
import { UserMenu } from '../shell/UserMenu.tsx'
import { toast } from '../ui/toast.tsx'
import { Avatar, Button, Checkbox, Dialog, Empty, Field, IconButton, Tabs } from '../ui/ui.tsx'

interface User { id: string; login: string; name: string; role: Me['role']; active: boolean }
interface Team { id: string; name: string; members: string[] }
const ROLE = { admin: 'Administrator', designer: 'Designer', viewer: 'Viewer' }
export default function Admin({ tab, me, signOut }: { tab: string | undefined; me: Me; signOut: () => void }) {
  const at = tab === 'teams' || tab === 'server' ? tab : 'users', [users, setUsers] = useState<User[]>([]), [teams, setTeams] = useState<Team[]>([]), [edit, setEdit] = useState<{ user?: User; team?: Team; kind: 'user' | 'team' } | undefined>()
  const load = useCallback(() => { void Promise.all([api<User[]>('GET', '/users').then(setUsers), api<Team[]>('GET', '/teams').then(setTeams)]).catch((e: Error) => toast(e.message, 'error')) }, [])
  useEffect(() => { document.title = 'Users and server – Process Designer'; if (me.role === 'admin') load() }, [load])
  const act = (p: Promise<unknown>, done: string) => { p.then(() => { toast(done, 'success'); load() }, (e: Error) => toast(e.message, 'error')) }
  return (
    <div className="page-shell">
      <header className="topbar"><a className="brand" {...link('/')}><img src="/icon.svg" alt="" width={22} height={22} />Process Designer</a><span className="grow" /><UserMenu me={me} signOut={signOut} /></header>
      {me.role !== 'admin' ? <Empty title="Only administrators can open this page" /> : <main className="home">
        <div className="home-head"><h1>Users and server</h1></div>
        <Tabs value={at} onChange={t => go(`/admin/${t}`)} tabs={[{ id: 'users', label: 'Users' }, { id: 'teams', label: 'Teams' }, { id: 'server', label: 'Backup' }]} />
        {at === 'users' && <><div className="row pad-y"><span className="muted">{plural(users.length, 'user')}</span><span className="grow" /><Button kind="primary" onClick={() => setEdit({ kind: 'user' })}><Plus size={14} />New user</Button></div>
          <table className="table"><thead><tr><th>Name</th><th>User name</th><th>Role</th><th>Teams</th><th></th></tr></thead><tbody>{users.map(u => <tr key={u.id} className={u.active ? '' : 'faint'}><td><span className="with-icon"><Avatar id={u.id} name={u.name} size={22} />{u.name}{!u.active && <small>closed</small>}</span></td><td>{u.login}</td><td>{ROLE[u.role]}</td><td>{teams.filter(t => t.members.includes(u.id)).map(t => t.name).join(', ')}</td><td className="end"><IconButton label={`Change ${u.name}`} onClick={() => setEdit({ kind: 'user', user: u })}><Pencil size={14} /></IconButton></td></tr>)}</tbody></table></>}
        {at === 'teams' && <><div className="row pad-y"><span className="muted">Give access rights to teams instead of single people.</span><span className="grow" /><Button kind="primary" onClick={() => setEdit({ kind: 'team' })}><Plus size={14} />New team</Button></div>
          <table className="table"><tbody>{teams.map(t => <tr key={t.id}><td><strong>{t.name}</strong></td><td>{t.members.map(m => users.find(u => u.id === m)?.name).filter(Boolean).join(', ') || <span className="muted">Nobody yet</span>}</td><td className="end"><IconButton label={`Change ${t.name}`} onClick={() => setEdit({ kind: 'team', team: t })}><Pencil size={14} /></IconButton><IconButton label={`Delete ${t.name}`} onClick={() => { if (confirm(`Delete the team “${t.name}”? Its access rights are removed too.`)) act(api('DELETE', `/teams/${t.id}`), 'Team deleted') }}><Trash2 size={14} /></IconButton></td></tr>)}</tbody></table></>}
        {at === 'server' && <div className="stack pad-y"><p>The backup holds all databases, versions, users and settings in one file. To restore it, stop the server and put the file in place of <code>process-designer.db</code> in the data folder.</p><div><a className="btn primary" href="/api/backup"><Download size={14} />Download backup</a></div></div>}
      </main>}
      {edit?.kind === 'user' && <UserDialog me={me} user={edit.user} onClose={() => { setEdit(undefined); load() }} />}
      {edit?.kind === 'team' && <TeamDialog team={edit.team} users={users} onClose={() => { setEdit(undefined); load() }} />}
    </div>
  )
}
function UserDialog({ user, me, onClose }: { user: User | undefined; me: Me; onClose: () => void }) {
  const [f, setF] = useState({ login: user?.login ?? '', name: user?.name ?? '', role: user?.role ?? 'designer', password: '', active: user?.active ?? true }), [error, setError] = useState('')
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { if (user) await api('PATCH', `/users/${user.id}`, { name: f.name, role: f.role, active: f.active, ...(f.password ? { password: f.password } : {}) }); else await api('POST', '/users', f); toast(user ? 'User saved' : 'User created', 'success'); onClose() } catch (x) { setError((x as Error).message) } }
  return <Dialog title={user ? `Change ${user.name}` : 'New user'} onClose={onClose} footer={<>{user && user.id !== me.id && <Button kind="ghost" onClick={() => { if (confirm(`Delete ${user.name}? Their changes and comments stay. To only stop them from signing in, close the account instead.`)) void api('DELETE', `/users/${user.id}`).then(onClose, (x: Error) => setError(x.message)) }}>Delete</Button>}<span className="grow" /><Button onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" form="user">{user ? 'Save' : 'Create user'}</Button></>}><form id="user" className="stack" onSubmit={e => { void save(e) }}>
    <Field label="Name"><input data-autofocus required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
    {!user && <Field label="User name" hint="Used to sign in"><input required autoCapitalize="none" autoComplete="off" value={f.login} onChange={e => setF({ ...f, login: e.target.value })} /></Field>}
    <Field label="Role" hint={{ admin: 'Everything, including users and all databases', designer: 'What the access rights of each folder allow', viewer: 'Reading and commenting at most' }[f.role]}><select value={f.role} onChange={e => setF({ ...f, role: e.target.value as Me['role'] })}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
    <Field label={user ? 'New password' : 'Password'} hint={user ? 'Leave empty to keep it' : 'At least 10 characters. They can change it later'}><input type="password" autoComplete="new-password" required={!user} minLength={10} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
    {user && user.id !== me.id && <Checkbox checked={f.active} onChange={active => setF({ ...f, active })}>May sign in</Checkbox>}
    {error && <p className="field-error" role="alert">{error}</p>}</form></Dialog>
}
function TeamDialog({ team, users, onClose }: { team: Team | undefined; users: User[]; onClose: () => void }) {
  const [name, setName] = useState(team?.name ?? ''), [members, setMembers] = useState(team?.members ?? []), [error, setError] = useState('')
  const save = async (e: React.FormEvent) => { e.preventDefault(); try { await api(team ? 'PUT' : 'POST', team ? `/teams/${team.id}` : '/teams', { name, members }); toast('Team saved', 'success'); onClose() } catch (x) { setError((x as Error).message) } }
  return <Dialog title={team ? `Change ${team.name}` : 'New team'} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" type="submit" form="team">Save team</Button></>}><form id="team" className="stack" onSubmit={e => { void save(e) }}><Field label="Name"><input data-autofocus required value={name} onChange={e => setName(e.target.value)} /></Field><fieldset className="member-list"><legend>Members</legend>{users.map(u => <Checkbox key={u.id} checked={members.includes(u.id)} onChange={v => setMembers(v ? [...members, u.id] : members.filter(x => x !== u.id))}>{u.name}</Checkbox>)}</fieldset>{error && <p className="field-error" role="alert">{error}</p>}</form></Dialog>
}
