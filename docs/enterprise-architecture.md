# Enterprise architecture review · Process Designer 1.2.0

## Changes in 1.2.0

The measurements below describe the 1.1.1 server. Schema 3 and the single-writer design continue in 1.2.0. See [verification](verification.md) for the additional tests and [first test](quick-test.md) to repeat the user journey.

| Boundary | Decision | What happens on failure |
| --- | --- | --- |
| Practice | A separate worker owns `practice.sqlite`. The packaged server accepts messages with a local practice identity. It opens no network port. | A practice outage leaves a durable local queue. Restarting the app and reopening practice resumes it. There is no fallback to the company network. |
| Private project | The Windows profile owns the SQLite project and its unencrypted JSON exports. | Validate references and identifiers before writing a separate restored draft. Keep the original. Archive only hides a project. |
| Company download | The shared server owns accepted changes. A unique identifier for each edit is retained through retries. | Test 100 queued edits across restart, then lose one success response after commit. Exactly 100 changes must reach the server. |
| Publication | A new draft transitions a writable, unlocked model outside review. The request includes its last known status. | Reject stale status, review and lock conflicts. Keep the reader’s snapshot unchanged. |
| Windows update | Extract to a temporary directory on the destination volume. Verify the executable, archive and practice service before swapping folders. | A failed rename attempts to restore the previous installation. Native Windows upgrade and interruption tests remain open. |

Practice doubles as a demonstration of the publishing boundary. Its single synthetic administrator cannot validate identity federation, actual network failure, policy deployment or two-person approval. Use a staging server for those checks.

## Recommendation

Pilot with a small team on managed Windows devices after native installer and recovery checks. Company-wide readiness remains unproven. Keep one authoritative writer and one shared modeling engine while measuring the actual workload. Separate the reading portal into a service only when read traffic or operational isolation justifies it.

The most important boundary is publication. A saved private project belongs to a device. A synchronized change belongs to a company draft. A portal reader receives an authorized publication. Each transition has a different owner and failure mode.

```mermaid
flowchart LR
  P[Private project] -->|Explicit copy to new folder| S[Company API]
  D[Downloaded company draft] <-->|HTTPS with retry| S
  W[Browser designer] <-->|HTTPS and WebSocket| S
  S -->|Authorized transaction| DB[(Server SQLite)]
  DB -->|Review and publish| V[Fixed version and links]
  V -->|Current read permissions| R[Portal API]
  R --> C[Readers and future Connect]
  DB -->|Consistent online copy| B[Verified backup]
```

## Decisions and failure modes

| Decision | Reason | Constraint and response |
| --- | --- | --- |
| Share domain code across browser, desktop and server | Rules and graph semantics stay consistent | The server reauthorizes writes using current permissions. Local validation alone cannot grant access. |
| Keep a modular application and a single server process | SQLite and the live in-memory repository can order edits together | A second process would have its own stale graph. Enforce a single instance per data file at deployment. |
| Keep private and company data separate | An accidental connection must never upload a private project | Linking copies content into a fresh company folder. Editing the original has no effect on the copy. |
| Save a confirmed snapshot plus an ordered queue | An outage or lost response should leave a recoverable edit | Retry the same ID, author and operations. On conflict pause the queue. A changed transaction under an existing ID is refused. |
| Limit offline storage to approved databases and seven days per sign-in | Reduce exposure of downloaded company content | Revocation needs contact or expiry. Secure storage protects the key. Require managed profiles, disk encryption and device recovery procedures. |
| Freeze model detail links at review and publication | A change to the draft must never redirect a published task | Publication includes its links and folder labels. Only published, readable targets are eligible. Publication does not pin the target model to an old target version. |
| Make backup creation verifiable and repeatable | A successful download alone cannot demonstrate recovery | Validate SQLite and transaction sequences, then rehearse restoring a separate copy and opening published content. |

## What changed in this revision

- An exact retry gets its original sequence. A conflicting request ID is rejected by both the desktop and general commit paths. Legacy transactions without a fingerprint can only be matched against their stored, normalized operations.
- A failed outer publication rolls back the in-memory transaction and sequence as well as SQLite. Live notifications wait for the outer commit. WAL now uses full synchronization. Storage latency must be measured on deployment hardware.
- Logout closes all browser editors for the affected session. Password changes invalidate outstanding sessions. The server checks a live session before accepting a WebSocket edit and during the 30-second heartbeat.
- The server preserves versions referenced by open or approved reviews. It compares submitted content and detail links again before approval. It refuses a direct publication while a review remains open.
- The backup download uses the SQLite backup API and streams a temporary private copy. The scheduled-job command verifies snapshots separately from the running application.

### Incremental refresh

