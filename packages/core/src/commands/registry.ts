import { assignableModelTypes, attributeTypes, connectionTypes, modelTypes, objectTypes, symbols } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { AttrValue, Id, ModelStatus, Op, Style } from '../types.ts'
import { compose, type Draft } from './draft.ts'
import { consolidate } from './consolidate.ts'
import { createObjectVariant, duplicateModel, type CopyMode } from './copy.ts'
import * as edit from './edit.ts'
import type { Ctx } from './edit.ts'

/** The subset of JSON Schema the commands use. */
export interface Schema {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'any'
  description?: string; enum?: readonly string[]; items?: Schema; properties?: Record<string, Schema>; required?: string[]
}
export interface CommandDef { name: string; title: string; description: string; params: Schema; run(d: Draft, args: never, ctx: Ctx): unknown }

const str = (description: string, values?: readonly string[]): Schema => ({ type: 'string', description, ...(values ? { enum: values } : {}) })
const num = (description: string): Schema => ({ type: 'number', description })
const bool = (description: string): Schema => ({ type: 'boolean', description })
const list = (description: string): Schema => ({ type: 'array', description, items: { type: 'string' } })
const obj = (properties: Record<string, Schema>, optional: string[] = []): Schema =>
  ({ type: 'object', properties, required: Object.keys(properties).filter(k => !optional.includes(k)) })

const modelTypeIds = [...modelTypes.keys()], objectTypeIds = [...objectTypes.keys()], symbolIds = [...symbols.keys()]
const connectionIds = [...connectionTypes.keys()], attributeIds = [...attributeTypes.keys()]

function def<A>(name: string, title: string, description: string, params: Schema, run: (d: Draft, a: A, ctx: Ctx) => unknown): CommandDef {
  return { name, title, description, params, run: run as CommandDef['run'] }
}

/**
 * Every edit as a named operation with a described input.
 * The UI, the REST API and future automation all go through these.
 */
export const commands: ReadonlyMap<string, CommandDef> = new Map([
  def('createGroup', 'Create folder', 'Creates a folder. Returns its id.', obj({ parentId: str('Parent folder'), name: str('Name') }), edit.createGroup),
  def('createModel', 'Create model', 'Creates an empty model in a folder. Returns its id.', obj({ groupId: str('Folder'), type: str('Model type', modelTypeIds), name: str('Name') }), edit.createModel),
  def('createObject', 'Create object', 'Creates an object definition without placing it in a model. Returns its id.', obj({ groupId: str('Folder'), type: str('Object type', objectTypeIds), name: str('Name') }), edit.createObject),
  def('setAttribute', 'Set attribute', 'Sets or clears (value null) one attribute of a folder, model, object or relationship.',
    obj({ id: str('Item'), attr: str('Attribute', attributeIds), value: { type: 'any', description: 'Value; durations in minutes, enumerations by id' }, locale: str('Language of the text') }, ['locale']), (d, a: { id: Id; attr: string; value: AttrValue | null; locale?: string }, ctx) => edit.setAttribute(d, a, ctx)),
  def('moveItems', 'Move', 'Moves folders, models and objects to another folder.', obj({ ids: list('Items'), groupId: str('Target folder') }), edit.moveItems),
  def('deleteItems', 'Delete', 'Deletes folders, models, objects or relationships everywhere. withObjects also deletes definitions used only by the deleted models.', obj({ ids: list('Items'), withObjects: bool('Delete unused definitions too') }, ['withObjects']), edit.deleteItems),
  def('duplicateModel', 'Copy model', 'Copies a model with occurrences of the same definitions, with new definitions, or as a variant. Returns the id of the copy.',
    obj({ modelId: str('Model'), name: str('Name of the copy'), mode: str('What happens to the definitions', ['occurrence', 'definition', 'variant']), groupId: str('Target folder') }, ['groupId']), (d, a: { modelId: Id; name: string; mode: CopyMode; groupId?: Id }, ctx) => duplicateModel(d, a, ctx)),
  def('placeObject', 'Place object', 'Places an existing definition (defId) or a new one (name) in a model. x and y are the centre. Returns the occurrence id.',
    obj({ modelId: str('Model'), symbol: str('Symbol', symbolIds), x: num('Centre x'), y: num('Centre y'), defId: str('Existing definition'), name: str('Name of a new object') }, ['defId', 'name']), edit.placeObject),
  def('appendObject', 'Append object', 'Adds an object next to an existing occurrence and connects them. Finds a free position. Returns occId and cxoId.',
    obj({ fromOcc: str('Occurrence to continue from'), symbol: str('Symbol', symbolIds), name: str('Name'), defId: str('Existing definition'), type: str('Connection type', connectionIds) }, ['name', 'defId', 'type']), edit.appendObject),
  def('connect', 'Connect', 'Connects two occurrences. Without a type, the preferred valid type is used. Returns the connection occurrence id.',
    obj({ modelId: str('Model'), srcOcc: str('From'), dstOcc: str('To'), type: str('Connection type', connectionIds) }, ['type']), edit.connect),
  def('insertOnConnection', 'Insert into connection', 'Inserts a new object between two connected ones.', obj({ cxoId: str('Connection occurrence'), symbol: str('Symbol', symbolIds), name: str('Name') }, ['name']), edit.insertOnConnection),
  def('showDefinition', 'Show another object', 'Lets an occurrence show another existing definition of the same type; its connections follow.', obj({ occId: str('Occurrence'), defId: str('Definition to show') }), edit.showDefinition),
  def('changeSymbol', 'Change symbol', 'Shows an occurrence with another symbol of the same object type.', obj({ occId: str('Occurrence'), symbol: str('Symbol', symbolIds) }), edit.changeSymbol),
  def('changeConnectionType', 'Change connection type', 'Replaces the relationship type of a drawn connection.', obj({ cxoId: str('Connection occurrence'), type: str('Connection type', connectionIds) }), edit.changeConnectionType),
  def('moveOccurrences', 'Move in model', 'Moves occurrences by a distance.', obj({ ids: list('Occurrences'), dx: num('Right'), dy: num('Down') }), edit.moveOccurrences),
  def('removeFromModel', 'Remove from model', 'Removes occurrences and connections from a model. Definitions stay in the repository unless definitions is true and they are used nowhere else.',
    obj({ ids: list('Occurrences or connection occurrences'), definitions: bool('Delete unused definitions too') }, ['definitions']), edit.removeFromModel),
  def('setStyle', 'Format', 'Sets the appearance of occurrences or connections.', obj({ ids: list('Occurrences'), style: { type: 'object', description: 'fill, stroke, color, strokeWidth, dash, fontSize, bold, italic, align' } }), (d, a: { ids: Id[]; style: Partial<Record<keyof Style, unknown>> }) => edit.setStyle(d, a)),
  def('assignModel', 'Assign model', 'Links a model that details an object or relationship.', obj({ ownerId: str('Object or relationship'), modelId: str('Model') }), edit.assignModel),
  def('createAssignedModel', 'Create detail model', 'Creates a model that details an object, and assigns it.', obj({ ownerId: str('Object'), type: str('Model type', modelTypeIds), name: str('Name') }, ['name']), edit.createAssignedModel),
  def('setRelationship', 'Set relationship', 'Records or removes a relationship between two definitions without drawing it.', obj({ src: str('From definition'), dst: str('To definition'), type: str('Connection type', connectionIds), on: bool('Exists') }), edit.setRelationship),
  def('createVariant', 'Create variant', 'Creates a variant of an object definition.', obj({ objId: str('Definition'), name: str('Name') }, ['name']), createObjectVariant),
  def('consolidate', 'Consolidate', 'Merges duplicate definitions into a master.', obj({ masterId: str('Definition to keep'), ids: list('Definitions to merge into it') }), consolidate),
  def('setStatus', 'Set status', 'Changes the status of a model.', obj({ modelId: str('Model'), status: str('Status', ['draft', 'review', 'approved', 'published', 'retired']) }), (d, a: { modelId: Id; status: ModelStatus }) => { d.repo.need('model', a.modelId); d.patch(a.modelId, { status: a.status }) }),
].map(c => [c.name, c]))

