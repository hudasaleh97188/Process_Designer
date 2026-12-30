export type AttrType = 'text' | 'longtext' | 'number' | 'percent' | 'money' | 'duration' | 'bool' | 'date' | 'enum' | 'link'
export type AttrGroup = 'General' | 'Governance' | 'Time and cost' | 'Organisation' | 'Application' | 'Data' | 'Risk and control' | 'Performance' | 'Customer experience' | 'BPMN'

export interface AttributeType {
  id: string
  /** Name used in AML files. */
  api: string
  name: string
  type: AttrType
  group: AttrGroup
  /** Value differs by language. */
  localized?: boolean
  values?: { id: string; name: string }[]
  help?: string
}

const v = (...names: string[]) => names.map(name => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name }))
const scale = (...names: string[]) => names.map((name, i) => ({ id: String(i + 1), name: `${i + 1} · ${name}` }))

const defs: AttributeType[] = [
  { id: 'name', api: 'AT_NAME', name: 'Name', type: 'text', group: 'General', localized: true },
  { id: 'fullName', api: 'AT_NAME_FULL', name: 'Full name', type: 'text', group: 'General', localized: true },
  { id: 'identifier', api: 'AT_ID', name: 'Identifier', type: 'text', group: 'General' },
  { id: 'description', api: 'AT_DESC', name: 'Description', type: 'longtext', group: 'General', localized: true },
  { id: 'remark', api: 'AT_REM', name: 'Remark', type: 'longtext', group: 'General', localized: true },
  { id: 'synonyms', api: 'AT_SYNONYMS', name: 'Synonyms', type: 'text', group: 'General', localized: true },
  { id: 'link', api: 'AT_EXT_1', name: 'Link', type: 'link', group: 'General', help: 'Web address of a document or page' },
  { id: 'link2', api: 'AT_EXT_2', name: 'Second link', type: 'link', group: 'General' },

  { id: 'owner', api: 'AT_PERS_RESP', name: 'Person responsible', type: 'text', group: 'Governance' },
  { id: 'author', api: 'AT_AUTH', name: 'Author', type: 'text', group: 'Governance' },
  { id: 'validFrom', api: 'AT_VALID_FROM', name: 'Valid from', type: 'date', group: 'Governance' },
  { id: 'validTo', api: 'AT_VALID_UNTIL', name: 'Valid until', type: 'date', group: 'Governance' },
  { id: 'reviewDate', api: 'AT_REVIEW_DATE', name: 'Next review', type: 'date', group: 'Governance' },
  { id: 'reference', api: 'AT_REF_NUM_1', name: 'Reference number', type: 'text', group: 'Governance' },

  { id: 'timeAvg', api: 'AT_TIME_AVG_PRCS', name: 'Average processing time', type: 'duration', group: 'Time and cost' },
  { id: 'timeMin', api: 'AT_TIME_MIN_PRCS', name: 'Minimum processing time', type: 'duration', group: 'Time and cost' },
  { id: 'timeMax', api: 'AT_TIME_MAX_PRCS', name: 'Maximum processing time', type: 'duration', group: 'Time and cost' },
  { id: 'waitAvg', api: 'AT_TIME_AVG_WAIT', name: 'Average waiting time', type: 'duration', group: 'Time and cost', help: 'Fixed delay before work can start, such as drying or approval time' },
  { id: 'cost', api: 'AT_COST_TOT', name: 'Cost per execution', type: 'money', group: 'Time and cost' },
  { id: 'frequency', api: 'AT_FRQ_DAILY', name: 'Frequency per day', type: 'number', group: 'Time and cost', help: 'How often the process is started per working day' },
  { id: 'probability', api: 'AT_PROB', name: 'Probability', type: 'percent', group: 'Time and cost', help: 'Share of cases that take this branch' },
  { id: 'automation', api: 'AT_AUTOMATION_LEVEL', name: 'Degree of automation', type: 'enum', group: 'Time and cost', values: v('Manual', 'System-supported', 'Fully automated') },

  { id: 'headcount', api: 'AT_NUM_OF_EMPL', name: 'Number of employees', type: 'number', group: 'Organisation' },
  { id: 'costRate', api: 'AT_COST_RATE', name: 'Cost rate per hour', type: 'money', group: 'Organisation' },
  { id: 'email', api: 'AT_EMAIL_ADDR', name: 'E-mail', type: 'text', group: 'Organisation' },
  { id: 'phone', api: 'AT_PHONE_NUM', name: 'Telephone', type: 'text', group: 'Organisation' },

  { id: 'lifecycle', api: 'AT_LIFECYCLE_STATUS', name: 'Lifecycle status', type: 'enum', group: 'Application', values: v('Planned', 'In rollout', 'Active', 'Phase-out', 'Retired') },
  { id: 'vendor', api: 'AT_VENDOR', name: 'Vendor', type: 'text', group: 'Application' },
  { id: 'version', api: 'AT_VERSION', name: 'Version', type: 'text', group: 'Application' },
  { id: 'hosting', api: 'AT_HOSTING', name: 'Hosting', type: 'enum', group: 'Application', values: v('On-premises', 'Private cloud', 'Public cloud', 'SaaS') },
  { id: 'criticality', api: 'AT_CRITICALITY', name: 'Business criticality', type: 'enum', group: 'Application', values: v('Low', 'Medium', 'High', 'Mission critical') },
  { id: 'endOfLife', api: 'AT_END_OF_LIFE', name: 'End of support', type: 'date', group: 'Application' },
  { id: 'annualCost', api: 'AT_ANNUAL_COST', name: 'Annual cost', type: 'money', group: 'Application' },

  { id: 'confidentiality', api: 'AT_CONFIDENTIALITY', name: 'Confidentiality', type: 'enum', group: 'Data', values: v('Public', 'Internal', 'Confidential', 'Strictly confidential') },
  { id: 'personalData', api: 'AT_PERSONAL_DATA', name: 'Contains personal data', type: 'bool', group: 'Data' },
  { id: 'retention', api: 'AT_RETENTION', name: 'Retention period', type: 'text', group: 'Data' },
  { id: 'keyAttribute', api: 'AT_KEY', name: 'Key attribute', type: 'bool', group: 'Data' },
  { id: 'dataType', api: 'AT_DATA_TYPE', name: 'Data type', type: 'text', group: 'Data' },
  { id: 'cardinality', api: 'AT_COMPL_FUNCT', name: 'Cardinality', type: 'enum', group: 'Data', values: [{ id: '1', name: '1' }, { id: 'c', name: '0..1' }, { id: 'n', name: '1..n' }, { id: 'cn', name: '0..n' }] },

  { id: 'likelihood', api: 'AT_RISK_LIKELIHOOD', name: 'Likelihood', type: 'enum', group: 'Risk and control', values: scale('Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain') },
  { id: 'impact', api: 'AT_RISK_IMPACT', name: 'Impact', type: 'enum', group: 'Risk and control', values: scale('Insignificant', 'Minor', 'Moderate', 'Major', 'Severe') },
  { id: 'riskResponse', api: 'AT_RISK_RESPONSE', name: 'Risk response', type: 'enum', group: 'Risk and control', values: v('Accept', 'Reduce', 'Transfer', 'Avoid') },
  { id: 'controlFrequency', api: 'AT_CTRL_FREQUENCY', name: 'Control frequency', type: 'enum', group: 'Risk and control', values: v('Every execution', 'Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly') },
  { id: 'controlKind', api: 'AT_CTRL_EFFECT', name: 'Effect of control', type: 'enum', group: 'Risk and control', values: v('Preventive', 'Detective', 'Corrective') },
  { id: 'controlExecution', api: 'AT_CTRL_EXECUTION', name: 'Control execution', type: 'enum', group: 'Risk and control', values: v('Manual', 'IT-dependent', 'Automated') },

  { id: 'unit', api: 'AT_KPI_UNIT', name: 'Unit', type: 'text', group: 'Performance' },
  { id: 'target', api: 'AT_KPI_TARGET', name: 'Target value', type: 'number', group: 'Performance' },
  { id: 'actual', api: 'AT_KPI_ACTUAL', name: 'Actual value', type: 'number', group: 'Performance' },
  { id: 'threshold', api: 'AT_KPI_WARN', name: 'Warning threshold', type: 'number', group: 'Performance' },
  { id: 'direction', api: 'AT_KPI_DIRECTION', name: 'Better when', type: 'enum', group: 'Performance', values: v('Higher', 'Lower') },
  { id: 'weight', api: 'AT_WEIGHT', name: 'Weight', type: 'percent', group: 'Performance' },

  { id: 'emotion', api: 'AT_CUST_FEELING', name: 'Customer feeling', type: 'enum', group: 'Customer experience', values: scale('Very negative', 'Negative', 'Neutral', 'Positive', 'Very positive') },
  { id: 'momentOfTruth', api: 'AT_MOMENT_OF_TRUTH', name: 'Moment of truth', type: 'bool', group: 'Customer experience' },
  { id: 'painPoints', api: 'AT_PAIN_POINTS', name: 'Pain points', type: 'longtext', group: 'Customer experience', localized: true },

  { id: 'condition', api: 'AT_BPMN_SEQ_FLOW_CONDITION', name: 'Condition', type: 'text', group: 'BPMN' },
  { id: 'loop', api: 'AT_BPMN_LOOP_TYPE_2', name: 'Loop type', type: 'enum', group: 'BPMN', values: v('None', 'Standard loop', 'Parallel multi-instance', 'Sequential multi-instance') },
  { id: 'timer', api: 'AT_BPMN_TIMECYCLE', name: 'Timer definition', type: 'text', group: 'BPMN', help: 'ISO 8601, for example PT4H or R/P1D' },

  { id: 'sourceType', api: 'AT_SOURCE_TYPE', name: 'Original type', type: 'text', group: 'General', help: 'Method type in the imported file when it has no equivalent here' },
]

