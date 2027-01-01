// Linux CI has no login keyring. Inject an ephemeral key only in this isolated test
// entry point. Never included in the installer. Production SQLite and AES-GCM still run.
const { Vault } = require('../packages/desktop/vault.cjs')
if (process.platform !== 'linux' || !process.env.PD_EPHEMERAL_TEST_KEY) throw Error('Test runner only')
Vault.prototype.unlock = async function () { this.key=Buffer.from(process.env.PD_EPHEMERAL_TEST_KEY,'hex') }
require('../packages/desktop/main.cjs')
