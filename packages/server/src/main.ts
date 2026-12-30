import { randomInt } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app.ts'

const here = dirname(fileURLToPath(import.meta.url))
const port = Number(process.env.PORT ?? 4300), host = process.env.HOST ?? '127.0.0.1'
const local = ['127.0.0.1', 'localhost', '::1'].includes(host)
const setupCode = local ? undefined : Array.from({ length: 8 }, () => randomInt(10)).join('')
const app = await buildApp({
  file: resolve(process.env.PD_DATA ?? 'data', 'process-designer.db'), webRoot: resolve(process.env.PD_WEB ?? join(here, '../../web/dist')), trustProxy: process.env.PD_TRUST_PROXY === '1', log: true, ...(setupCode ? { setupCode } : {}),
})
await app.listen({ port, host })
console.log(`Process Designer is running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`)
if (setupCode && !(app.store.get('SELECT count(*) AS n FROM users')!.n as number)) console.log(`Setup code for the first account: ${setupCode}`)
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => { void app.close().then(() => process.exit(0)) })
