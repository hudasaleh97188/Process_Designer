import { beforeAll, describe, expect, it } from 'vitest'
import { compose } from '../src/commands/draft.ts'
import { createGroup } from '../src/commands/edit.ts'
import { exportAml, exportBpmn, importAml, importBpmn, importObjectTable, mergeEntities, objectTable, parseCsv, parseDump, parseXlsx, parseXml, toCsv, toDump, toXlsx } from '../src/interop/index.ts'
import { renderSvg } from '../src/render/svg.ts'
import { Repo } from '../src/repo/repo.ts'
import { sampleEntities } from '../src/sample/index.ts'
import type { Entity } from '../src/types.ts'
import { nameOf } from '../src/util.ts'
import { ctx, run, sampleEpc, setup } from './helpers.ts'

let sample: Entity[]
beforeAll(async () => { sample = await sampleEntities(ctx) })
const target = () => { const repo = new Repo(); return { repo, root: run(repo, d => createGroup(d, { parentId: null, name: 'Main group' }, ctx)) } }
const model = (repo: Repo, name: string) => repo.ofKind('model').find(m => nameOf(m) === name)!

describe('XML reader', () => {
  it('reads attributes, text, CDATA, comments and entities', () => {
    const n = parseXml('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY en "1033">]><!-- x --><a k="1 &lt; 2" l=\'&en;\'><b>x &amp; y&#x41;</b><![CDATA[<raw>]]></a>')
    expect(n.attrs).toEqual({ k: '1 < 2', l: '1033' })
    expect(n.children[0]!.text).toBe('x & yA')
    expect(n.text).toBe('<raw>')
  })
  it('does not load external entities or expand nested ones', () => {
    const n = parseXml('<!DOCTYPE a [<!ENTITY f SYSTEM "file:///etc/passwd"><!ENTITY x "ha"><!ENTITY y "&x;&x;">]><a>&f;&y;</a>')
    expect(n.text).toBe('&f;&y;')
  })
  it.each(['<a>', '<a></b>', '<a b=1/>', '', 'text', '<a b="1/>', '<a', '<a></a'])('rejects %j', s => { expect(() => parseXml(s)).toThrow() })
  it('survives deep nesting', () => { expect(() => parseXml('<a>'.repeat(100000))).toThrow(/nested too deeply/) })
})

