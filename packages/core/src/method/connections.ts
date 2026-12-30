export type Arrow = 'none' | 'closed' | 'open' | 'hollow' | 'circle'
export type RelTag = 'flow' | 'message' | 'resp' | 'data' | 'it' | 'org' | 'hier' | 'risk' | 'strategy' | 'product' | 'knowledge' | 'cx' | 'erm' | 'term' | 'note' | 'capability'

export interface ConnectionType {
  id: string; api: string
  /** Reads from source to target: “Clerk *executes* Check invoice”. */
  name: string
  /** Reads from target to source. */
  inverse: string
  tag: RelTag
  dash?: 'solid' | 'dash' | 'dot'
  end?: Arrow; start?: Arrow
  /** RACI letter for responsibility relationships. */
  raci?: 'R' | 'A' | 'C' | 'I' | 'S'
}

const c = (id: string, api: string, name: string, inverse: string, tag: RelTag, extra: Partial<ConnectionType> = {}): ConnectionType =>
  ({ id, api, name, inverse, tag, end: tag === 'flow' ? 'closed' : 'open', dash: 'solid', ...extra })

const assoc = { end: 'none' } as const

const list: ConnectionType[] = [
  c('activates', 'CT_ACTIV_1', 'activates', 'is activated by', 'flow'),
  c('creates', 'CT_CRT_1', 'creates', 'is created by', 'flow'),
  c('precedes', 'CT_IS_PREDEC_OF_1', 'is predecessor of', 'is successor of', 'flow'),
  c('leadsToRule', 'CT_LEADS_TO_1', 'leads to', 'is result of', 'flow'),
  c('leadsToEvent', 'CT_LEADS_TO_2', 'leads to', 'is result of', 'flow'),
  c('evaluatedBy', 'CT_IS_EVAL_BY_1', 'is evaluated by', 'evaluates', 'flow'),
  c('links', 'CT_LNK_2', 'links', 'is linked by', 'flow'),
  c('occursBefore', 'CT_OCC_BEFORE_1', 'occurs before', 'occurs after', 'flow'),
  c('messageFlow', 'CT_BPMN_MESSAGE_FLOW', 'sends message to', 'receives message from', 'message', { dash: 'dash', end: 'hollow', start: 'circle' }),

  c('executes', 'CT_EXEC_1', 'executes', 'is executed by', 'resp', { ...assoc, raci: 'R' }),
  c('accountableFor', 'CT_IS_TECH_RESP_1', 'is accountable for', 'is in the accountability of', 'resp', { ...assoc, raci: 'A' }),
  c('decidesOn', 'CT_DECID_ON', 'decides on', 'is decided by', 'resp', { ...assoc, raci: 'A' }),
  c('consultedOn', 'CT_HAS_CONSLT_ROLE_IN_1', 'is consulted on', 'consults', 'resp', { ...assoc, dash: 'dash', raci: 'C' }),
  c('informedAbout', 'CT_MUST_BE_INFO_ABT_1', 'must be informed about', 'must inform', 'resp', { ...assoc, dash: 'dash', raci: 'I' }),
  c('contributesTo', 'CT_CONTR_TO_1', 'contributes to', 'has contribution from', 'resp', { ...assoc, raci: 'S' }),

  c('inputFor', 'CT_IS_INP_FOR', 'is input for', 'has input', 'data'),
  c('hasOutput', 'CT_HAS_OUT', 'has output', 'is output of', 'data'),
  c('providesInput', 'CT_PROV_INP_FOR', 'provides input for', 'receives input from', 'data'),
  c('createsOutput', 'CT_CRT_OUT_TO', 'creates output to', 'receives output from', 'data'),
  c('liesOn', 'CT_LIES_ON', 'lies on', 'carries', 'data'),
  c('holdsData', 'CT_DATA_SRC_OF', 'is data source of', 'has data source', 'data'),

  c('supports', 'CT_CAN_SUPP_1', 'supports', 'is supported by', 'it', assoc),
  c('encompassesModule', 'CT_CAN_SUBS_1', 'encompasses', 'belongs to', 'it', { end: 'none' }),
  c('exchangesData', 'CT_SENDS_2', 'sends data to', 'receives data from', 'it', { dash: 'dash' }),
  c('uses', 'CT_USE_1', 'uses', 'is used by', 'it', assoc),
  c('responsibleForSystem', 'CT_IS_RESP_FOR', 'is responsible for', 'is in the responsibility of', 'it', assoc),
  c('runsOn', 'CT_RUNS_ON', 'runs on', 'is platform for', 'it'),
  c('locatedAt', 'CT_IS_LOC_AT', 'is located at', 'is location of', 'org', assoc),

  c('composedOf', 'CT_IS_CRT_BY', 'is composed of', 'is part of', 'org', assoc),
  c('superiorOf', 'CT_IS_DISC_SUPER', 'is superior of', 'is subordinate to', 'org', assoc),
  c('technicalSuperiorOf', 'CT_IS_TECH_SUPER', 'is technical superior of', 'is technically subordinate to', 'org', { end: 'none', dash: 'dash' }),
  c('managerOf', 'CT_IS_ORG_MNGR_FOR', 'is manager of', 'is managed by', 'org', assoc),
  c('occupies', 'CT_OCCUPIES', 'occupies', 'is occupied by', 'org', assoc),
  c('performsRole', 'CT_PERFORMS', 'performs', 'is performed by', 'org', assoc),
  c('belongsTo', 'CT_BELONGS_TO_1', 'belongs to', 'contains', 'org', assoc),
  c('generalises', 'CT_IS_GENERAL_OF', 'is generalisation of', 'is specialisation of', 'org', { end: 'none', start: 'hollow' }),

  c('processSuperior', 'CT_IS_PRCS_ORNT_SUPER', 'is process-oriented superior of', 'is process-oriented subordinate of', 'hier', assoc),

  c('occursAt', 'CT_OCCURS_AT', 'occurs at', 'is affected by', 'risk'),
  c('mitigates', 'CT_REDUCES', 'reduces', 'is reduced by', 'risk'),
  c('performedAt', 'CT_IS_CARR_OUT_AT', 'is carried out at', 'is monitored by', 'risk', assoc),
  c('ownsRisk', 'CT_IS_OWN_OF', 'is owner of', 'is owned by', 'risk', assoc),
  c('performsControl', 'CT_CARRIES_OUT', 'carries out', 'is carried out by', 'risk', assoc),
  c('governs', 'CT_AFFECTS', 'governs', 'is governed by', 'risk'),
  c('requires', 'CT_REQUIRES', 'requires', 'is required by', 'risk'),

  c('contributesToObjective', 'CT_SUPPORT_OBJ', 'supports', 'is supported by', 'strategy'),
  c('influences', 'CT_HAS_INFL_ON', 'influences', 'is influenced by', 'strategy', { end: 'closed' }),
  c('subObjective', 'CT_BELONGS_TO_OBJ', 'is sub-objective of', 'has sub-objective', 'strategy'),
  c('criticalFor', 'CT_IS_CRIT_FCT_FOR', 'is critical for', 'depends on', 'strategy'),
  c('measures', 'CT_MSRS', 'measures', 'is measured by', 'strategy'),
  c('ownsObjective', 'CT_IS_RESP_FOR_OBJ', 'is responsible for', 'is in the responsibility of', 'strategy', assoc),
  c('inPerspective', 'CT_BELONGS_TO_PERSP', 'belongs to', 'contains', 'strategy', assoc),

  c('realizes', 'CT_REALIZES', 'realises', 'is realised by', 'capability'),
  c('hasSubCapability', 'CT_ENCOMP_CAP', 'encompasses', 'is part of', 'capability', assoc),
  c('enables', 'CT_ENABLES', 'enables', 'is enabled by', 'capability', assoc),
  c('inDomain', 'CT_BELONGS_TO_DOM', 'belongs to', 'contains', 'capability', assoc),

  c('hasProduct', 'CT_HAS_OUT_PERF', 'has output', 'is output of', 'product'),
  c('productInput', 'CT_IS_INP_FOR_PERF', 'is input for', 'consumes', 'product'),
  c('partOfProduct', 'CT_CONS_OF', 'consists of', 'is part of', 'product', assoc),

  c('needsKnowledge', 'CT_REQ_KNWLDG', 'requires', 'is required by', 'knowledge', { dash: 'dot' }),
  c('hasKnowledge', 'CT_DISPOSES_OF', 'disposes of', 'is available at', 'knowledge', { dash: 'dot' }),
  c('subKnowledge', 'CT_ENCOMP_KNWLDG', 'encompasses', 'is part of', 'knowledge', assoc),

  c('touchpointBefore', 'CT_TOUCHPT_PREDEC', 'is followed by', 'follows', 'cx', { end: 'closed' }),
  c('inStage', 'CT_BELONGS_TO_STAGE', 'belongs to', 'contains', 'cx', assoc),
  c('usesChannel', 'CT_USES_CHNL', 'uses', 'is used by', 'cx', assoc),
  c('ownsTouchpoint', 'CT_OWNS_TOUCHPT', 'is responsible for', 'is in the responsibility of', 'cx', assoc),
  c('servesTouchpoint', 'CT_SERVES_TOUCHPT', 'supports', 'is supported by', 'cx'),
  c('improves', 'CT_IMPROVES', 'improves', 'is improved by', 'cx'),

  c('participatesIn', 'CT_CONN_ERM', 'participates in', 'connects', 'erm', assoc),
  c('hasAttribute', 'CT_HAS_ATTR', 'has attribute', 'is attribute of', 'erm', assoc),
  c('subtypeOf', 'CT_IS_SUBTYPE', 'is a', 'has subtype', 'erm', { end: 'hollow' }),
  c('hasEntity', 'CT_CONS_ENT', 'consists of', 'is part of', 'erm', assoc),

  c('termRelated', 'CT_HAS_REL_WITH', 'has relation with', 'has relation with', 'term', assoc),
  c('termSpecial', 'CT_CLASSIFIES', 'is a type of', 'has type', 'term', { end: 'hollow' }),
  c('termPart', 'CT_IS_PART_OF', 'is part of', 'has part', 'term'),
  c('describesTerm', 'CT_DESC', 'describes', 'is described by', 'term'),

  c('annotates', 'CT_BPMN_ANNOTATES', 'is associated with', 'is associated with', 'note', { end: 'none', dash: 'dot' }),
  c('related', 'CT_RELATED', 'is related to', 'is related to', 'note', { end: 'none' }),
]

