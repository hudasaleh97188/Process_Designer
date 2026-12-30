import { commonObjectAttrs } from './attributes.ts'

/** Descriptive views of the ARIS house, plus the specialist areas added on top. */
export type View = 'Process' | 'Organisation' | 'Data' | 'Application' | 'Product' | 'Strategy' | 'Risk' | 'Customer' | 'Structure'
export type ColorFamily = 'event' | 'function' | 'rule' | 'org' | 'data' | 'it' | 'risk' | 'control' | 'goal' | 'product' | 'customer' | 'neutral' | 'lane'

export interface ObjectType {
  id: string; api: string; name: string; plural: string; view: View; color: ColorFamily
  attrs: string[]
  /** First entry is the default symbol. Filled in from the symbol table. */
  symbols: string[]
  /** Advice shown while naming. */
  naming?: string
}

const o = (id: string, api: string, name: string, plural: string, view: View, color: ColorFamily, attrs: string[] = [], naming?: string): ObjectType =>
  ({ id, api, name, plural, view, color, attrs: [...commonObjectAttrs, ...attrs], symbols: [], ...(naming ? { naming } : {}) })

const list: ObjectType[] = [
  o('function', 'OT_FUNC', 'Function', 'Functions', 'Process', 'function', ['timeAvg', 'timeMin', 'timeMax', 'waitAvg', 'cost', 'automation', 'loop'], 'Verb and object, for example “Check invoice”'),
  o('event', 'OT_EVT', 'Event', 'Events', 'Process', 'event', ['frequency', 'probability', 'timer'], 'Object and state, for example “Invoice checked”'),
  o('rule', 'OT_RULE', 'Rule', 'Rules', 'Process', 'rule'),

  o('orgUnit', 'OT_ORG_UNIT', 'Organisational unit', 'Organisational units', 'Organisation', 'org', ['headcount', 'costRate', 'email', 'phone']),
  o('orgUnitType', 'OT_ORG_UNIT_TYPE', 'Organisational unit type', 'Organisational unit types', 'Organisation', 'org', ['headcount', 'costRate']),
  o('position', 'OT_POS', 'Position', 'Positions', 'Organisation', 'org', ['headcount', 'costRate', 'email', 'phone']),
  o('role', 'OT_PERS_TYPE', 'Role', 'Roles', 'Organisation', 'org', ['headcount', 'costRate']),
  o('person', 'OT_PERS', 'Person', 'Persons', 'Organisation', 'org', ['costRate', 'email', 'phone']),
  o('group', 'OT_GRP', 'Group', 'Groups', 'Organisation', 'org', ['headcount', 'costRate', 'email']),
  o('location', 'OT_LOC', 'Location', 'Locations', 'Organisation', 'neutral'),

  o('infoCarrier', 'OT_INFO_CARR', 'Information carrier', 'Information carriers', 'Data', 'data', ['confidentiality', 'personalData', 'retention']),
  o('cluster', 'OT_CLST', 'Business object', 'Business objects', 'Data', 'data', ['confidentiality', 'personalData', 'retention']),
  o('entity', 'OT_ENT_TYPE', 'Entity type', 'Entity types', 'Data', 'data', ['confidentiality', 'personalData']),
  o('erRelationship', 'OT_RELSHP_TYPE', 'Relationship type', 'Relationship types', 'Data', 'data'),
  o('erAttribute', 'OT_ERM_ATTR', 'ERM attribute', 'ERM attributes', 'Data', 'data', ['keyAttribute', 'dataType', 'personalData']),
  o('term', 'OT_TECH_TRM', 'Technical term', 'Technical terms', 'Data', 'data'),
  o('knowledge', 'OT_KNWLDG_CAT', 'Knowledge category', 'Knowledge categories', 'Data', 'data'),
  o('annotation', 'OT_BPMN_ANNOTATION', 'Text annotation', 'Text annotations', 'Structure', 'neutral'),

  o('application', 'OT_APPL_SYS_TYPE', 'Application system', 'Application systems', 'Application', 'it', ['lifecycle', 'vendor', 'version', 'hosting', 'criticality', 'endOfLife', 'annualCost']),
  o('module', 'OT_MOD_TYPE', 'Module', 'Modules', 'Application', 'it', ['lifecycle', 'version']),
  o('itFunction', 'OT_IT_FUNC_TYPE', 'IT function', 'IT functions', 'Application', 'it'),
  o('hardware', 'OT_HW_CMP_TYPE', 'Hardware component', 'Hardware components', 'Application', 'neutral', ['lifecycle', 'vendor', 'endOfLife', 'annualCost']),
  o('domain', 'OT_ARCH_ELEMENT', 'Architecture domain', 'Architecture domains', 'Application', 'lane'),

  o('product', 'OT_PERF', 'Product or service', 'Products and services', 'Product', 'product', ['cost']),

  o('objective', 'OT_OBJECTIVE', 'Objective', 'Objectives', 'Strategy', 'goal', ['target', 'actual', 'unit', 'weight', 'validTo']),
  o('successFactor', 'OT_CRIT_FCT', 'Critical success factor', 'Critical success factors', 'Strategy', 'goal'),
  o('kpi', 'OT_KPI', 'Key performance indicator', 'Key performance indicators', 'Strategy', 'goal', ['unit', 'target', 'actual', 'threshold', 'direction', 'weight']),
  o('initiative', 'OT_MEASURE', 'Initiative', 'Initiatives', 'Strategy', 'goal', ['validFrom', 'validTo', 'cost']),
  o('perspective', 'OT_PERSPECTIVE', 'Perspective', 'Perspectives', 'Strategy', 'lane'),
  o('capability', 'OT_CAPABILITY', 'Capability', 'Capabilities', 'Strategy', 'function', ['criticality', 'target', 'actual']),

  o('risk', 'OT_RISK', 'Risk', 'Risks', 'Risk', 'risk', ['likelihood', 'impact', 'riskResponse']),
  o('control', 'OT_CONTROL', 'Control', 'Controls', 'Risk', 'control', ['controlKind', 'controlExecution', 'controlFrequency']),
  o('policy', 'OT_POLICY', 'Policy', 'Policies', 'Risk', 'control', ['validFrom', 'validTo']),
  o('regulation', 'OT_REQUIREMENT', 'Regulation', 'Regulations', 'Risk', 'control', ['validFrom']),
  o('businessRule', 'OT_BUSINESS_RULE', 'Business rule', 'Business rules', 'Risk', 'control'),

  o('stage', 'OT_CUST_JRNY_STAGE', 'Journey stage', 'Journey stages', 'Customer', 'lane'),
  o('touchpoint', 'OT_CUST_TOUCHPT', 'Customer touchpoint', 'Customer touchpoints', 'Customer', 'customer', ['emotion', 'momentOfTruth', 'painPoints']),
  o('channel', 'OT_DISTR_CHNL', 'Channel', 'Channels', 'Customer', 'customer'),

  o('pool', 'OT_BPMN_POOL', 'Pool', 'Pools', 'Structure', 'lane'),
  o('lane', 'OT_BPMN_LANE', 'Lane', 'Lanes', 'Structure', 'lane'),
  o('generic', 'OT_GENERIC', 'Other object', 'Other objects', 'Structure', 'neutral', ['sourceType']),
]

export const objectTypes: ReadonlyMap<string, ObjectType> = new Map(list.map(t => [t.id, t]))
export const objectByApi: ReadonlyMap<string, ObjectType> = new Map([
  ...list.map(t => [t.api, t] as const),
  // Instance and class levels that this method folds into one type.
  ['OT_APPL_SYS', objectTypes.get('application')!], ['OT_APPL_SYS_CLS', objectTypes.get('application')!],
  ['OT_SYS_ORG_UNIT', objectTypes.get('orgUnit')!], ['OT_SYS_ORG_UNIT_TYPE', objectTypes.get('orgUnitType')!],
  ['OT_EMPL_INST', objectTypes.get('person')!], ['OT_MOD', objectTypes.get('module')!], ['OT_KPI_INST', objectTypes.get('kpi')!],
  ['OT_RULEAND', objectTypes.get('rule')!], ['OT_RULEOR', objectTypes.get('rule')!], ['OT_RULEXOR', objectTypes.get('rule')!],
])

export const ORG_TYPES = ['orgUnit', 'role', 'position', 'group', 'person', 'orgUnitType'] as const
export const DATA_TYPES = ['infoCarrier', 'cluster', 'entity', 'term'] as const
