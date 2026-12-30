import type { ShapeName, IconName } from '../geometry/shapes.ts'
import { objectTypes, type ColorFamily } from './objects.ts'

export interface SymbolDef {
  id: string
  /** Symbol name in AML files. */
  api: string
  /** Object type this symbol depicts. */
  type: string
  name: string
  shape: ShapeName
  w: number; h: number
  icon?: IconName
  color: ColorFamily
  /** Name is drawn below the symbol instead of inside. */
  labelBelow?: boolean
  /** Other occurrences can be placed inside. */
  container?: 'row' | 'column' | 'box'
}

type Extra = Partial<Pick<SymbolDef, 'icon' | 'color' | 'labelBelow' | 'container'>>
const s = (id: string, api: string, type: string, name: string, shape: ShapeName, w: number, h: number, extra: Extra = {}): SymbolDef =>
  ({ id, api, type, name, shape, w, h, color: objectTypes.get(type)!.color, ...extra })

const below = { labelBelow: true } as const
const list: SymbolDef[] = [
  // Process flow
  s('function', 'ST_FUNC', 'function', 'Function', 'roundRect', 150, 64),
  s('processInterface', 'ST_PRCS_IF', 'function', 'Process interface', 'interface', 150, 64),
  s('systemFunction', 'ST_SYS_FUNC_ACT', 'function', 'System function', 'roundRect', 150, 64, { icon: 'gear' }),
  s('valueChain', 'ST_VAL_ADD_CHN_SML_2', 'function', 'Value-added chain', 'chevron', 180, 70),
  s('valueChainStart', 'ST_VAL_ADD_CHN_SML_1', 'function', 'Value-added chain start', 'chevronStart', 180, 70),
  s('event', 'ST_EV', 'event', 'Event', 'hexagon', 150, 56),
  s('ruleXor', 'ST_OPR_XOR_1', 'rule', 'XOR rule', 'opXor', 34, 34),
  s('ruleAnd', 'ST_OPR_AND_1', 'rule', 'AND rule', 'opAnd', 34, 34),
  s('ruleOr', 'ST_OPR_OR_1', 'rule', 'OR rule', 'opOr', 34, 34),

  // Organisation
  s('orgUnit', 'ST_ORG_UNIT_1', 'orgUnit', 'Organisational unit', 'orgEllipse', 150, 60),
  s('orgUnitType', 'ST_ORG_UNIT_TYPE_1', 'orgUnitType', 'Organisational unit type', 'orgEllipseDouble', 150, 60),
  s('position', 'ST_POS', 'position', 'Position', 'barRect', 150, 50, { icon: 'user' }),
  s('role', 'ST_EMPL_TYPE', 'role', 'Role', 'pill', 150, 50, { icon: 'users' }),
  s('person', 'ST_PERS_INT', 'person', 'Person', 'rect', 140, 46, { icon: 'user' }),
  s('personExternal', 'ST_PERS_EXT', 'person', 'External person', 'rect', 140, 46, { icon: 'userOut' }),
  s('group', 'ST_GRP', 'group', 'Group', 'pill', 150, 50, { icon: 'team' }),
  s('location', 'ST_LOC', 'location', 'Location', 'roundRect', 140, 48, { icon: 'pin' }),

  // Information
  s('document', 'ST_DOC', 'infoCarrier', 'Document', 'document', 130, 60),
  s('file', 'ST_FILE', 'infoCarrier', 'File', 'cylinder', 130, 62),
  s('email', 'ST_EMAIL', 'infoCarrier', 'E-mail', 'rect', 130, 48, { icon: 'mail' }),
  s('phone', 'ST_PHONE', 'infoCarrier', 'Telephone', 'rect', 130, 48, { icon: 'phone' }),
  s('folder', 'ST_FOLDER', 'infoCarrier', 'Folder', 'folder', 130, 58),
  s('record', 'ST_LOG_BOOK', 'infoCarrier', 'Record or list', 'rect', 130, 48, { icon: 'list' }),
  s('cluster', 'ST_CLST', 'cluster', 'Business object', 'doubleRect', 140, 52),
  s('entity', 'ST_ENT_TYPE', 'entity', 'Entity type', 'rect', 140, 54),
  s('erRelationship', 'ST_RELSHP_TYPE', 'erRelationship', 'Relationship type', 'diamondWide', 130, 72),
  s('erAttribute', 'ST_ERM_ATTR', 'erAttribute', 'ERM attribute', 'ellipse', 120, 42),
  s('term', 'ST_TECH_TRM', 'term', 'Technical term', 'card', 140, 54),
  s('knowledge', 'ST_KNWLDG_CAT_1', 'knowledge', 'Knowledge category', 'roundRect', 140, 50, { icon: 'book' }),

  // Applications
  s('application', 'ST_APPL_SYS_TYPE', 'application', 'Application system', 'barRect', 150, 54, { icon: 'app' }),
  s('module', 'ST_MOD_TYPE', 'module', 'Module', 'rect', 140, 50, { icon: 'module' }),
  s('itFunction', 'ST_IT_FUNC_TYPE', 'itFunction', 'IT function', 'roundRect', 140, 50, { icon: 'gear' }),
  s('hardware', 'ST_HW_CMP_TYPE', 'hardware', 'Hardware component', 'rect', 140, 50, { icon: 'server' }),
  s('domain', 'ST_ARCH_ELEMENT', 'domain', 'Architecture domain', 'box', 420, 240, { container: 'box' }),

  s('product', 'ST_PERFORM', 'product', 'Product or service', 'rect', 140, 54, { icon: 'box' }),

  // Strategy
  s('objective', 'ST_OBJCTV', 'objective', 'Objective', 'roundRect', 150, 58, { icon: 'target' }),
  s('successFactor', 'ST_CRIT_FCT', 'successFactor', 'Critical success factor', 'roundRect', 150, 54, { icon: 'star' }),
  s('kpi', 'ST_KPI', 'kpi', 'Key performance indicator', 'roundRect', 150, 54, { icon: 'gauge' }),
  s('initiative', 'ST_MEASURE', 'initiative', 'Initiative', 'roundRect', 150, 54, { icon: 'flag' }),
  s('perspective', 'ST_PERSPECTIVE', 'perspective', 'Perspective', 'laneRow', 900, 160, { container: 'row' }),
  s('capability', 'ST_CAPABILITY', 'capability', 'Capability', 'roundRect', 160, 60, { icon: 'blocks' }),
  s('capabilityGroup', 'ST_CAPABILITY_GRP', 'capability', 'Capability area', 'box', 420, 220, { container: 'box' }),

  // Risk and compliance
  s('risk', 'ST_RISK_1', 'risk', 'Risk', 'octagon', 140, 56, { icon: 'warning' }),
  s('control', 'ST_CONTR', 'control', 'Control', 'roundRect', 140, 50, { icon: 'shield' }),
  s('policy', 'ST_POLICY', 'policy', 'Policy', 'document', 130, 58, { icon: 'scale' }),
  s('regulation', 'ST_REQUIREMENT', 'regulation', 'Regulation', 'document', 130, 58, { icon: 'law' }),
  s('businessRule', 'ST_BUSINESS_RULE', 'businessRule', 'Business rule', 'rect', 140, 50, { icon: 'table' }),

  // Customer experience
  s('stage', 'ST_CUST_JRNY_STAGE', 'stage', 'Journey stage', 'laneColumn', 240, 560, { container: 'column' }),
  s('touchpoint', 'ST_CUST_TOUCHPT', 'touchpoint', 'Customer touchpoint', 'roundRect', 160, 62, { icon: 'smile' }),
  s('channel', 'ST_DISTR_CHNL', 'channel', 'Channel', 'pill', 140, 46, { icon: 'send' }),

  // Lanes built from repository objects
  s('orgLane', 'ST_ORG_UNIT_LANE', 'orgUnit', 'Organisational unit lane', 'laneColumn', 260, 640, { container: 'column', color: 'lane' }),
  s('roleLane', 'ST_ROLE_LANE', 'role', 'Role lane', 'laneColumn', 260, 640, { container: 'column', color: 'lane' }),
  s('systemLane', 'ST_APPL_SYS_LANE', 'application', 'System lane', 'laneColumn', 260, 640, { container: 'column', color: 'lane' }),

  // BPMN 2.0
  s('bpmnPool', 'ST_BPMN_POOL_1', 'pool', 'Pool', 'poolRow', 900, 240, { container: 'row' }),
  s('bpmnLane', 'ST_BPMN_LANE_1', 'lane', 'Lane', 'laneRow', 870, 140, { container: 'row' }),
  s('bpmnOrgLane', 'ST_BPMN_ORG_UNIT_LANE', 'orgUnit', 'Organisational unit lane', 'laneRow', 870, 140, { container: 'row', color: 'lane' }),
  s('bpmnRoleLane', 'ST_BPMN_ROLE_LANE', 'role', 'Role lane', 'laneRow', 870, 140, { container: 'row', color: 'lane' }),
  s('bpmnSystemLane', 'ST_BPMN_APPL_SYS_LANE', 'application', 'System lane', 'laneRow', 870, 140, { container: 'row', color: 'lane' }),

  s('bpmnTask', 'ST_BPMN_TASK', 'function', 'Task', 'roundRect', 120, 70),
  s('bpmnUserTask', 'ST_USER_TASK', 'function', 'User task', 'roundRect', 120, 70, { icon: 'user' }),
  s('bpmnServiceTask', 'ST_BPMN_SERVICE_TASK', 'function', 'Service task', 'roundRect', 120, 70, { icon: 'gear' }),
  s('bpmnManualTask', 'ST_MANUAL_TASK', 'function', 'Manual task', 'roundRect', 120, 70, { icon: 'hand' }),
  s('bpmnSendTask', 'ST_SEND_TASK', 'function', 'Send task', 'roundRect', 120, 70, { icon: 'mailSolid' }),
  s('bpmnReceiveTask', 'ST_RECEIVE_TASK', 'function', 'Receive task', 'roundRect', 120, 70, { icon: 'mail' }),
  s('bpmnScriptTask', 'ST_SCRIPT_TASK', 'function', 'Script task', 'roundRect', 120, 70, { icon: 'script' }),
  s('bpmnRuleTask', 'ST_BUSINESS_RULE_TASK', 'function', 'Business rule task', 'roundRect', 120, 70, { icon: 'table' }),
  s('bpmnCallActivity', 'ST_BPMN_CALL_ACTIVITY', 'function', 'Call activity', 'taskThick', 120, 70),
  s('bpmnSubprocess', 'ST_BPMN_SUB_PROCESS_COLLAPSED', 'function', 'Subprocess (collapsed)', 'taskPlus', 120, 70),
  s('bpmnSubprocessOpen', 'ST_BPMN_SUBPROCESS', 'function', 'Subprocess (expanded)', 'box', 380, 200, { container: 'box' }),

  s('bpmnStart', 'ST_BPMN_START_EVENT', 'event', 'Start event', 'circleThin', 36, 36, below),
  s('bpmnStartMessage', 'ST_BPMN_MESSAGE_START_EVENT', 'event', 'Message start event', 'circleThin', 36, 36, { ...below, icon: 'mail' }),
  s('bpmnStartTimer', 'ST_BPMN_TIMER_START_EVENT', 'event', 'Timer start event', 'circleThin', 36, 36, { ...below, icon: 'clock' }),
  s('bpmnStartConditional', 'ST_BPMN_RULE_START_EVENT', 'event', 'Conditional start event', 'circleThin', 36, 36, { ...below, icon: 'list' }),
  s('bpmnStartSignal', 'ST_BPMN_SIGNAL_START_EVENT', 'event', 'Signal start event', 'circleThin', 36, 36, { ...below, icon: 'signal' }),
  s('bpmnIntermediate', 'ST_BPMN_INTERMEDIATE_EVENT', 'event', 'Intermediate event', 'circleDouble', 36, 36, below),
  s('bpmnCatchMessage', 'ST_BPMN_MESSAGE_INTERMEDIATE_CATCH', 'event', 'Message catch event', 'circleDouble', 36, 36, { ...below, icon: 'mail' }),
  s('bpmnCatchTimer', 'ST_BPMN_TIMER_INTERMEDIATE_EVENT', 'event', 'Timer catch event', 'circleDouble', 36, 36, { ...below, icon: 'clock' }),
  s('bpmnCatchConditional', 'ST_BPMN_RULE_INTERMEDIATE_EVENT', 'event', 'Conditional catch event', 'circleDouble', 36, 36, { ...below, icon: 'list' }),
  s('bpmnCatchSignal', 'ST_BPMN_SIGNAL_INTERMEDIATE_EVENT', 'event', 'Signal catch event', 'circleDouble', 36, 36, { ...below, icon: 'signal' }),
  s('bpmnCatchError', 'ST_BPMN_ERROR_INTERMEDIATE_EVENT', 'event', 'Error boundary event', 'circleDouble', 36, 36, { ...below, icon: 'error' }),
  s('bpmnCatchEscalation', 'ST_BPMN_ESCALATION_INTERMEDIATE_CATCH', 'event', 'Escalation boundary event', 'circleDouble', 36, 36, { ...below, icon: 'escalation' }),
  s('bpmnThrowMessage', 'ST_BPMN_MESSAGE_INTERMEDIATE_THROW', 'event', 'Message throw event', 'circleDouble', 36, 36, { ...below, icon: 'mailSolid' }),
  s('bpmnThrowSignal', 'ST_BPMN_SIGNAL_INTERMEDIATE_THROW', 'event', 'Signal throw event', 'circleDouble', 36, 36, { ...below, icon: 'signalSolid' }),
  s('bpmnThrowEscalation', 'ST_BPMN_ESCALATION_INTERMEDIATE_THROW', 'event', 'Escalation throw event', 'circleDouble', 36, 36, { ...below, icon: 'escalationSolid' }),
  s('bpmnLinkCatch', 'ST_BPMN_LINK_INTERMEDIATE_CATCH', 'event', 'Link catch event', 'circleDouble', 36, 36, { ...below, icon: 'link' }),
  s('bpmnLinkThrow', 'ST_BPMN_LINK_INTERMEDIATE_THROW', 'event', 'Link throw event', 'circleDouble', 36, 36, { ...below, icon: 'linkSolid' }),
  s('bpmnEnd', 'ST_BPMN_END_EVENT', 'event', 'End event', 'circleThick', 36, 36, below),
  s('bpmnEndMessage', 'ST_BPMN_MESSAGE_END_EVENT', 'event', 'Message end event', 'circleThick', 36, 36, { ...below, icon: 'mailSolid' }),
  s('bpmnEndError', 'ST_BPMN_ERROR_END_EVENT', 'event', 'Error end event', 'circleThick', 36, 36, { ...below, icon: 'errorSolid' }),
  s('bpmnEndSignal', 'ST_BPMN_SIGNAL_END_EVENT', 'event', 'Signal end event', 'circleThick', 36, 36, { ...below, icon: 'signalSolid' }),
  s('bpmnEndEscalation', 'ST_BPMN_ESCALATION_END', 'event', 'Escalation end event', 'circleThick', 36, 36, { ...below, icon: 'escalationSolid' }),
  s('bpmnEndTerminate', 'ST_BPMN_TERMINATE_END_EVENT', 'event', 'Terminate end event', 'circleThick', 36, 36, { ...below, icon: 'terminate' }),

  s('bpmnXor', 'ST_BPMN_RULE_XOR_3', 'rule', 'Exclusive gateway', 'gwXor', 46, 46, below),
  s('bpmnAnd', 'ST_BPMN_RULE_AND_1', 'rule', 'Parallel gateway', 'gwAnd', 46, 46, below),
  s('bpmnOr', 'ST_BPMN_RULE_OR_1', 'rule', 'Inclusive gateway', 'gwOr', 46, 46, below),
  s('bpmnEventGateway', 'ST_BPMN_RULE_XOR_4', 'rule', 'Event-based gateway', 'gwEvent', 46, 46, below),
  s('bpmnComplex', 'ST_BPMN_RULE_COMPLEX_1', 'rule', 'Complex gateway', 'gwComplex', 46, 46, below),

  s('bpmnData', 'ST_BPMN_DATA_OBJECT', 'cluster', 'Data object', 'page', 40, 52, below),
  s('bpmnDataInput', 'ST_BPMN_DATA_INPUT', 'cluster', 'Data input', 'page', 40, 52, { ...below, icon: 'arrowIn' }),
  s('bpmnDataOutput', 'ST_BPMN_DATA_OUTPUT', 'cluster', 'Data output', 'page', 40, 52, { ...below, icon: 'arrowOut' }),
  s('bpmnDataStore', 'ST_BPMN_DATA_STORE', 'cluster', 'Data store', 'cylinder', 54, 48, below),
  s('bpmnAnnotation', 'ST_BPMN_ANNOTATION_1', 'annotation', 'Text annotation', 'annotation', 140, 50),

  s('generic', 'ST_GENERIC', 'generic', 'Other object', 'rect', 140, 50, { icon: 'dots' }),
]