export const connectionTypes: ReadonlyMap<string, ConnectionType> = new Map(list.map(x => [x.id, x]))
export const connectionByApi: ReadonlyMap<string, ConnectionType> = new Map(list.map(x => [x.api, x]))
export const isFlow = (type: string): boolean => connectionTypes.get(type)?.tag === 'flow'

/** Which connection may run between which object types. The first match for a pair is suggested by default. */
export interface Relation { src: string; type: string; dst: string }
export const relations: Relation[] = []
const rel = (src: string, type: string, dst: string) => {
  if (!connectionTypes.has(type)) throw new Error(`Unknown connection type ${type}`)
  for (const a of src.split(' ')) for (const b of dst.split(' ')) relations.push({ src: a, type, dst: b })
}

// Control flow
rel('event', 'activates', 'function'); rel('function', 'creates', 'event'); rel('function', 'precedes', 'function')
rel('function', 'leadsToRule', 'rule'); rel('rule', 'activates', 'function'); rel('rule', 'leadsToEvent', 'event')
rel('event', 'evaluatedBy', 'rule'); rel('rule', 'links', 'rule'); rel('event', 'occursBefore', 'event')
rel('pool function event', 'messageFlow', 'pool function event')

// Responsibility
const org = 'orgUnit role position group person orgUnitType'
for (const t of ['executes', 'accountableFor', 'decidesOn', 'contributesTo', 'consultedOn', 'informedAbout']) rel(org, t, 'function')

