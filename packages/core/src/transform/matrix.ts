import type { Draft } from '../commands/draft.ts'
import { CommandError, setRelationship } from '../commands/edit.ts'
import { connectionType, relationsBetween, type ConnectionType } from '../method/index.ts'
import type { Repo } from '../repo/repo.ts'
import type { CxnEntity, Id, MatrixConfig } from '../types.ts'

export interface MatrixView { config: MatrixConfig; /** Rows are the source of the relationship; otherwise the columns are. */ rowIsSource: boolean; options: ConnectionType[]; cell(row: Id, col: Id): CxnEntity[] }

/** Relationship types that can link the two axes, in either direction. */
export const matrixOptions = (rowType: string, colType: string): ConnectionType[] => {
  const all = [...relationsBetween(rowType, colType), ...relationsBetween(colType, rowType)]
  return [...new Map(all.map(c => [c.id, c])).values()].filter(c => c.tag !== 'flow' || c.id === 'precedes')
}
export function matrixView(repo: Repo, modelId: Id): MatrixView {
  const config = repo.need('model', modelId).matrix
  if (!config) throw new CommandError('This model is not a matrix')
  const { rowType, colType, cxnType } = config
  const rowIsSource = relationsBetween(rowType, colType).some(c => c.id === cxnType) || !relationsBetween(colType, rowType).some(c => c.id === cxnType)
  const options = matrixOptions(rowType, colType), ids = new Set(options.map(o => o.id))
  return {
    config, rowIsSource, options,
    cell: (row, col) => [...repo.cxnsFrom(row).filter(c => c.dst === col), ...repo.cxnsFrom(col).filter(c => c.dst === row)].filter(c => ids.has(c.type)),
  }
}
/** Sets or clears one relationship type in a cell. The change applies to the whole repository. */
export function setMatrixCell(d: Draft, a: { modelId: Id; row: Id; col: Id; type?: string; on: boolean }): void {
  const v = matrixView(d.repo, a.modelId)
  const type = a.type ?? v.config.cxnType
  const forward = relationsBetween(v.config.rowType, v.config.colType).some(c => c.id === type)
  setRelationship(d, forward ? { src: a.row, dst: a.col, type, on: a.on } : { src: a.col, dst: a.row, type, on: a.on })
}
export function setMatrix(d: Draft, a: { modelId: Id } & Partial<MatrixConfig>): void {
  const cur = d.repo.need('model', a.modelId).matrix
  if (!cur) throw new CommandError('This model is not a matrix')
  const { modelId, ...patch } = a
  const next: MatrixConfig = { ...cur, ...patch }
  if (next.rowType !== cur.rowType) next.rows = patch.rows ?? []
  if (next.colType !== cur.colType) next.cols = patch.cols ?? []
  const options = matrixOptions(next.rowType, next.colType)
  if (!options.some(o => o.id === next.cxnType)) next.cxnType = options[0]?.id ?? 'related'
  next.rows = [...new Set(next.rows)].filter(id => d.repo.as('obj', id)?.type === next.rowType)
  next.cols = [...new Set(next.cols)].filter(id => d.repo.as('obj', id)?.type === next.colType)
  connectionType(next.cxnType)
  d.patch(modelId, { matrix: next })
}