export class InvalidArguments extends Error {}

export function validate(s: Schema, v: unknown, path = 'arguments'): void {
  const fail = (what: string): never => { throw new InvalidArguments(`${path}: ${what}`) }
  if (s.type === 'any') return
  if (s.type === 'array') {
    if (!Array.isArray(v)) return fail('expected a list')
    if (s.items) v.forEach((x, i) => validate(s.items!, x, `${path}[${i}]`))
  } else if (s.type === 'object') {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail('expected an object')
    for (const k of s.required ?? []) if ((v as Record<string, unknown>)[k] === undefined) fail(`“${k}” is missing`)
    if (s.properties) for (const [k, x] of Object.entries(v)) {
      const p = Object.hasOwn(s.properties, k) ? s.properties[k] : undefined
      if (!p) return fail(`“${k}” is not a known argument`)
      if (x !== undefined) validate(p, x, `${path}.${k}`)
    }
  } else if (typeof v !== s.type || (s.type === 'number' && !Number.isFinite(v))) fail(`expected ${s.type === 'string' ? 'text' : `a ${s.type}`}`)
  if (s.enum && !s.enum.includes(v as string)) fail(`“${String(v)}” is not one of the allowed values`)
}

/** Runs several commands as one transaction. An argument of the form `$0` or `$1.occId` refers to an earlier result. */
export function runCommands(repo: Repo, calls: { command: string; args: Record<string, unknown> }[], ctx: Ctx): { ops: Op[]; result: unknown[] } {
  return compose(repo, d => {
    const results: unknown[] = []
    for (const [i, c] of calls.entries()) {
      const spec = commands.get(c.command)
      if (!spec) throw new InvalidArguments(`Unknown command: ${c.command}`)
      const args = resolve(c.args, results)
      validate(spec.params, args, `${c.command} (step ${i + 1})`)
      results.push(spec.run(d, args as never, ctx) ?? null)
    }
    return results
  })
}

function resolve(v: unknown, results: unknown[]): unknown {
  if (typeof v === 'string') {
    const m = /^\$(\d+)(?:\.(\w+))?$/.exec(v)
    if (!m) return v
    const r = results[Number(m[1])]
    if (r === undefined) throw new InvalidArguments(`${v} refers to a step that has not run yet`)
    return m[2] ? (r as Record<string, unknown>)[m[2]] : r
  }
  if (Array.isArray(v)) return v.map(x => resolve(x, results))
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x, results)]))
  return v
}

export { assignableModelTypes }