// Information
rel('infoCarrier', 'providesInput', 'function'); rel('function', 'createsOutput', 'infoCarrier')
rel('cluster entity term', 'inputFor', 'function'); rel('function', 'hasOutput', 'cluster entity term')
rel('cluster term entity', 'liesOn', 'infoCarrier'); rel('application', 'holdsData', 'cluster entity')
rel('cluster', 'hasEntity', 'entity'); rel('infoCarrier', 'liesOn', 'infoCarrier')

// Applications
rel('application module itFunction', 'supports', 'function'); rel('application', 'encompassesModule', 'module')
rel('application', 'exchangesData', 'application'); rel('module', 'exchangesData', 'module')
rel('application', 'encompassesModule', 'application'); rel('module application', 'encompassesModule', 'itFunction')
rel(org, 'uses', 'application module'); rel(org, 'responsibleForSystem', 'application module hardware')
rel('application module', 'runsOn', 'hardware'); rel('hardware', 'exchangesData', 'hardware')
rel('orgUnit group hardware application person', 'locatedAt', 'location'); rel('location', 'composedOf', 'location')

// Organisation
rel('orgUnit', 'composedOf', 'orgUnit'); rel('orgUnit', 'superiorOf', 'orgUnit'); rel('orgUnit', 'technicalSuperiorOf', 'orgUnit')
rel('orgUnit', 'composedOf', 'position group'); rel('orgUnitType', 'generalises', 'orgUnit'); rel('orgUnitType', 'composedOf', 'orgUnitType')
rel('position', 'managerOf', 'orgUnit group'); rel('position', 'superiorOf', 'position'); rel('position', 'technicalSuperiorOf', 'position')
rel('person', 'occupies', 'position'); rel('person position', 'performsRole', 'role'); rel('person position role', 'belongsTo', 'orgUnit group')
rel('person', 'managerOf', 'orgUnit group'); rel('role', 'generalises', 'role'); rel('role', 'superiorOf', 'role')

