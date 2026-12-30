// Starts the server (restarts on change) and the web app with hot reload.
import { spawn } from 'node:child_process'

const run = (args, env = {}) => spawn('npm', args, { stdio: 'inherit', env: { ...process.env, ...env } })
const children = [run(['run', 'dev', '-w', '@pd/server'], { PD_DATA: process.env.PD_DATA ?? new URL('../data', import.meta.url).pathname }), run(['run', 'dev', '-w', '@pd/web'])]
const stop = () => { for (const c of children) c.kill('SIGTERM') }
for (const c of children) c.on('exit', code => { stop(); process.exitCode = code ?? 0 })
process.on('SIGINT', stop); process.on('SIGTERM', stop)
