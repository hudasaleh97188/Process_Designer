# Architecture

```
┌────────────────────────── browser ──────────────────────────┐
│ React UI ── commands ──► Repo (full graph in memory)        │
│     ▲                        │ optimistic transaction       │
│     └── topic subscriptions ─┤                              │
│                        Workspace (WebSocket)                │
└──────────────────────────────┼──────────────────────────────┘
                               │ tx {ops} / ack / remote tx / presence
┌──────────────────────────────┼──────────────── server ──────┐
│ Fastify: auth, rights, locks ▼                              │
│ Repo (same code) ── validate ─ cascade ─ apply ─ broadcast  │
│                               │                             │
│ SQLite: entities · transaction log · versions · users · ACL │
└─────────────────────────────────────────────────────────────┘
```

## Packages

| Package | Role | Depends on |
|---|---|---|
| `packages/core` | Domain: method, repository, commands, checks, layout, interop, simulation. No DOM, no Node APIs. | `elkjs`, `fflate` |
| `packages/server` | Persistence, users, access rights, real-time sync, REST | `core`, `fastify`, `ws`, `node:sqlite` |
| `packages/web` | The designer and the reading portal | `core`, `react` |
| `packages/desktop` | Local protocol, secure account session, SQLite snapshots and queued edits | Electron, Node built-ins, bundled web interface, ONNX Runtime and multilingual E5 small |

## Designer AI in a private project

The [desktop assistant](designer-ai.md) is available only from a private project. Company and practice projects use a separate route. The main process checks the sender and the project identifier before serving an assistant request.

1. The [document worker](../packages/web/src/assistant/document.worker.ts) reads the selected Word file locally using the [bounded Word parser](../packages/core/src/assistant/word.ts). The editor shows the extracted sections before sharing anything.
2. For local search, the [embedding worker](../packages/desktop/embedding.mjs) runs multilingual E5 small on the CPU. The [ranking code](../packages/core/src/assistant/compare.ts) combines semantic similarity with word, task, flow and resource signals. It can fall back to local matching when embeddings are unavailable.
3. For generation or coaching, the user reviews the destination and selected content. The [desktop broker](../packages/desktop/assistant.cjs) holds the credential and sends confirmed requests to one configured provider. The provider receives no repository access or command interface.
4. The [proposal parser](../packages/core/src/assistant/proposal.ts) accepts process fields and validates source references. The user chooses changes. The [draft compiler](../packages/core/src/assistant/compile.ts) builds a temporary graph, checks the configured method and runs model validation.
5. The [review screen](../packages/web/src/assistant/Review.tsx) requires confirmation and checks the project revision again. Only additions can be saved. A linked variant records its original through the master ID. Publishing still requires the usual company workflow.

The server schema is unchanged by the AI pilot. The original Word file and provider credential stay out of saved project backups. Drafts may contain selected business information. Protect backups accordingly.

## Desktop sync

The [desktop client](desktop.md) opens a bundled application under `pd://app/` in a sandboxed renderer. A narrow preload bridge exposes storage and authenticated requests. The main process checks the caller and destination and keeps the company session outside the renderer. Private projects and downloaded workspaces have separate records.

The browser continues to use the WebSocket protocol below. On desktop, `DesktopSync` polls `GET /api/databases/:db/sync?revision=…&since=…` for the current user's view. The revision includes the transaction sequence, account, relevant permissions and offline policy. For an unchanged full-access scope, small updates can transfer only the current values of changed entities and removed IDs. Other changes return a fresh authorized snapshot. See [the revision protocol](enterprise-architecture.md#incremental-refresh). On a downloaded database the last confirmed snapshot and queued operations are stored separately. One synchronizer owns each queue while the app runs.

Each `POST /api/databases/:db/sync` supplies the transaction ID, operations and original inverse. The server checks identity, current policy, lock state, draft status and original field values before using the regular authorized commit path. Replaying the same operations under the same transaction ID, user and database returns the original sequence. A different payload or author is rejected. Acknowledged edits leave the durable queue when the authoritative view is refreshed. The client pauses on conflicts and requires an explicit choice. Only the online workflow can approve or publish a model.

## Decisions

**One repository class on both sides.** The browser and the server run the same `Repo`, checks and commands. The server never has to trust what the client computed, and a feature is written once.

**The server sends the authorized view to the client.** Explorer, search, where-used, matrices, reports and live checks are then local and instant. The cost is an upper bound on database size; see *Limits* below.

**Everything is a transaction of three operations**: `add`, `set` (one path inside an entity) and `del`. Undo is the inverse transaction. Audit history is the log. Concurrent edits to different attributes of one object never conflict; edits to the same attribute resolve to the last one the server received. If the server refuses a transaction, the client rolls back exactly that one.

**Definitions and occurrences are separate entities**, for objects (`obj` / `occ`) and connections (`cxn` / `cxo`).

**The server completes deletions.** If one user deletes an object while another places it, the server adds the missing deletions to the transaction, so no dangling reference is ever stored.

**The method is data.** Object types, symbols, connection types and which connection is allowed where are tables in `core/src/method`. Palette, mini toolbar, matrix, checks and AML mapping all read them.

**Commands are described by a schema** (`core/src/commands/registry.ts`) and listed at `/api/commands` and run over REST at `/api/databases/:id/commands`. This is the intended entry point for automation, and later for an agent: same rights, same validation, same undo.

**Node runs the TypeScript sources directly** in development (type stripping, Node ≥ 22.18). `npm run build` produces a bundled server and static web files.

## Security

- Passwords are hashed with scrypt. Sessions are random tokens, stored hashed, in an `HttpOnly`, `SameSite=Strict` cookie.
- State-changing requests and WebSocket upgrades must come from the same origin.
- Login attempts are rate limited.
- Access rights are evaluated per folder on the server, for reads as well as writes. Definitions a user may not read reach the browser as an anonymous placeholder.
- The XML reader never fetches external entities. It supports limited literal declarations for AML imports. The Word reader rejects entity and document type declarations.
- Links in attributes are only rendered for `http`, `https` and `mailto`.

## Limits

- `node:sqlite` is still marked experimental in Node 22. The store is one small class (`packages/server/src/store.ts`), so another database can replace it.
- Browser edits made without a connection last only while the page remains open. Downloaded desktop workspaces persist pending changes across restarts.
- One server process per database file. Scaling out needs a shared log (for example Postgres `LISTEN/NOTIFY`).
- The client holds its authorized repository view in memory. See the [synchronization measurements](enterprise-architecture.md#measurements).