export const attributeTypes: ReadonlyMap<string, AttributeType> = new Map(defs.map(a => [a.id, a]))
export const attributeByApi: ReadonlyMap<string, AttributeType> = new Map(defs.map(a => [a.api, a]))
export const attributeGroups: AttrGroup[] = ['General', 'Governance', 'Time and cost', 'Organisation', 'Application', 'Data', 'Risk and control', 'Performance', 'Customer experience', 'BPMN']

export const commonObjectAttrs = ['name', 'description', 'identifier', 'fullName', 'remark', 'synonyms', 'link', 'link2', 'owner', 'reference']
export const modelAttrs = ['name', 'description', 'identifier', 'owner', 'author', 'validFrom', 'validTo', 'reviewDate', 'reference', 'frequency', 'remark', 'link', 'link2', 'sourceType']
export const groupAttrs = ['name', 'description', 'identifier', 'owner', 'remark']
export const cxnAttrs = ['description', 'sourceType', 'remark', 'probability', 'condition', 'cardinality', 'weight']

/** Displays a duration held in minutes, for example `1 h 30 min`. */
export function formatDuration(min: number): string {
  if (!Number.isFinite(min)) return ''
  if (min === 0) return '0 min'
  const sign = min < 0 ? '-' : ''
  let s = Math.round(Math.abs(min) * 60)
  const d = Math.floor(s / 86400); s -= d * 86400
  const h = Math.floor(s / 3600); s -= h * 3600
  const m = Math.floor(s / 60); s -= m * 60
  return sign + [d && `${d} d`, h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(' ')
}

/** Reads `90`, `1h 30m`, `1:30`, `2 d`, `45s`. Returns minutes, or undefined when it is not a duration. */
export function parseDuration(text: string): number | undefined {
  const t = text.trim().toLowerCase()
  if (!t) return undefined
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(',', '.'))
  const clock = /^(\d+):([0-5]\d)$/.exec(t)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  const re = /(\d+(?:[.,]\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])\s*/y
  let total = 0
  let at = 0
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const n = Number(m[1]!.replace(',', '.'))
    total += n * ({ d: 1440, h: 60, m: 1, s: 1 / 60 } as Record<string, number>)[m[2]![0]!]!
    at = re.lastIndex
  }
  return at === t.length ? total : undefined
}
