import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Id, ModelEntity } from '@pd/core'
import { api } from './api.ts'
import type { Workspace } from './workspace.ts'

export const WorkspaceContext = createContext<Workspace | null>(null)
export const useWs = (): Workspace => { const w = useContext(WorkspaceContext); if (!w) throw new Error('No open database'); return w }

/** Changes whenever one of the topics does. */
export function useTopics(topics: readonly string[]): number {
  const ws = useWs(), key = topics.join('|')
  const subscribe = useCallback((l: () => void) => ws.on(key ? key.split('|') : [], l), [ws, key])
  return useSyncExternalStore(subscribe, () => ws.version(topics))
}
/** Value computed from the repository, recomputed when one of the topics or dependencies changes. */
export function useRepo<T>(topics: readonly string[], fn: () => T, deps: unknown[] = []): T {
  const v = useTopics(topics)
  return useMemo(fn, [v, ...deps])
}
export const useModel = (id: Id | undefined): ModelEntity | undefined => { const ws = useWs(); return useRepo([id ?? '~'], () => ws.repo.as('model', id), [id]) }

/** Loads from the server, again whenever one of the topics is announced. */
export function useServer<T>(path: string | undefined, topics: readonly string[] = []): { data: T | undefined; error: string | undefined; reload: () => void } {
  const v = useTopics(topics)
  const [n, setN] = useState(0)
  const [state, setState] = useState<{ path?: string; data?: T; error?: string }>({})
  useEffect(() => {
    if (!path) return
    let live = true
    api<T>('GET', path).then(data => { if (live) setState({ path, data }) }, (e: Error) => { if (live) setState({ path, error: e.message }) })
    return () => { live = false }
  }, [path, v, n])
  const fresh = state.path === path ? state : {}
  return { data: fresh.data, error: fresh.error, reload: () => setN(x => x + 1) }
}

/** Runs a long search in slices, so that the page keeps reacting. Undefined until the first result; `busy` while a new one is on its way. */
export function useSearch<T>(start: () => Generator<void, T>, deps: unknown[]): { data: T | undefined; busy: boolean } {
  const [state, setState] = useState<{ data: T | undefined; busy: boolean }>({ data: undefined, busy: true })
  useEffect(() => {
    const g = start(); let timer = 0
    const slice = (): void => {
      const end = performance.now() + 12
      do { const r = g.next(); if (r.done) { setState({ data: r.value, busy: false }); return } } while (performance.now() < end)
      timer = window.setTimeout(slice)
    }
    setState(s => (s.busy ? s : { ...s, busy: true })); slice()
    return () => clearTimeout(timer)
  }, deps)
  return state
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, set] = useState(value)
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
/** Always calls the latest version of a function, without changing identity. */
export function useLatest<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const ref = useRef(fn)
  useEffect(() => { ref.current = fn })
  return useCallback((...a: A) => ref.current(...a), [])
}
export function useSize(ref: React.RefObject<HTMLElement | null>): { w: number; h: number } {
  const [s, set] = useState({ w: 0, h: 0 })
  useEffect(() => { const el = ref.current; if (!el) return; const o = new ResizeObserver(() => set({ w: el.clientWidth, h: el.clientHeight })); o.observe(el); set({ w: el.clientWidth, h: el.clientHeight }); return () => o.disconnect() }, [ref])
  return s
}
const rel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export function ago(at: number, now = Date.now()): string {
  const s = Math.round((at - now) / 1000), a = Math.abs(s)
  if (a < 45) return 'just now'
  if (a < 3600) return rel.format(Math.round(s / 60), 'minute')
  if (a < 86400) return rel.format(Math.round(s / 3600), 'hour')
  if (a < 86400 * 14) return rel.format(Math.round(s / 86400), 'day')
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
export const dateTime = (at: number): string => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
export const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
export function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a')
  a.href = url; a.download = name.replace(/[\\/:*?"<>|\n]+/g, ' ').trim(); a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
