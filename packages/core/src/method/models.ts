import type { RelTag } from './connections.ts'
import type { View } from './objects.ts'

export type LayoutKind = 'flow' | 'tree' | 'network' | 'fixed'
export interface ModelType {
  id: string; api: string; name: string; view: View; description: string
  /** Allowed symbols in palette order. `*` allows all. */
  symbols: string[]
  /** Relationship families allowed between the objects of this model. */
  tags: RelTag[] | '*'
  /** Object types that form the backbone; everything else is a satellite. */
  structural: string[]
  layout: { kind: LayoutKind; dir: 'DOWN' | 'RIGHT' }
  /** Semantic check group. */
  family: 'epc' | 'bpmn' | 'chain' | 'org' | 'tree' | 'fad' | 'data' | 'other' | 'matrix'
}

const orgSymbols = ['orgUnit', 'role', 'position', 'person', 'group']
const infoSymbols = ['document', 'file', 'email', 'phone', 'folder', 'record', 'cluster', 'term']
const riskSymbols = ['risk', 'control', 'policy', 'regulation', 'businessRule']
const epcSymbols = [
  'event', 'function', 'processInterface', 'systemFunction', 'ruleXor', 'ruleAnd', 'ruleOr', ...orgSymbols, 'orgUnitType', 'personExternal', 'location',
  ...infoSymbols, 'application', 'module', 'itFunction', 'hardware', 'product', ...riskSymbols, 'kpi', 'objective', 'knowledge',
]
const satelliteTags: RelTag[] = ['resp', 'data', 'it', 'risk', 'strategy', 'product', 'knowledge', 'note']

