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

## Decisions

**One repository class on both sides.** The browser and the server run the same `Repo`, checks and commands. The server never has to trust what the client computed, and a feature is written once.

**The whole database is synced to the client.** Explorer, search, where-used, matrices, reports and live checks are then local and instant. The cost is an upper bound on database size; see *Limits* below.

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
- The XML reader is our own small parser: it does not resolve external entities or expand custom ones.
- Links in attributes are only rendered for `http`, `https` and `mailto`.

## Limits

- `node:sqlite` is still marked experimental in Node 22. The store is one small class (`packages/server/src/store.ts`), so another database can replace it.
- Changes made without a connection are kept in the open page only. The browser warns before it is closed.
- One server process per database file. Scaling out needs a shared log (for example Postgres `LISTEN/NOTIFY`).
- The client holds the whole database. Measured numbers are in [04-test-report.md](04-test-report.md).
