/** Average advance width per character, used when no real text measurement is available (server, tests). */
const estimate = (text: string, size: number, bold = false): number => {
  let w = 0
  for (const ch of text) w += /[ilj.,:;|!'’()[\]]/.test(ch) ? 0.29 : /[mwMW@%]/.test(ch) ? 0.88 : /[A-Z0-9]/.test(ch) ? 0.62 : /\s/.test(ch) ? 0.27 : /[\u3000-\u9fff]/.test(ch) ? 1 : 0.53
  return w * size * (bold ? 1.06 : 1)
}
export type Measure = (text: string, size: number, bold?: boolean) => number
let measure: Measure = estimate
/** The browser installs a canvas-based measurement here. */
export const setTextMeasure = (m: Measure): void => { measure = m; cache.clear() }
export const textWidth: Measure = (t, s, b) => measure(t, s, b)

const cache = new Map<string, string[]>()

/** Wraps at spaces, splits words that do not fit, honours line breaks, and ends with an ellipsis when `maxLines` is exceeded. */
export function wrapText(text: string, width: number, size: number, maxLines = 99, bold = false): string[] {
  if (!text) return []
  const key = `${Math.round(width)}|${size}|${maxLines}|${bold ? 1 : 0}|${text}`
  const hit = cache.get(key)
  if (hit) return hit
  const lines: string[] = []
  for (const para of text.split(/\r?\n/)) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (measure(next, size, bold) <= width) { line = next; continue }
      if (line) lines.push(line)
      line = word
      while (measure(line, size, bold) > width && line.length > 1) {
        let n = line.length - 1
        while (n > 1 && measure(line.slice(0, n) + '-', size, bold) > width) n--
        lines.push(line.slice(0, n) + (/[\u0590-\u08ff]/.test(line) ? '' : '-'))
        line = line.slice(n)
      }
    }
    lines.push(line)
  }
  let out = lines
  if (lines.length > maxLines) {
    out = lines.slice(0, maxLines)
    let last = out[maxLines - 1]!
    while (last.length > 1 && measure(last + '…', size, bold) > width) last = last.slice(0, -1)
    out[maxLines - 1] = last.trimEnd() + '…'
  }
  if (cache.size > 20000) cache.clear()
  cache.set(key, out)
  return out
}
