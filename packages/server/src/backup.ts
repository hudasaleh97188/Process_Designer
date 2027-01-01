import { randomUUID } from 'node:crypto'
import { backup, DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { schemaVersion } from './store.ts'

/** SQLite copies a committed view, including WAL pages. Files start inside a private directory. */
export async function stageBackup(db: DatabaseSync, directory: string) {
  const stage = mkdtempSync(join(directory, '.pd-backup-'))
  const file = join(stage, 'process-designer.db')
  const cleanup = () => rmSync(stage, { recursive: true, force: true })
  try {
    await backup(db, file, { rate: 128 })
    chmodSync(file, 0o600)
    return { file, cleanup }
  } catch (error) {
    cleanup()
    throw error
  }
}

/** Run verification outside the server process. Never open the original for writes or migrate the archive. */
export function verifyBackup(file: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const schema = Number(db.prepare('PRAGMA user_version').get()?.user_version)
    if (!Number.isInteger(schema) || schema < 1 || schema > schemaVersion)
      throw Error('Unsupported Process Designer schema')
    if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') throw Error('SQLite integrity check failed')
    if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Broken database references')
    const tables = ['databases', 'users', 'entities', 'tx', 'versions', 'reviews', 'published', 'acl']
    const counts = Object.fromEntries(tables.map(name => [name, Number(db.prepare('SELECT COUNT(*) AS n FROM '+name).get()?.n)]))
    if (db.prepare('SELECT 1 FROM databases d WHERE d.seq <> COALESCE((SELECT MAX(seq) FROM tx WHERE db_id = d.id), 0) LIMIT 1').get())
      throw Error('Repository sequence does not match the transaction history')
    return { schema, counts }
  } finally { db.close() }
}

/** One execution per scheduler tick. Only verified snapshots receive a final name. */
export async function archiveDatabase(source: string, directory: string) {
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    const staged = await stageBackup(db, directory)
    try {
      const result = verifyBackup(staged.file)
      const file = join(directory, 'process-designer-' + new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID() + '.db')
      renameSync(staged.file, file)
      return { file, ...result }
    } finally { staged.cleanup() }
  } finally { db.close() }
}
