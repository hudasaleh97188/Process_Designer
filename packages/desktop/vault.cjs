const { DatabaseSync } = require('node:sqlite')
const { randomBytes, createCipheriv, createDecipheriv, createHash } = require('node:crypto')
const { deflateRawSync, inflateRawSync } = require('node:zlib')

// Local projects belong to the OS profile. Company content and session cookies are
// encrypted before entering SQLite (including its journal). A distinct nonce is used for each write.
class Vault {
  constructor(file) {
    this.db = new DatabaseSync(file)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, value BLOB NOT NULL);`)
  }
  async unlock(storage) {
    if (!(await storage.isAsyncEncryptionAvailable()) ||
        (process.platform==='linux' && storage.getSelectedStorageBackend?.()==='basic_text')) return
    const wrapped=this.read('key')
    if (!wrapped) this.write('key',await storage.encryptStringAsync(randomBytes(32).toString('base64')))
    const {result,shouldReEncrypt}=await storage.decryptStringAsync(this.read('key'))
    if (shouldReEncrypt) this.write('key',await storage.encryptStringAsync(result))
    this.key=Buffer.from(result,'base64')
  }
  read(id) {
    const row = this.db.prepare('SELECT value FROM records WHERE id=?').get(id)
    return row && Buffer.from(row.value)
  }
  write(id,value) {
    this.db.prepare('INSERT OR REPLACE INTO records VALUES(?,?)').run(id,value)
  }
  delete(id) { this.db.prepare('DELETE FROM records WHERE id=?').run(id) }
  save(id,data) {
    const bytes = deflateRawSync(JSON.stringify(data),{level:1})
    if (id.startsWith('private:')) return this.write(id,bytes)
    if (!this.key) throw Error('Secure storage is unavailable on this computer.')
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm',this.key,nonce)
    cipher.setAAD(Buffer.from(id))
    const body = Buffer.concat([cipher.update(bytes),cipher.final()])
    this.write(id,Buffer.concat([nonce,cipher.getAuthTag(),body]))
  }
  load(id) {
    let bytes = this.read(id)
    if (!bytes) return
    if (!id.startsWith('private:')) {
      const cipher = createDecipheriv('aes-256-gcm',this.key,bytes.subarray(0,12))
      cipher.setAAD(Buffer.from(id))
      cipher.setAuthTag(bytes.subarray(12,28))
      bytes = Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()])
    }
    return JSON.parse(inflateRawSync(bytes).toString())
  }
  list(prefix) {
    return this.db.prepare('SELECT id FROM records WHERE id GLOB ?').all(prefix+'*').map(({id})=>this.load(id))
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try { const r = fn(); this.db.exec('COMMIT'); return r }
    catch(e) { this.db.exec('ROLLBACK'); throw e }
  }
  close() { this.db.close() }
}
function scope(session) {
  // The fictional company is local-only and works on machines without a keyring.
  // Production accounts keep their own identity-bound encrypted namespaces.
  if (session.practice) return 'private:practice:'+session.user.id+':'
  return createHash('sha256').update(JSON.stringify([session.origin,session.user.id])).digest('hex')+':'
}
module.exports = { Vault, scope }
