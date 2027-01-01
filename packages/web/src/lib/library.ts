import type { Workspace } from './workspace.ts'
type List = 'favorites'|'recent'
function key(ws: Workspace, list: List) { return ['pd',ws.me.id,ws.id,list].join('.') }
export function savedIds(ws: Workspace, list: List): string[] {
  try {
    const ids: string[] = JSON.parse(localStorage.getItem(key(ws,list)) ?? '[]')
    return ids.filter(id=>ws.repo.as('model',id))
  } catch { return [] }
}
export function remember(ws: Workspace, id: string, list: List) {
  const ids = savedIds(ws,list), next = ids.filter(i=>i!==id)
  if (list==='recent' || !ids.includes(id)) next.unshift(id)
  try { localStorage.setItem(key(ws,list),JSON.stringify(list==='recent'?next.slice(0,6):next)) } catch { return }
  ws.touch('~library')
}
