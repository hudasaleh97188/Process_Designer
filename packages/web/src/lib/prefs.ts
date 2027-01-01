import { useSyncExternalStore } from 'react'

export interface Prefs {
  theme: 'system' | 'light' | 'dark'
  /** Language of the content being edited and shown. */
  locale: string
  explorer: number; inspector: number; panel: number
  showExplorer: boolean; showInspector: boolean; showPalette: boolean; showMinimap: boolean; showGrid: boolean
  paletteNames: boolean; simple?: boolean
}
const KEY = 'pd.prefs'
const defaults: Prefs = { theme: 'system', locale: 'en', explorer: 264, inspector: 328, panel: 240, showExplorer: true, showInspector: true, showPalette: true, showMinimap: true, showGrid: true, paletteNames: true }
const read = (): Prefs => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs> } } catch { return defaults } }
let value = read()
const listeners = new Set<() => void>()
export const prefs = {
  get: () => value,
  set(p: Partial<Prefs>) { value = { ...value, ...p }; try { localStorage.setItem(KEY, JSON.stringify(value)) } catch { /* Private windows may refuse. */ } applyTheme(); for (const l of [...listeners]) l() },
}
export const usePrefs = (): Prefs => useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l) }, prefs.get)

const dark = matchMedia('(prefers-color-scheme: dark)')
export function applyTheme(): void { document.documentElement.dataset.theme = value.theme === 'system' ? (dark.matches ? 'dark' : 'light') : value.theme }
dark.addEventListener('change', applyTheme)

export const LOCALES: { id: string; name: string; dir?: 'rtl' }[] = [
  { id: 'en', name: 'English' }, { id: 'ar', name: 'العربية', dir: 'rtl' }, { id: 'de', name: 'Deutsch' }, { id: 'fr', name: 'Français' }, { id: 'es', name: 'Español' }, { id: 'it', name: 'Italiano' }, { id: 'pt', name: 'Português' }, { id: 'nl', name: 'Nederlands' }, { id: 'pl', name: 'Polski' }, { id: 'tr', name: 'Türkçe' }, { id: 'ja', name: '日本語' }, { id: 'zh', name: '中文' },
]
