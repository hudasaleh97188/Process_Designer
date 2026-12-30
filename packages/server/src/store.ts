import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

const SCHEMA = [`
CREATE TABLE users (id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_seen INTEGER);
CREATE TABLE teams (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE);
CREATE TABLE team_members (team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (team_id, user_id)) WITHOUT ROWID;
CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE tokens (id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, read_only INTEGER NOT NULL, created_at INTEGER NOT NULL, last_used INTEGER);
CREATE TABLE databases (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', seq INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE entities (db_id TEXT NOT NULL REFERENCES databases(id) ON DELETE CASCADE, id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (db_id, id)) WITHOUT ROWID;
CREATE TABLE tx (db_id TEXT NOT NULL REFERENCES databases(id) ON DELETE CASCADE, seq INTEGER NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, user_id TEXT, user_name TEXT NOT NULL, label TEXT NOT NULL, ops BLOB NOT NULL, inverse BLOB NOT NULL, PRIMARY KEY (db_id, seq)) WITHOUT ROWID;
CREATE UNIQUE INDEX tx_id ON tx (db_id, id);
CREATE TABLE tx_items (db_id TEXT NOT NULL, item TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (db_id, item, seq), FOREIGN KEY (db_id, seq) REFERENCES tx (db_id, seq) ON DELETE CASCADE) WITHOUT ROWID;
CREATE TABLE versions (id TEXT PRIMARY KEY, db_id TEXT NOT NULL REFERENCES databases(id) ON DELETE CASCADE, number INTEGER NOT NULL, model_id TEXT, name TEXT NOT NULL, note TEXT NOT NULL, seq INTEGER NOT NULL, at INTEGER NOT NULL, user_id TEXT, user_name TEXT NOT NULL, data BLOB NOT NULL);
CREATE INDEX versions_db ON versions (db_id, model_id, number);
CREATE TABLE published (db_id TEXT NOT NULL REFERENCES databases(id) ON DELETE CASCADE, model_id TEXT NOT NULL, version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE, group_id TEXT NOT NULL, at INTEGER NOT NULL, user_name TEXT NOT NULL, PRIMARY KEY (db_id, model_id)) WITHOUT ROWID;
CREATE TABLE reviews (id TEXT PRIMARY KEY, db_id TEXT NOT NULL REFERENCES databases(id) ON DELETE CASCADE, model_id TEXT NOT NULL, version_id TEXT REFERENCES versions(id) ON DELETE SET NULL, requested_by TEXT NOT NULL, requested_name TEXT NOT NULL, requested_at INTEGER NOT NULL, note TEXT NOT NULL, reviewer_id TEXT, state TEXT NOT NULL, decided_name TEXT, decided_at INTEGER, answer TEXT);
CREATE INDEX reviews_db ON reviews (db_id, state);
CREATE TABLE acl (db_id TEXT NOT NULL REFERENCES databases(id) ON DELETE CASCADE, group_id TEXT NOT NULL, principal TEXT NOT NULL, level TEXT NOT NULL, PRIMARY KEY (db_id, group_id, principal)) WITHOUT ROWID;
`]

export type Row = Record<string, string | number | null | Uint8Array>

/** Thin layer over SQLite: migrations, cached statements and transactions. */
export class Store {
  readonly db: DatabaseSync
  private statements = new Map<string, StatementSync>()
  private depth = 0

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    const at = this.get('PRAGMA user_version')!.user_version as number
    if (at > SCHEMA.length) throw new Error('This data was written by a newer version of Process Designer')
    for (let i = at; i < SCHEMA.length; i++) this.transaction(() => { this.db.exec(SCHEMA[i]!); this.db.exec(`PRAGMA user_version = ${i + 1}`) })
  }
  private prepare(sql: string): StatementSync {
    let s = this.statements.get(sql)
    if (!s) { s = this.db.prepare(sql); this.statements.set(sql, s) }
    return s
  }
  run(sql: string, ...args: SQLInputValue[]): number { return Number(this.prepare(sql).run(...args).changes) }
  get(sql: string, ...args: SQLInputValue[]): Row | undefined { return this.prepare(sql).get(...args) as Row | undefined }
  all(sql: string, ...args: SQLInputValue[]): Row[] { return this.prepare(sql).all(...args) as Row[] }
  transaction<T>(fn: () => T): T {
    if (this.depth) return fn()
    this.depth++
    this.db.exec('BEGIN IMMEDIATE')
    try { const r = fn(); this.db.exec('COMMIT'); return r }
    catch (e) { this.db.exec('ROLLBACK'); throw e }
    finally { this.depth-- }
  }
  close(): void { this.db.close() }
}

export const pack = (v: unknown): Uint8Array => deflateRawSync(JSON.stringify(v), { level: 6 })
export const unpack = <T>(b: Uint8Array): T => JSON.parse(inflateRawSync(b).toString('utf8')) as T
