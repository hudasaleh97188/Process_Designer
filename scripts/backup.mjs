import { resolve } from 'node:path'
import { archiveDatabase, verifyBackup } from '../packages/server/src/backup.ts'

const [command, location, ...extra] = process.argv.slice(2)
if (!location || extra.length || !['create','verify'].includes(command)) {
  console.error('Usage: npm run backup -- create <directory>  or  npm run backup -- verify <backup.db>')
  process.exitCode = 2
} else {
  const path = resolve(location)
  const result = command === 'verify'
    ? { file: path, ...verifyBackup(path) }
    : await archiveDatabase(resolve(process.env.PD_DATA ?? 'data', 'process-designer.db'), path)
  console.log(JSON.stringify(result))
}