The desktop sends the sequence and revision of the confirmed server snapshot. For a matching full view, the server returns only the latest values of changed IDs and a list of removed IDs. Clients never receive intermediate values through this endpoint. The desktop merges these into its confirmed view before replaying pending work.

Each open database retains up to 128 transactions of changed identifiers in memory. A single response covers at most 512 distinct IDs. The server falls back to a full authorized snapshot for partial views, older clients without a sequence, changed access or offline policy, restarted servers, and missed or oversized change sets. An unchanged revision returns only a short acknowledgement. A server restart also changes the revision, protecting desktop users from an accidentally reused sequence after a restore.

This reduces network and server serialization costs. Client refresh still reconstructs the in-memory repository, and a downloaded workspace still saves an encrypted snapshot. Partial-access users and large imports remain important performance cases.

### Measurements

Run `npm run bench:sync -- 500`. The probe uses 500 generated EPC models, 23,501 entities and one renamed event. It checks that applying the incremental response reproduces every entity in the full response. The table shows an in-process run on Node 24.22.3 with 20 measured samples per case, uncompressed JSON and an authorized full view. The batch is eight simultaneous requests within one local process. Timings include Fastify handling and serialization. They exclude the external network, browser rendering, desktop encryption and disk writes on the end user's device.

| Refresh after one edit | Response bytes per request | Median ms | 95th percentile ms |
| --- | ---: | ---: | ---: |
| Full view | 4,714,516 | 33.40 | 187.31 |
| Incremental | 491 | 0.48 | 2.07 |
| Unchanged | 95 | 0.68 | 1.21 |
| Eight unchanged requests together | 95 | 2.01 per batch | 5.03 per batch |

The single-edit response was about 99.99% smaller. This result applies to the generated dataset. It cannot establish a supported number of concurrent people or a production latency guarantee.

## Rollout gates

These are proposed acceptance targets for a pilot. The organization must set the final service objectives.

| Priority | Owner | Target and how to measure | Status |
| --- | --- | --- | --- |
| P0 | Release engineering | Install, update and remove the signed Windows application on a managed PC. Verify native protected storage and data survival. | Unsigned installer inspected. Native run pending. |
| P0 | Operations | At most 24 hours of lost server history and recovery within 60 minutes. Schedule at least daily off-host backups, alert on missed jobs, and time restoration of a production-sized copy. | Small backup restored. Scheduling, retention and timed drill pending. |
| P0 | Security | Validate login, role changes, account closure, seven-day expiry and recovery on managed devices. Review SSO and device policy before wider access. | Automated session, ACL, revocation and recovery checks. Native policy review pending. |
| P0 | Process owner | No draft links visible in the published portal. Re-review migrated links before relying on old publications. | Regression covered. Existing publications need review. |
| P1 | Engineering | At 25 simultaneous editors and 100 readers, aim for 95% of edit acknowledgements below 500 ms and portal opens below 2 seconds on the target network. Exercise restricted folders and 10,000 representative models. | Synthetic response probe only. End-to-end load test pending. |
| P1 | Engineering | After a controlled outage, 100 independent edits converge without duplicate or lost writes. Every conflicting edit must remain visible for resolution. | Small automated scenarios passed. Sustained outage exercise pending. |
| P1 | Product | Five new authors build a five-step process. Aim for four completing without assistance in under five minutes. Compare the same task with ARIS users. | Guided workflows tested. Usability study pending. |

## Operating plan

**Before upgrading**, read [the backup and restore procedure](recovery.md). Version 3 of the database adds transaction fingerprints and model link snapshots. Legacy versions never recorded cross-model links. The portal deliberately omits those links until the source is reviewed and republished. An older review containing such links needs to be returned and resubmitted. Existing database permissions and offline flags are preserved.

**Before expanding**, record operation latency, HTTP failures, process memory, SQLite busy errors, snapshot fallback frequency, pending queue age, conflict counts and time since the last verified backup. Log counts and durations without model content, passwords, session tokens or plaintext offline edits. Monitoring and alert delivery still need deployment integration.

**When to change storage** — evaluate PostgreSQL if representative tests show sustained write contention, if a second application writer is required, or if failover objectives exceed the single-instance design. A migration needs transaction ordering, replay protection, cross-instance change delivery, cache invalidation, a rehearsed cutover and restoration of a known-good copy. Replacing SQL syntax alone would leave inconsistent live repositories.

**When to separate Connect** — first measure publication read traffic. The current portal combines all visible versions for navigation and search. If read traffic dominates, index published versions and return the requested diagram separately, preserving current access checks on every request. Build a separate reader service only if that boundary needs independent scaling or deployment.

[Desktop operation](desktop.md) · [Verification](verification.md) · [ARIS task comparison](ARIS-audit.md)