const list: ModelType[] = [
  { id: 'vacd', api: 'MT_VAL_ADD_CHN_DGM', name: 'Value-added chain diagram', view: 'Process', family: 'chain', description: 'Process landscape: the main processes and how they build on each other',
    symbols: ['valueChainStart', 'valueChain', 'function', ...orgSymbols, 'application', 'cluster', 'product', 'objective', 'kpi', 'risk'], tags: ['flow', 'hier', ...satelliteTags], structural: ['function'], layout: { kind: 'flow', dir: 'RIGHT' } },
  { id: 'epc', api: 'MT_EEPC', name: 'Event-driven process chain (EPC)', view: 'Process', family: 'epc', description: 'Detailed business process with events, functions, rules and everything they use',
    symbols: epcSymbols, tags: ['flow', ...satelliteTags], structural: ['event', 'function', 'rule'], layout: { kind: 'flow', dir: 'DOWN' } },
  { id: 'epcLanes', api: 'MT_EEPC_COLUMN', name: 'EPC (column display)', view: 'Process', family: 'epc', description: 'EPC with a column for each role, unit or system. The column decides who carries out a function',
    symbols: ['orgLane', 'roleLane', 'systemLane', ...epcSymbols], tags: ['flow', ...satelliteTags], structural: ['event', 'function', 'rule'], layout: { kind: 'flow', dir: 'DOWN' } },
  { id: 'bpmn', api: 'MT_BPMN_COLLABORATION_DIAGRAM', name: 'BPMN 2.0 collaboration diagram', view: 'Process', family: 'bpmn', description: 'Process in the BPMN 2.0 standard, with pools, lanes and message flows',
    symbols: ['bpmnPool', 'bpmnRoleLane', 'bpmnOrgLane', 'bpmnSystemLane', 'bpmnLane', 'bpmnStart', 'bpmnTask', 'bpmnXor', 'bpmnEnd', 'bpmnUserTask', 'bpmnServiceTask', 'bpmnManualTask', 'bpmnSendTask', 'bpmnReceiveTask', 'bpmnScriptTask', 'bpmnRuleTask', 'bpmnCallActivity', 'bpmnSubprocess', 'bpmnSubprocessOpen',
      'bpmnAnd', 'bpmnOr', 'bpmnEventGateway', 'bpmnComplex', 'bpmnStartMessage', 'bpmnStartTimer', 'bpmnStartConditional', 'bpmnStartSignal', 'bpmnIntermediate', 'bpmnCatchMessage', 'bpmnCatchTimer', 'bpmnCatchConditional', 'bpmnCatchSignal', 'bpmnCatchError', 'bpmnCatchEscalation', 'bpmnThrowMessage', 'bpmnThrowSignal', 'bpmnThrowEscalation', 'bpmnLinkCatch', 'bpmnLinkThrow',
      'bpmnEndMessage', 'bpmnEndError', 'bpmnEndSignal', 'bpmnEndEscalation', 'bpmnEndTerminate', 'bpmnData', 'bpmnDataInput', 'bpmnDataOutput', 'bpmnDataStore', 'bpmnAnnotation'],
    tags: ['flow', 'message', 'data', 'note', 'org'], structural: ['event', 'function', 'rule'], layout: { kind: 'flow', dir: 'RIGHT' } },
  { id: 'functionTree', api: 'MT_FUNC_TREE', name: 'Function tree', view: 'Process', family: 'tree', description: 'Breaks a function down into its parts',
    symbols: ['function'], tags: ['hier'], structural: ['function'], layout: { kind: 'tree', dir: 'DOWN' } },
  { id: 'fad', api: 'MT_FUNC_ALLOC_DGM', name: 'Function allocation diagram', view: 'Process', family: 'fad', description: 'Everything one function needs: roles, data, systems, risks. Keeps the process itself readable',
    symbols: ['function', 'event', ...orgSymbols, ...infoSymbols, 'application', 'module', 'itFunction', 'hardware', 'product', ...riskSymbols, 'kpi', 'objective', 'knowledge', 'location'], tags: ['flow', ...satelliteTags], structural: ['function'], layout: { kind: 'network', dir: 'RIGHT' } },

  { id: 'orgChart', api: 'MT_ORG_CHRT', name: 'Organisational chart', view: 'Organisation', family: 'org', description: 'Units, positions, people and roles',
    symbols: ['orgUnit', 'position', 'person', 'role', 'group', 'orgUnitType', 'personExternal', 'location'], tags: ['org'], structural: ['orgUnit', 'position', 'person', 'role', 'group', 'orgUnitType', 'location'], layout: { kind: 'tree', dir: 'DOWN' } },

  { id: 'dataModel', api: 'MT_EERM', name: 'Data model (eERM)', view: 'Data', family: 'data', description: 'Entity types, their relationships and attributes',
    symbols: ['entity', 'erRelationship', 'erAttribute', 'cluster'], tags: ['erm', 'data'], structural: ['entity', 'erRelationship', 'cluster'], layout: { kind: 'network', dir: 'RIGHT' } },
  { id: 'terms', api: 'MT_TECH_TRM_MDL', name: 'Technical terms model', view: 'Data', family: 'data', description: 'Shared business vocabulary and how the terms relate',
    symbols: ['term', 'cluster', 'entity', 'document'], tags: ['term', 'data'], structural: ['term', 'cluster', 'entity', 'infoCarrier'], layout: { kind: 'network', dir: 'RIGHT' } },
  { id: 'infoCarriers', api: 'MT_INFO_CARR_DGM', name: 'Information carrier diagram', view: 'Data', family: 'data', description: 'Documents and files, and the information they carry',
    symbols: ['document', 'file', 'email', 'folder', 'record', 'phone', 'cluster', 'term'], tags: ['data', 'term'], structural: ['infoCarrier', 'cluster', 'term'], layout: { kind: 'network', dir: 'RIGHT' } },
  { id: 'knowledgeMap', api: 'MT_KNWLDG_STRCT_DGM', name: 'Knowledge structure diagram', view: 'Data', family: 'other', description: 'Knowledge categories, and who or what holds them',
    symbols: ['knowledge', 'document', 'file', ...orgSymbols], tags: ['knowledge', 'org', 'data'], structural: ['knowledge'], layout: { kind: 'tree', dir: 'DOWN' } },

  { id: 'applications', api: 'MT_APPL_SYS_TYPE_DGM', name: 'Application system diagram', view: 'Application', family: 'other', description: 'Structure of an application: modules, IT functions, data and infrastructure',
    symbols: ['application', 'module', 'itFunction', 'hardware', 'location', 'cluster', 'entity', ...orgSymbols], tags: ['it', 'data', 'org'], structural: ['application', 'module', 'itFunction', 'hardware'], layout: { kind: 'network', dir: 'RIGHT' } },
  { id: 'itLandscape', api: 'MT_IT_LANDSCAPE', name: 'IT landscape', view: 'Application', family: 'other', description: 'Applications by domain and the data flowing between them',
    symbols: ['domain', 'application', 'hardware', 'location', 'capability', 'cluster', ...orgSymbols], tags: ['it', 'capability', 'org', 'data'], structural: ['application', 'hardware', 'capability'], layout: { kind: 'network', dir: 'RIGHT' } },

  { id: 'objectives', api: 'MT_OBJCTV_DGM', name: 'Objective diagram', view: 'Strategy', family: 'other', description: 'Objectives, success factors and what contributes to them',
    symbols: ['objective', 'successFactor', 'initiative', 'kpi', 'function', 'product', 'capability', 'risk', ...orgSymbols], tags: ['strategy', 'risk'], structural: ['objective', 'successFactor'], layout: { kind: 'tree', dir: 'DOWN' } },
  { id: 'strategyMap', api: 'MT_BSC_CSE_AND_EFF_DGM', name: 'Strategy map (balanced scorecard)', view: 'Strategy', family: 'other', description: 'Cause-and-effect chain of objectives across scorecard perspectives',
    symbols: ['perspective', 'objective', 'kpi', 'initiative', 'successFactor', 'risk', ...orgSymbols], tags: ['strategy', 'risk'], structural: ['objective'], layout: { kind: 'flow', dir: 'RIGHT' } },
  { id: 'kpiTree', api: 'MT_KPI_ALLOC_DGM', name: 'KPI allocation diagram', view: 'Strategy', family: 'other', description: 'Indicators, what they measure and who owns them',
    symbols: ['kpi', 'objective', 'function', 'successFactor', 'capability', ...orgSymbols], tags: ['strategy'], structural: ['kpi', 'objective'], layout: { kind: 'network', dir: 'RIGHT' } },
  { id: 'capabilityMap', api: 'MT_CAPABILITY_MAP', name: 'Capability map', view: 'Strategy', family: 'other', description: 'What the organisation can do, and which systems enable it',
    symbols: ['capabilityGroup', 'capability', 'application', 'function', 'kpi', 'objective', ...orgSymbols], tags: ['capability', 'strategy'], structural: ['capability'], layout: { kind: 'tree', dir: 'DOWN' } },

  { id: 'riskControl', api: 'MT_BUSY_CONTR_DGM', name: 'Business controls diagram', view: 'Risk', family: 'other', description: 'Risks, the controls that reduce them, owners and regulations',
    symbols: ['risk', 'control', 'policy', 'regulation', 'businessRule', 'function', 'application', 'objective', 'document', ...orgSymbols], tags: ['risk', 'resp', 'it', 'data', 'strategy'], structural: ['risk', 'control', 'function', 'regulation', 'policy'], layout: { kind: 'network', dir: 'RIGHT' } },

  { id: 'journey', api: 'MT_CUST_JRNY_MAP', name: 'Customer journey map', view: 'Customer', family: 'other', description: 'Touchpoints along the stages of a customer journey, with feelings and channels',
    symbols: ['stage', 'touchpoint', 'channel', 'function', 'application', 'risk', 'initiative', 'kpi', ...orgSymbols], tags: ['cx', 'risk', 'strategy'], structural: ['touchpoint'], layout: { kind: 'flow', dir: 'RIGHT' } },
  { id: 'productTree', api: 'MT_PERF_TREE', name: 'Product/service tree', view: 'Product', family: 'tree', description: 'Products and services and what they consist of',
    symbols: ['product', 'function', ...orgSymbols], tags: ['product', 'it'], structural: ['product'], layout: { kind: 'tree', dir: 'DOWN' } },

  { id: 'matrix', api: 'MT_MATRIX_MODEL', name: 'Matrix model', view: 'Structure', family: 'matrix', description: 'Relationships between two sets of objects, edited as a table', symbols: [], tags: '*', structural: [], layout: { kind: 'fixed', dir: 'RIGHT' } },
  { id: 'general', api: 'MT_GENERAL', name: 'General diagram', view: 'Structure', family: 'other', description: 'No restrictions. Useful for sketches and for imported models without an equivalent type', symbols: ['*'], tags: '*', structural: [], layout: { kind: 'network', dir: 'RIGHT' } },
]