describe('AML', () => {
  it('round-trips the complete example database', () => {
    const src = new Repo(sample)
    const xml = exportAml(src)
    const { entities, warnings } = importAml(xml)
    expect(warnings).toEqual([])
    const { repo, root } = target()
    run(repo, d => mergeEntities(d, entities, { groupId: root, mode: 'merge', contain: true }))
    expect(repo.countKind('obj')).toBe(src.countKind('obj'))
    expect(repo.countKind('model')).toBe(src.countKind('model') - 1) // The matrix has no AML counterpart.
    expect(repo.countKind('occ')).toBe(src.countKind('occ'))
    expect(repo.countKind('cxo')).toBe(src.countKind('cxo'))
    expect(repo.countKind('cxn')).toBe(src.countKind('cxn'))
    for (const m of src.ofKind('model')) {
      if (m.type === 'matrix') continue
      const copy = repo.need('model', m.id)
      expect(copy.type).toBe(m.type); expect(copy.attrs).toEqual(m.attrs)
      const shape = (r: Repo) => r.occsIn(m.id).map(o => `${o.defId} ${o.symbol} ${Math.round(o.x)} ${Math.round(o.y)} ${Math.round(o.w)} ${Math.round(o.h)} ${r.as('occ', o.parentId)?.defId ?? ''}`).sort()
      expect(shape(repo)).toEqual(shape(src))
    }
    for (const o of src.ofKind('obj')) expect(repo.need('obj', o.id).attrs).toEqual(o.attrs)
    const rel = (r: Repo) => r.ofKind('cxn').map(c => `${c.src} ${c.type} ${c.dst} ${JSON.stringify(c.attrs)} ${c.origin ?? ''}`).sort()
    expect(rel(repo)).toEqual(rel(src))
    expect(repo.countKind('assign')).toBe(src.countKind('assign'))
  })
  it('changes nothing when the same file is imported again', () => {
    const src = new Repo(sample)
    const { entities } = importAml(exportAml(src))
    const { repo, root } = target()
    run(repo, d => mergeEntities(d, entities, { groupId: root, mode: 'merge', contain: true }))
    const { ops, result } = compose(repo, d => mergeEntities(d, importAml(exportAml(src)).entities, { groupId: root, mode: 'merge', contain: true }))
    expect(result.added).toEqual({}); expect(result.updated).toEqual({}); expect(ops).toEqual([])
  })
  it('follows the documented file structure', () => {
    const src = new Repo(sample)
    const m = model(src, 'Handle customer order')
    const doc = parseXml(exportAml(src, { modelIds: [m.id] }))
    expect(doc.children.map(c => c.name).filter((n, i, a) => a.indexOf(n) === i)).toEqual(['Header-Info', 'Language', 'Group'])
    // Every reference must resolve inside the file.
    const ids = new Set<string>(), refs: string[] = []
    const walk = (n: typeof doc) => { for (const [k, v] of Object.entries(n.attrs)) { if (/\.ID$/.test(k)) { expect(ids.has(v)).toBe(false); ids.add(v) } else if (/IdRefs?$/.test(k)) refs.push(...v.split(' ')) } n.children.forEach(walk) }
    walk(doc)
    expect(refs.filter(r => !ids.has(r))).toEqual([])
  })
  it('reads the older notation and reports what it cannot map', () => {
    const { entities, warnings } = importAml(`<?xml version="1.0"?><!DOCTYPE AML SYSTEM "ARIS-Export.dtd" [<!ENTITY LocaleId.ENEn "1033">]><AML><Header-Info ArisExeVersion="61"/><Language LocaleId="&LocaleId.ENEn;" Codepage="1252"/>
      <Group Group.ID="Group.Root"><Group Group.ID="Group.1"><AttrDef AttrDef.Type="AT_NAME"><AttrValue LocaleId="&LocaleId.ENEn;">Sales</AttrValue></AttrDef>
      <ObjDef ObjDef.ID="ObjDef.1" TypeNum="OT_EVT" SymbolNum="ST_EV"><AttrDef AttrDef.Type="AT_NAME"><AttrValue LocaleId="&LocaleId.ENEn;"><StyledElement><Paragraph/><StyledElement><PlainText TextValue="Order received"/></StyledElement></StyledElement></AttrValue></AttrDef>
        <CxnDef CxnDef.ID="CxnDef.1" CxnDef.Type="OT_EVT.CT_ACTIV_1.OT_FUNC" ToObjDef.IdRef="ObjDef.2"/></ObjDef>
      <ObjDef ObjDef.ID="ObjDef.2" TypeNum="OT_FUNC" SymbolNum="ST_FUNC"><AttrDef AttrDef.Type="AT_NAME"><AttrValue LocaleId="1033">Check</AttrValue></AttrDef><AttrDef AttrDef.Type="AT_TIME_AVG_PRCS"><AttrValue LocaleId="1033">0000:01:30:00</AttrValue></AttrDef><AttrDef AttrDef.Type="AT_FANCY"><AttrValue LocaleId="1033">x</AttrValue></AttrDef></ObjDef>
      <ObjDef ObjDef.ID="ObjDef.3" TypeNum="OT_EXOTIC"/>
      <Model Model.ID="Model.1" Model.Type="MT_EEPC"><AttrDef AttrDef.Type="AT_NAME"><AttrValue LocaleId="1033">Order</AttrValue></AttrDef>
        <ObjOcc ObjOcc.ID="ObjOcc.1" ObjDef.IdRef="ObjDef.1" SymbolNum="ST_EV"><Position Pos.X="400" Pos.Y="100"/><Size Size.dX="250" Size.dY="150"/><CxnOcc CxnOcc.ID="CxnOcc.1" CxnDef.IdRef="CxnDef.1" ToObjOcc.IdRef="ObjOcc.2"/></ObjOcc>
        <ObjOcc ObjOcc.ID="ObjOcc.2" ObjDef.IdRef="ObjDef.2" SymbolNum="ST_FUNC"><Position Pos.X="400" Pos.Y="400"/></ObjOcc></Model>
      <Model Model.ID="Model.2" Model.Type="MT_UNKNOWN"/></Group></Group></AML>`)
    const repo = new Repo(entities)
    expect(repo.ofKind('obj').map(o => [o.type, nameOf(o)])).toEqual([['event', 'Order received'], ['function', 'Check'], ['generic', '']])
    expect(repo.objsOfType('function')[0]!.attrs.timeAvg).toBe(90)
    expect(repo.ofKind('cxn')[0]).toMatchObject({ type: 'activates' })
    expect(repo.ofKind('model').map(m => m.type)).toEqual(['epc', 'general'])
    expect(warnings.join('\n')).toMatch(/OT_EXOTIC[\s\S]*MT_UNKNOWN[\s\S]*AT_FANCY/)
  })
})

