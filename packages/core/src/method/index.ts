import type { ConfigEntity } from '../types.ts'
import { connectionTypes, containment, relations, type ConnectionType } from './connections.ts'
import { assignable, modelTypes, type ModelType } from './models.ts'
import { symbols, symbolOf, type SymbolDef } from './symbols.ts'

export * from './attributes.ts'
export * from './objects.ts'
export * from './symbols.ts'
export * from './connections.ts'
export * from './models.ts'
export * from './templates.ts'

/** Method filter: narrows what users see. An absent list means no restriction. */
export interface MethodFilter { modelTypes?: string[]; symbols?: string[]; connections?: string[]; attributes?: string[] }
export const filterOf = (c: ConfigEntity | undefined): MethodFilter => (c?.type === 'filter' ? (c.data as MethodFilter) : {})

export const modelType = (id: string): ModelType => modelTypes.get(id) ?? modelTypes.get('general')!
export const connectionType = (id: string): ConnectionType => connectionTypes.get(id) ?? connectionTypes.get('related')!

export function allowedSymbols(modelTypeId: string, filter: MethodFilter = {}): SymbolDef[] {
  const mt = modelType(modelTypeId)
  const ids = mt.symbols[0] === '*' ? [...symbols.keys()] : mt.symbols
  return ids.filter(id => !filter.symbols || filter.symbols.includes(id)).map(symbolOf)
}
export const isSymbolAllowed = (modelTypeId: string, symbolId: string): boolean => {
  const s = modelType(modelTypeId).symbols
  return s[0] === '*' || s.includes(symbolId)
}

/** Best symbol for an object type in a model type, or undefined if the type is not allowed there. */
export function symbolFor(modelTypeId: string, objType: string, preferred?: string): string | undefined {
  if (preferred && isSymbolAllowed(modelTypeId, preferred) && symbols.get(preferred)?.type === objType) return preferred
  const allowed = allowedSymbols(modelTypeId).filter(s => s.type === objType)
  return (allowed.find(s => !s.container) ?? allowed[0])?.id
}

/** Relationship types that may be drawn from `src` to `dst` in this model type, best first. */
export function allowedConnections(modelTypeId: string, src: string, dst: string, filter: MethodFilter = {}): ConnectionType[] {
  const { tags } = modelType(modelTypeId)
  const out: ConnectionType[] = []
  for (const r of relations) {
    if (r.src !== src || r.dst !== dst) continue
    const c = connectionTypes.get(r.type)!
    if (tags !== '*' && !tags.includes(c.tag)) continue
    if (filter.connections && !filter.connections.includes(c.id)) continue
    out.push(c)
  }
  if (modelTypeId === 'bpmn' && (src === 'annotation' || dst === 'annotation')) out.push(connectionTypes.get('annotates')!)
  if (!out.length && tags === '*') out.push(connectionTypes.get('related')!)
  return out
}
export const isConnectionAllowed = (modelTypeId: string, src: string, type: string, dst: string): boolean =>
  allowedConnections(modelTypeId, src, dst).some(c => c.id === type) || (modelTypeId === 'general' || modelTypeId === 'matrix')

/** All relationship types the method knows between two object types, regardless of model. */
export const relationsBetween = (src: string, dst: string): ConnectionType[] =>
  relations.filter(r => r.src === src && r.dst === dst).map(r => connectionTypes.get(r.type)!)

/** Symbols that can be connected with an object of type `from`, in either direction. */
export function connectableSymbols(modelTypeId: string, from: string, filter: MethodFilter = {}): SymbolDef[] {
  return allowedSymbols(modelTypeId, filter).filter(s => !s.container &&
    (allowedConnections(modelTypeId, from, s.type, filter).length > 0 || allowedConnections(modelTypeId, s.type, from, filter).length > 0))
}

export const containmentRule = (container: string, child: string) => containment.find(r => r.container === container && r.child === child)
export const assignableModelTypes = (objType: string): string[] => assignable[objType] ?? ['general']