export const modelTypes: ReadonlyMap<string, ModelType> = new Map(list.map(m => [m.id, m]))
export const modelByApi: ReadonlyMap<string, ModelType> = new Map([
  ...list.map(m => [m.api, m] as const),
  ['MT_EEPC_ROW', modelTypes.get('epcLanes')!], ['MT_BPMN_PROCESS_DIAGRAM', modelTypes.get('bpmn')!],
  ['MT_ENTERPRISE_BPMN_COLLABORATION', modelTypes.get('bpmn')!], ['MT_ENTERPRISE_BPMN_PROCESS', modelTypes.get('bpmn')!],
  ['MT_ERM', modelTypes.get('dataModel')!],
])

/** Model types that may detail an object of the given type. The first is suggested. */
export const assignable: Record<string, string[]> = {
  function: ['epc', 'bpmn', 'fad', 'epcLanes', 'vacd', 'functionTree', 'riskControl', 'journey'],
  event: ['epc', 'bpmn'], pool: ['bpmn'], lane: ['orgChart'],
  orgUnit: ['orgChart', 'functionTree'], orgUnitType: ['orgChart'], position: ['orgChart'], role: ['orgChart', 'knowledgeMap'], person: ['orgChart'], group: ['orgChart'], location: ['orgChart', 'itLandscape'],
  application: ['applications', 'itLandscape', 'dataModel', 'epc'], module: ['applications'], itFunction: ['epc', 'bpmn'], hardware: ['applications'], domain: ['itLandscape'],
  cluster: ['dataModel', 'terms', 'infoCarriers'], entity: ['dataModel'], erRelationship: ['dataModel'], infoCarrier: ['infoCarriers', 'terms'], term: ['terms'], knowledge: ['knowledgeMap'],
  objective: ['objectives', 'strategyMap', 'kpiTree'], successFactor: ['objectives'], kpi: ['kpiTree'], initiative: ['objectives', 'epc'], perspective: ['objectives'], capability: ['capabilityMap', 'vacd', 'epc'],
  risk: ['riskControl'], control: ['riskControl', 'epc', 'bpmn'], policy: ['riskControl', 'epc'], regulation: ['riskControl'], businessRule: ['epc'],
  stage: ['journey'], touchpoint: ['epc', 'bpmn', 'journey'], channel: ['journey'], product: ['productTree', 'vacd'], generic: ['general'],
}