export const symbols: ReadonlyMap<string, SymbolDef> = new Map(list.map(x => [x.id, x]))
for (const x of list) objectTypes.get(x.type)!.symbols.push(x.id)

const apiAliases: [string, string][] = [
  ['ST_OPR_XOR_2', 'ruleXor'], ['ST_OPR_XOR_3', 'ruleXor'], ['ST_XOR', 'ruleXor'],
  ['ST_OPR_AND_2', 'ruleAnd'], ['ST_OPR_AND_3', 'ruleAnd'], ['ST_AND', 'ruleAnd'],
  ['ST_OPR_OR_2', 'ruleOr'], ['ST_OPR_OR_3', 'ruleOr'], ['ST_OR', 'ruleOr'],
  ['ST_ORG_UNIT_2', 'orgUnit'], ['ST_BPMN_RULE_1', 'bpmnXor'], ['ST_BPMN_SUB_PROCESS', 'bpmnSubprocessOpen'],
]
export const symbolByApi: ReadonlyMap<string, SymbolDef> = new Map([
  ...list.map(x => [x.api, x] as const), ...apiAliases.map(([a, id]) => [a, symbols.get(id)!] as const),
])

export const symbolOf = (id: string): SymbolDef => symbols.get(id) ?? symbols.get('generic')!
export const defaultSymbol = (type: string): string => objectTypes.get(type)?.symbols[0] ?? 'generic'

export type RuleKind = 'and' | 'or' | 'xor'
/** Logic of a rule or gateway symbol. Event-based gateways behave like XOR, complex ones like OR. */
export function ruleKind(symbolId: string): RuleKind {
  if (symbolId === 'ruleAnd' || symbolId === 'bpmnAnd') return 'and'
  if (symbolId === 'ruleOr' || symbolId === 'bpmnOr' || symbolId === 'bpmnComplex') return 'or'
  return 'xor'
}
export const isStartSymbol = (id: string) => id.startsWith('bpmnStart')
export const isEndSymbol = (id: string) => id.startsWith('bpmnEnd')
export const isCatchSymbol = (id: string) => id.startsWith('bpmnCatch') || id === 'bpmnIntermediate'
