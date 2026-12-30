import { escapeXml } from '../render/svg.ts'

export interface XmlNode { name: string; /** Name without namespace prefix. */ local: string; attrs: Record<string, string>; children: XmlNode[]; text: string }
export class XmlError extends Error {}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }
const decode = (s: string, custom: Map<string, string>): string =>
  s.includes('&') ? s.replace(/&(#x[0-9a-f]+|#\d+|[\w.:-]+);/gi, (m, e: string) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '' }
    return ENTITIES[e] ?? custom.get(e) ?? m
  }) : s

/**
 * Small XML reader. External entities are never loaded. Internal ones are only honoured as short literal text
 * (AML files use them for locale ids) and are not expanded recursively, so they cannot blow up.
 */
export function parseXml(src: string, limits = { nodes: 3_000_000, depth: 500 }): XmlNode {
  const root: XmlNode = { name: '', local: '', attrs: {}, children: [], text: '' }
  const stack: XmlNode[] = [root]
  const custom = new Map<string, string>()
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0, count = 0
  const fail = (what: string): never => { throw new XmlError(`${what} (line ${src.slice(0, i).split('\n').length})`) }
  while (i < src.length) {
    const lt = src.indexOf('<', i)
    const top = stack[stack.length - 1]!
    if (lt !== i) { const t = src.slice(i, lt < 0 ? src.length : lt); if (stack.length > 1) top.text += decode(t, custom); else if (t.trim()) fail('Text outside the document element') }
    if (lt < 0) break
    i = lt
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i + 4); if (e < 0) fail('Unfinished comment'); i = e + 3 }
    else if (src.startsWith('<![CDATA[', i)) { const e = src.indexOf(']]>', i + 9); if (e < 0) fail('Unfinished CDATA section'); top.text += src.slice(i + 9, e); i = e + 3 }
    else if (src.startsWith('<?', i)) { const e = src.indexOf('?>', i + 2); if (e < 0) fail('Unfinished processing instruction'); i = e + 2 }
    else if (src.startsWith('<!DOCTYPE', i)) {
      const open = src.indexOf('[', i), end = src.indexOf('>', i)
      if (end < 0) fail('Unfinished DOCTYPE')
      if (open >= 0 && open < end) {
        const close = src.indexOf(']', open)
        if (close < 0) fail('Unfinished DOCTYPE')
        for (const m of src.slice(open, close).matchAll(/<!ENTITY\s+([\w.:-]+)\s+(?:"([^"<&%]{0,200})"|'([^'<&%]{0,200})')\s*>/g)) custom.set(m[1]!, m[2] ?? m[3] ?? '')
        i = src.indexOf('>', close) + 1
      } else i = end + 1
    } else if (src[i + 1] === '/') {
      const e = src.indexOf('>', i)
      if (e < 0) fail('Unfinished closing tag')
      const name = src.slice(i + 2, e).trim()
      if (stack.length < 2 || top.name !== name) fail(`Unexpected closing tag </${name}>`)
      stack.pop(); i = e + 1
    } else {
      const tag = /^<([^\s/>=]+)/.exec(src.slice(i, i + 300))
      if (!tag) return fail('Invalid tag')
      let j = i + tag[0].length
      const attrs: Record<string, string> = {}
      let closed = false
      for (;;) {
        while (/\s/.test(src[j] ?? '')) j++
        if (j >= src.length) fail('Unfinished tag')
        if (src[j] === '>') { j++; break }
        if (src[j] === '/' && src[j + 1] === '>') { j += 2; closed = true; break }
        const eq = src.indexOf('=', j)
        if (eq < 0) return fail('Invalid attribute')
        const key = src.slice(j, eq).trim()
        if (!/^[^\s<>/"']+$/.test(key)) fail('Invalid attribute')
        j = eq + 1
        while (/\s/.test(src[j] ?? '')) j++
        const q = src[j]
        if (q !== '"' && q !== "'") fail('Attribute without quotes')
        const e = src.indexOf(q!, j + 1)
        if (e < 0) fail('Unfinished attribute')
        if (key !== '__proto__') attrs[key] = decode(src.slice(j + 1, e), custom)
        j = e + 1
      }
      if (++count > limits.nodes) fail('The file is too large')
      const n: XmlNode = { name: tag[1]!, local: tag[1]!.slice(tag[1]!.indexOf(':') + 1), attrs, children: [], text: '' }
      top.children.push(n)
      if (!closed) { stack.push(n); if (stack.length > limits.depth) fail('The file is nested too deeply') }
      i = j
    }
  }
  if (stack.length > 1) fail(`<${stack[stack.length - 1]!.name}> is not closed`)
  if (!root.children[0]) fail('The file is empty')
  return root.children[0]!
}

export const childrenOf = (n: XmlNode | undefined, local: string): XmlNode[] => n?.children.filter(c => c.local === local) ?? []
export const childOf = (n: XmlNode | undefined, local: string): XmlNode | undefined => n?.children.find(c => c.local === local)

/** Writes an element. Attributes that are `undefined` are left out; `body` must already be escaped. */
export function el(name: string, attrs: Record<string, string | number | boolean | undefined> = {}, body: string | string[] = ''): string {
  const a = Object.entries(attrs).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}="${escapeXml(String(v)).replace(/\n/g, '&#10;')}"`).join('')
  const b = Array.isArray(body) ? body.filter(Boolean).join('\n') : body
  return b === '' ? `<${name}${a}/>` : Array.isArray(body) ? `<${name}${a}>\n${b}\n</${name}>` : `<${name}${a}>${b}</${name}>`
}
