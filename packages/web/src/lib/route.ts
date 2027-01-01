import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
const emit = () => { for (const l of [...listeners]) l() }
let canLeave: ((path: string) => boolean) | undefined
let previous = location.pathname + location.search
export function guardNavigation(check?: (path: string) => boolean) {
  canLeave = check
  previous = location.pathname + location.search
}
addEventListener('popstate', () => {
  const path = location.pathname + location.search
  if (canLeave && !canLeave(path)) { history.pushState(null, '', previous); return }
  previous = path
  emit()
})
export function go(path: string, replace = false): void {
  if (path === location.pathname + location.search || (canLeave && !canLeave(path))) return
  previous = path
  history[replace ? 'replaceState' : 'pushState'](null, '', path); emit()
}
export const usePath = (): string => useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l) }, () => location.pathname)

/** Lets links work as links (new tab, copy address) while staying in the app on a plain click. */
export const link = (path: string, then?: () => void) => ({
  href: path,
  onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(path); then?.() },
})
