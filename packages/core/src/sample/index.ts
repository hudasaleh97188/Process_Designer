import type { Ctx } from '../commands/edit.ts'
import { newId } from '../ids.ts'
import { Repo } from '../repo/repo.ts'
import type { Entity } from '../types.ts'
import { Builder } from './builder.ts'
import { texts } from './texts.ts'

/** Example database of a fictional wholesaler. Shows every model type with connected, realistic content. */
export async function sampleEntities(ctx: Ctx = { locale: 'en', user: 'Example' }): Promise<Entity[]> {
  const b = new Builder(new Repo(), ctx, texts)
  const P = 'Main group/Processes', O = 'Main group/Organisation', I = 'Main group/IT and data', S = 'Main group/Strategy', R = 'Main group/Risk and compliance', C = 'Main group/Customers and products'
  for (const g of [P, O, I, S, R, C]) b.group(g)

  await b.model('landscape', { type: 'vacd', name: 'Process landscape', group: P, status: 'published',
    nodes: {
      win: ['valueChainStart', 'Win customers'], order: ['valueChain', 'Handle customer order'], buy: ['valueChain', 'Purchase to pay'], ship: ['valueChain', 'Ship goods'], serve: ['valueChain', 'Serve customers'],
      hire: ['valueChainStart', 'Hire to retire'], onboard: ['valueChain', 'Onboard employee'], it: ['valueChainStart', 'Run IT services'],
      sales: ['orgUnit', 'Sales'], purch: ['orgUnit', 'Purchasing'], log: ['orgUnit', 'Logistics'], hr: ['orgUnit', 'Human resources'], itu: ['orgUnit', 'IT'],
    },
    links: ['win > order > buy > ship > serve', 'hire > onboard', 'sales >accountableFor> order', 'purch >accountableFor> buy', 'log >accountableFor> ship', 'hr >accountableFor> onboard', 'itu >accountableFor> it'] })

  await b.model('order', { type: 'epc', name: 'Handle customer order', group: `${P}/Order to cash`, status: 'approved', attrs: { frequency: 120, owner: 'Head of Sales' },
    nodes: {
      e1: ['event', 'Customer order received'], f1: ['function', 'Enter order'], f2: ['function', 'Check credit limit'], x1: ['ruleXor', ''],
      e3: ['event', 'Credit limit sufficient'], e4: ['event', 'Credit limit exceeded'], f4: ['function', 'Clarify with customer'], x2: ['ruleXor', ''], e5: ['event', 'Prepayment agreed'], e6: ['event', 'Order cancelled'],
      x3: ['ruleXor', ''], f5: ['systemFunction', 'Check stock'], x4: ['ruleXor', ''], e7: ['event', 'Goods in stock'], e8: ['event', 'Goods not in stock'], f6: ['processInterface', 'Purchase to pay'],
      x5: ['ruleXor', ''], f7: ['function', 'Confirm order'], a1: ['ruleAnd', ''], f8: ['function', 'Pick and ship goods'], f9: ['systemFunction', 'Create invoice'], a2: ['ruleAnd', ''], e9: ['event', 'Order fulfilled'],
      clerk: ['role', 'Sales clerk'], credit: ['role', 'Credit controller'], clerk2: ['role', 'Sales clerk'], wh: ['role', 'Warehouse worker'], clerk3: ['role', 'Sales clerk'],
      crm: ['application', 'CRM'], erp: ['application', 'ERP'], erp2: ['application', 'ERP'], wms: ['application', 'Warehouse system'], erp3: ['application', 'ERP'],
      po: ['document', 'Customer order'], conf: ['email', 'Order confirmation'], inv: ['document', 'Customer invoice'], dn: ['document', 'Delivery note'], risk: ['risk', 'Customer does not pay'],
    },
    links: ['e1 > f1 > f2 > x1', 'x1 >[85]> e3 > x3', 'x1 >[15]> e4 > f4 > x2', 'x2 >[60]> e5 > x3', 'x2 >[40]> e6', 'x3 > f5 > x4', 'x4 >[90]> e7 > x5', 'x4 >[10]> e8 > f6 > x5', 'x5 > f7 > a1', 'a1 > f8 > a2', 'a1 > f9 > a2', 'a2 > e9',
      'clerk > f1', 'crm > f1', 'po > f1', 'credit > f2', 'erp > f2', 'risk > f2', 'clerk2 > f4', 'erp2 > f5', 'clerk3 > f7', 'f7 > conf', 'wh > f8', 'wms > f8', 'f8 > dn', 'erp3 > f9', 'f9 > inv'] })

  await b.model('creditFad', { type: 'fad', name: 'Check credit limit', group: `${P}/Order to cash`,
    nodes: {
      f: ['function', 'Check credit limit'], r: ['role', 'Credit controller'], m: ['role', 'Head of Sales'], s: ['role', 'Sales clerk'], erp: ['application', 'ERP'], bureau: ['application', 'Credit bureau service'],
      o: ['document', 'Customer order'], cust: ['cluster', 'Customer'], res: ['cluster', 'Credit decision'], risk: ['risk', 'Customer does not pay'], ctrl: ['control', 'Credit limit check'], kpi: ['kpi', 'Bad debt ratio'], pol: ['policy', 'Credit policy'],
    },
    links: ['r >executes> f', 'm >accountableFor> f', 's >informedAbout> f', 'erp > f', 'bureau > f', 'o > f', 'cust > f', 'f > res', 'risk > f', 'ctrl > risk', 'kpi > f', 'pol > f'] })

  await b.model('purchase', { type: 'bpmn', name: 'Purchase to pay', group: `${P}/Purchase to pay`, status: 'review', attrs: { frequency: 40, owner: 'Head of Purchasing' },
    nodes: {
      p: ['bpmnPool', 'Meridian Supplies'], l1: ['bpmnRoleLane', 'Requester', 'p'], l2: ['bpmnRoleLane', 'Buyer', 'p'], l3: ['bpmnRoleLane', 'Accounts payable clerk', 'p'], v: ['bpmnPool', 'Supplier'],
      s: ['bpmnStart', 'Goods needed', 'l1'], t1: ['bpmnUserTask', 'Create purchase request', 'l1'], t2: ['bpmnUserTask', 'Review purchase request', 'l2'], g1: ['bpmnXor', 'Approved?', 'l2'], er: ['bpmnEnd', 'Request rejected', 'l1'],
      t3: ['bpmnSendTask', 'Send purchase order', 'l2'], w: ['bpmnCatchMessage', 'Invoice received', 'l3'], t4: ['bpmnUserTask', 'Check invoice', 'l3'], g2: ['bpmnXor', 'Invoice correct?', 'l3'], t5: ['bpmnUserTask', 'Resolve difference', 'l2'],
      t6: ['bpmnServiceTask', 'Pay invoice', 'l3'], e: ['bpmnEnd', 'Invoice paid', 'l3'], d: ['bpmnData', 'Purchase order', 'l2'],
    },
    links: ['s > t1 > t2 > g1', 'g1 >[90,approved]> t3 > w', 'g1 >[10,rejected]> er', 'w > t4 > g2', 'g2 >[80,correct]> t6 > e', 'g2 >[20,difference]> t5 > t4', 't3 >hasOutput> d', 't3 >messageFlow> v', 'v >messageFlow> w'] })

  await b.model('onboard', { type: 'epcLanes', name: 'Onboard employee', group: `${P}/Hire to retire`, attrs: { frequency: 2 },
    nodes: {
      hr: ['roleLane', 'HR officer'], mgr: ['roleLane', 'Line manager'], it: ['orgLane', 'IT'],
      e1: ['event', 'Employment contract signed', 'hr'], f1: ['function', 'Create personnel file', 'hr'], a1: ['ruleAnd', '', 'hr'], f2: ['function', 'Prepare induction plan', 'mgr'], f3: ['function', 'Set up user account', 'it'], f4: ['function', 'Hand over equipment', 'it'], a2: ['ruleAnd', '', 'hr'],
      f5: ['function', 'Welcome new employee', 'hr'], e2: ['event', 'Employee onboarded', 'hr'], pf: ['folder', 'Personnel file', 'hr'], ad: ['application', 'Identity management', 'it'],
    },
    links: ['e1 > f1 > a1', 'a1 > f2 > a2', 'a1 > f3 > f4 > a2', 'a2 > f5 > e2', 'f1 > pf', 'ad > f3'] })

  await b.model('tree', { type: 'functionTree', name: 'Order to cash breakdown', group: `${P}/Order to cash`,
    nodes: { r: ['function', 'Handle customer order'], a: ['function', 'Enter order'], b: ['function', 'Check credit limit'], c: ['function', 'Check stock'], d: ['function', 'Confirm order'], e: ['function', 'Pick and ship goods'], f: ['function', 'Create invoice'] },
    links: ['r > a', 'r > b', 'r > c', 'r > d', 'r > e', 'r > f'] })

  await b.model('org', { type: 'orgChart', name: 'Organisation chart', group: O, status: 'published',
    nodes: {
      ceo: ['orgUnit', 'Management board'], sales: ['orgUnit', 'Sales'], ops: ['orgUnit', 'Operations'], fin: ['orgUnit', 'Finance'], hr: ['orgUnit', 'Human resources'], it: ['orgUnit', 'IT'], purch: ['orgUnit', 'Purchasing'], log: ['orgUnit', 'Logistics'],
      hs: ['role', 'Head of Sales'], sc: ['role', 'Sales clerk'], cc: ['role', 'Credit controller'], ap: ['role', 'Accounts payable clerk'], buyer: ['role', 'Buyer'], hp: ['role', 'Head of Purchasing'], ww: ['role', 'Warehouse worker'], ho: ['role', 'HR officer'], adm: ['role', 'System administrator'], sd: ['role', 'Service desk agent'],
    },
    links: ['ceo > sales', 'ceo > ops', 'ceo > fin', 'ceo > hr', 'ceo > it', 'ops > purch', 'ops > log', 'hs >belongsTo> sales', 'sc >belongsTo> sales', 'cc >belongsTo> fin', 'ap >belongsTo> fin', 'hp >belongsTo> purch', 'buyer >belongsTo> purch', 'ww >belongsTo> log', 'ho >belongsTo> hr', 'adm >belongsTo> it', 'sd >belongsTo> it'] })

  await b.model('landscapeIt', { type: 'itLandscape', name: 'IT landscape', group: I,
    nodes: {
      d1: ['domain', 'Customer facing'], d2: ['domain', 'Core business'], d3: ['domain', 'Corporate'],
      shop: ['application', 'Web shop', 'd1'], crm: ['application', 'CRM', 'd1'], erp: ['application', 'ERP', 'd2'], wms: ['application', 'Warehouse system', 'd2'], hr: ['application', 'HR system', 'd3'], iam: ['application', 'Identity management', 'd3'], bi: ['application', 'Reporting platform', 'd3'],
    },
    links: ['shop > erp', 'crm > erp', 'erp > wms', 'erp > bi', 'hr > iam', 'crm > bi'] })
  await b.model('erp', { type: 'applications', name: 'ERP structure', group: I,
    nodes: { erp: ['application', 'ERP'], m1: ['module', 'Sales and distribution'], m2: ['module', 'Materials management'], m3: ['module', 'Finance and controlling'], hw: ['hardware', 'Database cluster'], loc: ['location', 'Data centre Frankfurt'], it: ['orgUnit', 'IT'] },
    links: ['erp > m1', 'erp > m2', 'erp > m3', 'erp > hw', 'hw > loc', 'it >responsibleForSystem> erp'] })
  await b.model('data', { type: 'dataModel', name: 'Order data model', group: I,
    nodes: { cust: ['entity', 'Customer'], ord: ['entity', 'Sales order'], item: ['entity', 'Order item'], prod: ['entity', 'Product'], r1: ['erRelationship', 'places'], r2: ['erRelationship', 'contains'], r3: ['erRelationship', 'refers to'], a1: ['erAttribute', 'Customer number'], a2: ['erAttribute', 'Order date'] },
    links: ['cust > r1', 'ord > r1', 'ord > r2', 'item > r2', 'item > r3', 'prod > r3', 'cust > a1', 'ord > a2'] })
  await b.model('terms', { type: 'terms', name: 'Business vocabulary', group: I,
    nodes: { c: ['term', 'Customer'], k: ['term', 'Key account'], p: ['term', 'Prospect'], o: ['term', 'Order'], i: ['term', 'Invoice'], l: ['term', 'Credit limit'] },
    links: ['k >termSpecial> c', 'p >termSpecial> c', 'o >termRelated> c', 'i >termRelated> o', 'l >termPart> c'] })
  await b.model('carriers', { type: 'infoCarriers', name: 'Order documents', group: I,
    nodes: { po: ['document', 'Customer order'], inv: ['document', 'Customer invoice'], dn: ['document', 'Delivery note'], c: ['cluster', 'Customer'], o: ['cluster', 'Order'] }, links: ['c > po', 'o > po', 'o > inv', 'c > inv', 'o > dn'] })
  await b.model('knowledge', { type: 'knowledgeMap', name: 'Knowledge map', group: I,
    nodes: { k: ['knowledge', 'Sales knowledge'], k1: ['knowledge', 'Product knowledge'], k2: ['knowledge', 'Credit assessment'], s: ['role', 'Sales clerk'], c: ['role', 'Credit controller'], h: ['document', 'Product handbook'] }, links: ['k > k1', 'k > k2', 's > k1', 'c > k2', 'k1 > h'] })

  await b.model('strategy', { type: 'strategyMap', name: 'Strategy map', group: S,
    nodes: {
      p1: ['perspective', 'Financial'], p2: ['perspective', 'Customer'], p3: ['perspective', 'Internal processes'], p4: ['perspective', 'Learning and growth'],
      o1: ['objective', 'Increase margin', 'p1'], o2: ['objective', 'Reduce bad debt', 'p1'], o3: ['objective', 'Deliver on time', 'p2'], o4: ['objective', 'Shorten order cycle', 'p3'], o5: ['objective', 'Automate credit checks', 'p3'], o6: ['objective', 'Build digital skills', 'p4'],
    },
    links: ['o6 > o4', 'o6 > o5', 'o5 > o2', 'o4 > o3', 'o3 > o1', 'o2 > o1'] })
  await b.model('objectives', { type: 'objectives', name: 'Objectives for sales', group: S,
    nodes: { o: ['objective', 'Increase margin'], a: ['objective', 'Shorten order cycle'], c: ['objective', 'Reduce bad debt'], s: ['successFactor', 'Clean master data'], i: ['initiative', 'Introduce online credit check'], f: ['function', 'Check credit limit'] },
    links: ['a >subObjective> o', 'c >subObjective> o', 's > a', 'i > c', 'f > c'] })
  await b.model('kpis', { type: 'kpiTree', name: 'Order KPIs', group: S,
    nodes: { k1: ['kpi', 'Order cycle time'], k2: ['kpi', 'Bad debt ratio'], k3: ['kpi', 'On-time delivery'], o1: ['objective', 'Shorten order cycle'], o2: ['objective', 'Reduce bad debt'], o3: ['objective', 'Deliver on time'], h: ['role', 'Head of Sales'] },
    links: ['k1 > o1', 'k2 > o2', 'k3 > o3', 'h > k1', 'h > k2'] })
  await b.model('capabilities', { type: 'capabilityMap', name: 'Capability map', group: S,
    nodes: {
      g1: ['capabilityGroup', 'Sell'], g2: ['capabilityGroup', 'Supply'], g3: ['capabilityGroup', 'Support'],
      a: ['capability', 'Customer management', 'g1'], c: ['capability', 'Order management', 'g1'], d: ['capability', 'Pricing', 'g1'], e: ['capability', 'Procurement', 'g2'], f: ['capability', 'Warehousing', 'g2'], g: ['capability', 'Transport', 'g2'], h: ['capability', 'People management', 'g3'], i: ['capability', 'IT operations', 'g3'],
    } })

  await b.model('risks', { type: 'riskControl', name: 'Order risks and controls', group: R,
    nodes: {
      f1: ['function', 'Check credit limit'], f2: ['function', 'Pay invoice'], f3: ['function', 'Pick and ship goods'], r1: ['risk', 'Customer does not pay'], r2: ['risk', 'Invoice paid twice'], r3: ['risk', 'Wrong item delivered'], c1: ['control', 'Credit limit check'], c2: ['control', 'Duplicate invoice check'],
      o1: ['role', 'Credit controller'], o2: ['role', 'Accounts payable clerk'], reg: ['regulation', 'Accounting standards'], pol: ['policy', 'Credit policy'],
    },
    links: ['r1 > f1', 'r2 > f2', 'r3 > f3', 'c1 > r1', 'c2 > r2', 'o1 >performsControl> c1', 'o2 >performsControl> c2', 'reg > c2', 'pol > c1'] })

  await b.model('journey', { type: 'journey', name: 'Business customer journey', group: C,
    nodes: {
      s1: ['stage', 'Discover'], s2: ['stage', 'Buy'], s3: ['stage', 'Receive'], s4: ['stage', 'Use'],
      t1: ['touchpoint', 'Finds the web shop', 's1'], t2: ['touchpoint', 'Asks for a quote', 's2'], t3: ['touchpoint', 'Places the order', 's2'], t4: ['touchpoint', 'Waits for delivery', 's3'], t5: ['touchpoint', 'Receives the goods', 's3'], t6: ['touchpoint', 'Contacts support', 's4'],
    },
    links: ['t1 > t2 > t3 > t4 > t5 > t6'] })
  await b.model('products', { type: 'productTree', name: 'Product portfolio', group: C,
    nodes: { p: ['product', 'Office supplies'], a: ['product', 'Paper'], c: ['product', 'Writing instruments'], d: ['product', 'Furniture'], e: ['product', 'Desks'], f: ['product', 'Chairs'] }, links: ['p > a', 'p > c', 'p > d', 'd > e', 'd > f'] })
  await b.model('sketch', { type: 'general', name: 'Workshop sketch', group: P, nodes: { a: ['function', 'Handle customer order'], c: ['application', 'Web shop'], n: ['generic', 'Open question: who approves discounts?'] }, links: ['c > a', 'n > a'] })

  // ---- attributes ------------------------------------------------------------------------------------------------
  const work: [string, number, number, number?][] = [['Enter order', 8, 0], ['Check credit limit', 6, 30], ['Clarify with customer', 25, 240], ['Check stock', 0.2, 0], ['Purchase to pay', 0, 2880], ['Confirm order', 4, 0], ['Pick and ship goods', 22, 60], ['Create invoice', 0.5, 0],
    ['Create purchase request', 10, 0], ['Review purchase request', 8, 120], ['Send purchase order', 5, 0], ['Check invoice', 9, 60], ['Resolve difference', 30, 240], ['Pay invoice', 1, 0],
    ['Create personnel file', 30, 0], ['Prepare induction plan', 45, 480], ['Set up user account', 15, 120], ['Hand over equipment', 20, 0], ['Welcome new employee', 60, 0]]
  for (const [name, timeAvg, waitAvg] of work) b.attrs('function', name, { timeAvg, ...(waitAvg ? { waitAvg } : {}) })
  for (const n of ['Check stock', 'Create invoice', 'Pay invoice']) b.attrs('function', n, { automation: 'fully-automated' })
  for (const [n, headcount, costRate] of [['Sales clerk', 5, 38], ['Credit controller', 2, 46], ['Warehouse worker', 8, 27], ['Buyer', 3, 44], ['Requester', 20, 40], ['Accounts payable clerk', 2, 39], ['HR officer', 2, 42], ['Line manager', 10, 62], ['Head of Sales', 1, 85], ['Head of Purchasing', 1, 82]] as const) b.attrs('role', n, { headcount, costRate })
  b.attrs('orgUnit', 'IT', { headcount: 12, costRate: 55 })
  b.attrs('function', 'Check credit limit', { description: 'Compare the open items of the customer, plus this order, with the agreed limit.', owner: 'Head of Finance' })
  b.attrs('application', 'ERP', { vendor: 'Example Software', lifecycle: 'active', hosting: 'on-premises', criticality: 'mission-critical', annualCost: 420000 })
  b.attrs('application', 'CRM', { lifecycle: 'active', hosting: 'saas', criticality: 'high', annualCost: 90000 })
  b.attrs('application', 'Warehouse system', { lifecycle: 'phase-out', hosting: 'on-premises', criticality: 'high', endOfLife: '2027-06-30', annualCost: 65000 })
  b.attrs('application', 'Web shop', { lifecycle: 'active', hosting: 'public-cloud', criticality: 'high', annualCost: 54000 })
  b.attrs('risk', 'Customer does not pay', { likelihood: '3', impact: '4', riskResponse: 'reduce' })
  b.attrs('risk', 'Wrong item delivered', { likelihood: '3', impact: '2' })
  b.attrs('risk', 'Invoice paid twice', { likelihood: '2', impact: '3', riskResponse: 'reduce' })
  b.attrs('control', 'Credit limit check', { controlKind: 'preventive', controlExecution: 'it-dependent', controlFrequency: 'every-execution' })
  b.attrs('control', 'Duplicate invoice check', { controlKind: 'preventive', controlExecution: 'automated', controlFrequency: 'every-execution' })
  b.attrs('kpi', 'Order cycle time', { unit: 'hours', target: 24, actual: 31, threshold: 28, direction: 'lower' })
  b.attrs('kpi', 'Bad debt ratio', { unit: '%', target: 0.8, actual: 0.7, threshold: 1, direction: 'lower' })
  b.attrs('kpi', 'On-time delivery', { unit: '%', target: 97, actual: 94, threshold: 95, direction: 'higher' })
  b.attrs('cluster', 'Customer', { confidentiality: 'confidential', personalData: true, retention: '10 years' })
  b.attrs('document', 'Customer invoice', { confidentiality: 'internal', retention: '10 years' })
  for (const [n, emotion] of [['Finds the web shop', '4'], ['Asks for a quote', '3'], ['Places the order', '4'], ['Waits for delivery', '2'], ['Receives the goods', '5'], ['Contacts support', '3']] as const) b.attrs('touchpoint', n, { emotion })
  b.attrs('touchpoint', 'Waits for delivery', { painPoints: 'No tracking link in the confirmation e-mail', momentOfTruth: true })

  // ---- drill-down ------------------------------------------------------------------------------------------------
  b.assign('function', 'Handle customer order', 'order'); b.assign('function', 'Handle customer order', 'tree'); b.assign('function', 'Check credit limit', 'creditFad'); b.assign('function', 'Purchase to pay', 'purchase')
  b.assign('function', 'Onboard employee', 'onboard'); b.assign('application', 'ERP', 'erp'); b.assign('orgUnit', 'Sales', 'org'); b.assign('risk', 'Customer does not pay', 'risks')

  // ---- responsibility matrix ---------------------------------------------------------------------------------------
  b.relate(['role', 'Head of Sales'], 'accountableFor', ['function', 'Confirm order']); b.relate(['role', 'Head of Sales'], 'accountableFor', ['function', 'Enter order']); b.relate(['role', 'Sales clerk'], 'consultedOn', ['function', 'Pick and ship goods'])
  b.edit(d => {
    const rows = ['Enter order', 'Check credit limit', 'Clarify with customer', 'Confirm order', 'Pick and ship goods', 'Create invoice'].map(n => b.def('function', n))
    const cols = ['Sales clerk', 'Head of Sales', 'Credit controller', 'Warehouse worker'].map(n => b.def('role', n))
    d.add({ kind: 'model', id: newId(), type: 'matrix', groupId: b.group(O), attrs: { name: { en: 'Order to cash responsibilities', ...texts['Order to cash responsibilities'] } }, status: 'draft', createdAt: ctx.now ?? Date.now(), matrix: { rowType: 'function', colType: 'role', cxnType: 'executes', rows, cols } })
  })
  return [...b.repo.all()]
}
