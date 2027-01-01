export class ApiError extends Error { readonly status: number; constructor(status: number, message: string) { super(message); this.status = status } }

let allowWorkflow = () => true
export const workflowGuard = (check:()=>boolean) => { allowWorkflow=check }
let onSignedOut = () => {}
export const whenSignedOut = (f: () => void) => { onSignedOut = f }

export async function api<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  if (window.desktop) {
    if (path.includes('/local-') || (method!=='GET' && !path.endsWith('/sync') && !allowWorkflow()))
      throw new ApiError(409,'Connect and synchronize all changes before using this action.')
    let result
    try { result=await window.desktop.request(method,path,body) }
    catch { throw new ApiError(0,'The server cannot be reached. Check your connection.') }
    if (result.status===401) onSignedOut()
    if (result.status!==200) throw new ApiError(result.status,result.data?.error ?? 'Request failed')
    return result.data as T
  }
  let r: Response
  try { r = await fetch(`/api${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }) }
  catch { throw new ApiError(0, 'The server cannot be reached. Check your connection and try again') }
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() as { error?: string } : undefined
  if (!r.ok) { if (r.status === 401 && path !== '/login') onSignedOut(); throw new ApiError(r.status, data?.error ?? `The server answered with an error (${r.status})`) }
  return data as T
}

export interface Me { id: string; login: string; name: string; role: 'admin' | 'designer' | 'viewer'; teams: string[] }
export interface DbInfo { offline?:boolean; id: string; name: string; description: string; updatedAt: number; createdAt: number; level: 'none' | 'read' | 'comment' | 'write' | 'manage'; models: number; objects: number; online: number }
export interface People { users: { id: string; name: string; role: string }[]; teams: { id: string; name: string; size: number }[] }
export interface VersionInfo { id: string; number: number; modelId: string | null; name: string; note: string; seq: number; at: number; user: string }
export interface Review { id: string; modelId: string; versionId: string | null; requestedBy: string; requestedName: string; requestedAt: number; note: string; reviewerId: string | null; state: 'open' | 'approved' | 'rejected'; decidedName: string | null; decidedAt: number | null; answer: string | null }
export interface HistoryEntry { seq: number; at: number; user: string; label: string; changes: { attr: string; label: string; before: string; after: string }[]; counts: { added: number; removed: number; changed: number } }