// Hierarchy of functions
rel('function', 'processSuperior', 'function')

// Risk and compliance
rel('risk', 'occursAt', 'function'); rel('risk', 'occursAt', 'application'); rel('risk', 'occursAt', 'touchpoint')
rel('control', 'mitigates', 'risk'); rel('control', 'performedAt', 'function'); rel(org, 'performsControl', 'control')
rel(org, 'ownsRisk', 'risk'); rel('policy', 'governs', 'function'); rel('regulation', 'governs', 'function policy')
rel('policy regulation', 'requires', 'control'); rel('businessRule', 'governs', 'function'); rel('application', 'supports', 'control')
rel('infoCarrier', 'liesOn', 'policy'); rel('risk', 'influences', 'objective'); rel('risk', 'influences', 'risk'); rel(org, 'ownsRisk', 'policy')

// Strategy
rel('objective', 'influences', 'objective'); rel('objective', 'subObjective', 'objective'); rel('successFactor', 'criticalFor', 'objective')
rel('kpi', 'measures', 'objective function successFactor capability touchpoint'); rel('kpi', 'influences', 'kpi')
rel('initiative', 'contributesToObjective', 'objective'); rel('function product capability', 'contributesToObjective', 'objective')
rel(org, 'ownsObjective', 'objective kpi initiative capability'); rel('objective', 'inPerspective', 'perspective')
rel('initiative', 'improves', 'function touchpoint capability application'); rel('initiative', 'precedes', 'initiative')

// Capabilities and architecture
rel('capability', 'hasSubCapability', 'capability'); rel('function', 'realizes', 'capability'); rel('application', 'enables', 'capability')
rel('application hardware', 'inDomain', 'domain'); rel('domain', 'encompassesModule', 'domain')

// Products
rel('function', 'hasProduct', 'product'); rel('product', 'productInput', 'function'); rel('product', 'partOfProduct', 'product')
rel(org, 'responsibleForSystem', 'product')

// Knowledge
rel('function', 'needsKnowledge', 'knowledge'); rel(org, 'hasKnowledge', 'knowledge'); rel('knowledge', 'subKnowledge', 'knowledge')
rel('knowledge', 'liesOn', 'infoCarrier')

// Customer experience
rel('touchpoint', 'touchpointBefore', 'touchpoint'); rel('touchpoint', 'inStage', 'stage'); rel('touchpoint', 'usesChannel', 'channel')
rel(org, 'ownsTouchpoint', 'touchpoint'); rel('function application', 'servesTouchpoint', 'touchpoint'); rel('stage', 'touchpointBefore', 'stage')

// Data modelling
rel('entity', 'participatesIn', 'erRelationship'); rel('entity erRelationship', 'hasAttribute', 'erAttribute'); rel('entity', 'subtypeOf', 'entity')
rel('term', 'termRelated', 'term'); rel('term', 'termSpecial', 'term'); rel('term', 'termPart', 'term'); rel('term', 'describesTerm', 'cluster entity infoCarrier')

// Structure
rel('function', 'belongsTo', 'lane'); rel('event', 'belongsTo', 'lane'); rel('rule', 'belongsTo', 'lane')

/**
 * Relationship created implicitly when an object is placed inside a container.
 * `into: true` means the contained object is the source.
 */
export const containment: { container: string; child: string; type: string; into: boolean }[] = [
  ...['orgUnit', 'role', 'position', 'group'].map(container => ({ container, child: 'function', type: 'executes', into: false })),
  { container: 'application', child: 'function', type: 'supports', into: false },
  { container: 'lane', child: 'function', type: 'belongsTo', into: true },
  { container: 'perspective', child: 'objective', type: 'inPerspective', into: true },
  { container: 'stage', child: 'touchpoint', type: 'inStage', into: true },
  { container: 'capability', child: 'capability', type: 'hasSubCapability', into: false },
  { container: 'domain', child: 'application', type: 'inDomain', into: true },
  { container: 'domain', child: 'hardware', type: 'inDomain', into: true },
  { container: 'domain', child: 'domain', type: 'encompassesModule', into: false },
]
