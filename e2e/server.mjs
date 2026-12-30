// Starts the built server on an empty folder that is removed afterwards.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'pd-e2e-'))
process.env.PD_DATA = dir
process.once('exit', () => rmSync(dir, { recursive: true, force: true }))
await import('../packages/server/dist/server.mjs')