describe('BPMN', () => {
  it('round-trips pools, lanes, gateways, messages and routes', () => {
    const src = new Repo(sample)
    const m = model(src, 'Purchase to pay')
    const xml = exportBpmn(src, m.id)
    const { repo, root } = target()
    const r = importBpmn(xml, { groupId: root })
    expect(r.warnings).toEqual([]); expect(r.needsLayout).toBe(false)
    const { models } = run(repo, d => mergeEntities(d, r.entities, { groupId: root, mode: 'merge', contain: true }))
    const shape = (q: Repo, id: string) => q.occsIn(id).map(o => `${nameOf(q.need('obj', o.defId))}|${o.symbol}|${Math.round(o.x)}|${Math.round(o.y)}|${nameOf(q.as('obj', q.as('occ', o.parentId)?.defId))}`).sort()
    expect(shape(repo, models[0]!)).toEqual(shape(src, m.id))
    const flow = (q: Repo, id: string) => q.cxosIn(id).map(c => `${nameOf(q.need('obj', q.need('occ', c.srcOcc).defId))}>${nameOf(q.need('obj', q.need('occ', c.dstOcc).defId))}:${q.need('cxn', c.cxnId).type}`).sort()
    expect(flow(repo, models[0]!)).toEqual(flow(src, m.id))
    // The lane decides who carries a task out.
    const buyer = repo.objsOfType('role').find(o => nameOf(o) === 'Buyer')!
    expect(repo.cxnsFrom(buyer.id).filter(c => c.type === 'executes').map(c => nameOf(repo.need('obj', c.dst))).sort()).toEqual(['Resolve difference', 'Review purchase request', 'Send purchase order'])
  })
  it('writes unique ids and only resolvable references', () => {
    const src = new Repo(sample)
    const doc = parseXml(exportBpmn(src, model(src, 'Purchase to pay').id))
    const ids = new Set<string>(), refs: string[] = []
    const walk = (n: typeof doc) => { if (n.attrs.id) { expect(ids.has(n.attrs.id), n.attrs.id).toBe(false); ids.add(n.attrs.id) } for (const k of ['sourceRef', 'targetRef', 'bpmnElement', 'attachedToRef', 'processRef', 'default']) if (n.attrs[k]) refs.push(n.attrs[k]!); if (['incoming', 'outgoing', 'flowNodeRef'].includes(n.local)) refs.push(n.text); n.children.forEach(walk) }
    walk(doc)
    expect(refs.filter(r => !ids.has(r))).toEqual([])
  })
  it('reads files with other prefixes, boundary events, subprocesses and no diagram', () => {
    const { repo, root } = target()
    const r = importBpmn(`<bpmn2:definitions xmlns:bpmn2="http://www.omg.org/spec/BPMN/20100524/MODEL" name="Claims"><bpmn2:process id="p">
      <bpmn2:startEvent id="s" name="Claim received"><bpmn2:messageEventDefinition/></bpmn2:startEvent><bpmn2:userTask id="t" name="Assess claim"/><bpmn2:boundaryEvent id="b" attachedToRef="t" name="2 days"><bpmn2:timerEventDefinition><bpmn2:timeDuration>P2D</bpmn2:timeDuration></bpmn2:timerEventDefinition></bpmn2:boundaryEvent>
      <bpmn2:exclusiveGateway id="g" default="f3"/><bpmn2:endEvent id="e1"/><bpmn2:endEvent id="e2"><bpmn2:terminateEventDefinition/></bpmn2:endEvent>
      <bpmn2:sequenceFlow id="f1" sourceRef="s" targetRef="t"/><bpmn2:sequenceFlow id="f2" sourceRef="t" targetRef="g"/><bpmn2:sequenceFlow id="f3" sourceRef="g" targetRef="e1"/><bpmn2:sequenceFlow id="f4" sourceRef="g" targetRef="e2" name="fraud"><bpmn2:conditionExpression>fraud</bpmn2:conditionExpression></bpmn2:sequenceFlow><bpmn2:sequenceFlow id="f5" sourceRef="b" targetRef="e2"/>
      </bpmn2:process></bpmn2:definitions>`, { groupId: root })
    expect(r.needsLayout).toBe(true)
    run(repo, d => mergeEntities(d, r.entities, { groupId: root, mode: 'merge' }))
    const m = repo.ofKind('model')[0]!
    expect(nameOf(m)).toBe('Claims')
    expect(repo.occsIn(m.id).map(o => o.symbol).sort()).toEqual(['bpmnCatchTimer', 'bpmnEnd', 'bpmnEndTerminate', 'bpmnStartMessage', 'bpmnUserTask', 'bpmnXor'])
    const b = repo.occsIn(m.id).find(o => o.symbol === 'bpmnCatchTimer')!
    expect(repo.need('occ', b.parentId!).symbol).toBe('bpmnUserTask')
    expect(repo.need('obj', b.defId).attrs.timer).toBe('P2D')
    expect(repo.cxosIn(m.id).filter(c => c.flow === 'default')).toHaveLength(1)
  })
  it('reuses definitions that already exist', () => {
    const src = new Repo(sample)
    const xml = exportBpmn(src, model(src, 'Purchase to pay').id)
    const n = src.countKind('obj')
    const root = src.childGroups(null)[0]!.id
    const r = importBpmn(xml, { groupId: root, repo: src })
    expect(r.reused).toBeGreaterThan(10)
    run(src, d => mergeEntities(d, r.entities, { groupId: root, mode: 'merge' }))
    expect(src.countKind('obj') - n).toBe(2) // Gateways are never shared.
  })
})

