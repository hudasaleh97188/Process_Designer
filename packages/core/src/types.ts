/** Entity model shared by browser and server. Entities are immutable: every change yields a new object. */

export type Id = string
/** Language-dependent text, keyed by locale. */
export type Localized = Record<string, string>
export type AttrValue = string | number | boolean | Localized
export type Attrs = Record<string, AttrValue>

export type Side = 'N' | 'E' | 'S' | 'W'
export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

interface Base { id: Id }

/** Folder in the repository tree. */
export interface GroupEntity extends Base { kind: 'group'; parentId: Id | null; attrs: Attrs; order: number; lock?: LockInfo }

export interface LockInfo { userId: Id; name: string; at: number }
export type ModelStatus = 'draft' | 'review' | 'approved' | 'published' | 'retired'

export interface ModelEntity extends Base {
  kind: 'model'; type: string; groupId: Id; attrs: Attrs
  status: ModelStatus
  masterId?: Id
  template?: string
  /** Matrix models only. */
  matrix?: MatrixConfig
  lock?: LockInfo
  createdAt: number; createdBy?: string
}

export interface MatrixConfig { rowType: string; colType: string; cxnType: string; rows: Id[]; cols: Id[] }

/** Object definition: exists once, may occur in many models. */
export interface ObjEntity extends Base {
  kind: 'obj'; type: string; groupId: Id; attrs: Attrs; symbol?: string; masterId?: Id; lock?: LockInfo
  /** Set by the server when the current user may not read this definition. */
  restricted?: boolean
}

/** Connection definition: a typed relationship between two object definitions. */
export interface CxnEntity extends Base {
  kind: 'cxn'; type: string; src: Id; dst: Id; attrs: Attrs
  /**
   * Where the relationship comes from. Unset: drawn in a diagram, and removed with its last occurrence.
   * `container`: implied by placing an object in a lane or area. `stated`: entered in a matrix or form; stays until removed there.
   */
  origin?: 'container' | 'stated'
}

export interface Style {
  fill?: string; stroke?: string; strokeWidth?: number; dash?: 'solid' | 'dash' | 'dot'
  color?: string; fontSize?: number; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right'
}

export type Anchor = 'below' | 'above' | 'right' | 'left' | 'inside-top' | 'inside-bottom'
export interface AttrPlacement { attr: string; at: Anchor; withName?: boolean }

/** Occurrence of an object definition in a model. */
export interface OccEntity extends Base {
  kind: 'occ'; modelId: Id; defId: Id; symbol: string
  x: number; y: number; w: number; h: number; z: number
  /** Containing occurrence (pool, lane, expanded subprocess). */
  parentId?: Id
  style?: Style
  placements?: AttrPlacement[]
  hideAssignment?: boolean
  /** Text rotation in degrees: 0, 90 or 270. */
  textAngle?: number
}

/** Occurrence of a connection definition in a model. */
export interface CxoEntity extends Base {
  kind: 'cxo'; modelId: Id; cxnId: Id; srcOcc: Id; dstOcc: Id
  /** Interior bend points. Empty or missing: routed automatically. */
  points?: Point[]
  srcSide?: Side; dstSide?: Side
  style?: Style
  showType?: boolean
  /** Sequence-flow flavour in BPMN. */
  flow?: 'default' | 'conditional'
}

/** Free-form text and graphics that carry no repository meaning. */
export interface ShapeEntity extends Base {
  kind: 'shape'; modelId: Id; shape: 'text' | 'note' | 'rect' | 'ellipse' | 'image'
  x: number; y: number; w: number; h: number; z: number
  text?: string; src?: string; style?: Style
}

/** Object or connection definition → model that details it. */
export interface AssignEntity extends Base { kind: 'assign'; ownerId: Id; modelId: Id }

export interface CommentEntity extends Base {
  kind: 'comment'; targetId: Id; modelId?: Id; replyTo?: Id
  type: 'comment' | 'proposal'
  status: 'open' | 'accepted' | 'rejected' | 'done'
  text: string; authorId: Id; author: string; at: number; assignee?: string
}

export type ConfigType = 'template' | 'filter' | 'profile' | 'rule' | 'query' | 'fragment' | 'settings'
/** Database-level configuration: method filters, check profiles, saved queries, fragments. */
export interface ConfigEntity extends Base { kind: 'config'; type: ConfigType; name: string; ownerId?: Id; data: unknown }

export type Entity =
  | GroupEntity | ModelEntity | ObjEntity | CxnEntity | OccEntity | CxoEntity
  | ShapeEntity | AssignEntity | CommentEntity | ConfigEntity
export type Kind = Entity['kind']
export type EntityOf<K extends Kind> = Extract<Entity, { kind: K }>

export const KINDS: readonly Kind[] = ['group', 'model', 'obj', 'cxn', 'occ', 'cxo', 'shape', 'assign', 'comment', 'config']

/** The only three operations. `v === undefined` in `set` removes the key. */
export type Op =
  | { t: 'add'; e: Entity }
  | { t: 'set'; id: Id; p: string[]; v?: unknown }
  | { t: 'del'; id: Id }

export interface Tx { id: Id; label: string; ops: Op[]; userId?: Id; user?: string; at?: number; seq?: number }

/** Portable database file. */
export interface DatabaseDump { format: 'process-designer'; version: 1; name: string; exportedAt: string; entities: Entity[] }
