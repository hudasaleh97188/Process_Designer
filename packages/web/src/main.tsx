import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-sans-arabic/400.css'
import '@fontsource/ibm-plex-sans-arabic/600.css'
import './styles/base.css'
import './styles/shell.css'
import './styles/editor.css'
import './styles/pages.css'
import { createRoot } from 'react-dom/client'
import { setTextMeasure } from '@pd/core'
import { App } from './app.tsx'
import { applyTheme } from './lib/prefs.ts'

applyTheme()
const pen = document.createElement('canvas').getContext('2d')!
const FONT = "'IBM Plex Sans', 'IBM Plex Sans Arabic', 'Segoe UI', Arial, sans-serif"
const widths = new Map<string, number>()
const install = () => { widths.clear(); setTextMeasure((text, size, bold) => { const key = `${size}|${bold ? 1 : 0}|${text}`; let w = widths.get(key); if (w === undefined) { pen.font = `${bold ? 600 : 400} ${size}px ${FONT}`; w = pen.measureText(text).width; if (widths.size > 20000) widths.clear(); widths.set(key, w) } return w }) }
install()
// Diagrams are measured with the real fonts, so wait for them, but not forever.
const fonts = Promise.all([400, 600].flatMap(w => [document.fonts.load(`${w} 12px 'IBM Plex Sans'`), document.fonts.load(`${w} 12px 'IBM Plex Sans Arabic'`, 'عربي')]))
void Promise.race([fonts, new Promise(r => setTimeout(r, 2500))]).finally(() => { install(); createRoot(document.getElementById('root')!).render(<App />) })