describe('tables', () => {
  it('writes and reads CSV, including quotes, separators and formulas', () => {
    const rows = [['Name', 'Text'], ['A "quoted"', 'x,y\nz'], ['=1+1', '-5']]
    expect(parseCsv(toCsv(rows))).toEqual([['Name', 'Text'], ['A "quoted"', 'x,y\nz'], ["'=1+1", '-5']])
    expect(parseCsv('a;b\r\n1;2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('writes and reads Excel files', () => {
    const [a, b] = parseXlsx(toXlsx([{ name: 'One/Two', rows: [['Name', 'N', 'B'], ['ä & <b>', 1.5, true], [null, 2, false]] }, { name: 'One/Two', rows: [['x']] }]))
    expect(a).toEqual({ name: 'One Two', rows: [['Name', 'N', 'B'], ['ä & <b>', 1.5, true], [null, 2, false]] })
    expect(b!.name).toBe('One Two 2')
  })
  it('updates objects by ID or name and creates the rest', () => {
    const s = sampleEpc()
    const root = s.root
    const t = objectTable(s.repo, s.repo.objsOfType('function').map(o => o.id))
    const time = t[0]!.push('Average processing time') - 1
    t.slice(1).forEach(r => { r[time] = '1 h 15 min' })
    t[1]![2] = 'Renamed'
    t.push(['', 'Application system', 'New system', 'Main group / Systems'], ['', 'Nonsense', 'x'], ['', 'Role', 'clerk'])
    const r = run(s.repo, d => importObjectTable(d, t, { groupId: root }, ctx))
    expect(r).toEqual({ created: 1, updated: 3, problems: ['Row 6: unknown object type “Nonsense”'] })
    expect(s.repo.objsOfType('function').every(o => o.attrs.timeAvg === 75)).toBe(true)
    expect(s.repo.objsOfType('application').map(o => nameOf(o))).toContain('New system')
    expect(s.repo.childGroups(root).map(g => nameOf(g))).toEqual(['Systems'])
  })
})

describe('native file and drawing', () => {
  it('exports and restores everything', () => {
    const d = parseDump(JSON.stringify(toDump('Example', sample)))
    expect(d.entities).toEqual(JSON.parse(JSON.stringify(sample)))
    expect(() => parseDump('{}')).toThrow()
  })
  it('draws every model and escapes names', () => {
    const { repo, model: m } = setup()
    run(repo, d => { const o = d.add({ kind: 'obj', id: 'o1', type: 'function', groupId: repo.childGroups(null)[0]!.id, attrs: { name: { en: '<script>alert(1)</script>' } } }); d.add({ kind: 'occ', id: 'x1', modelId: m, defId: o.id, symbol: 'function', x: 0, y: 0, w: 400, h: 80, z: 1, style: { fill: '"/><script>' } }) })
    expect(renderSvg(repo, m)).not.toContain('<script')
    const s = new Repo(sample)
    for (const q of s.ofKind('model')) if (q.type !== 'matrix') { const svg = renderSvg(s, q.id); expect(() => parseXml(svg)).not.toThrow(); expect(svg).not.toMatch(/NaN|undefined/) }
  })
})
