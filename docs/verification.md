# Verification for Process Designer 1.3.0

The [Designer AI pilot](designer-ai.md) adds desktop-only functionality. Version 1.3.0 retains the existing company server schema and preserves the 1.2.0 verification record below.

| Check | Result |
| --- | --- |
| TypeScript, web, server, desktop workers | Passed on Node 24.22.3. The existing Vite chunk warning remains. |
| Unit and integration tests | 144 passed across seven files. Includes Word extraction and limits, structured response handling, provider isolation, confirmation, cancellation, graph validation, variants and definition reuse. |
| Chromium | 41 scenarios including setup passed using system Chromium. |
| Linux Electron | Private and company workflows, offline recovery of 100 edits, a dropped acknowledgement, conflict handling, practice publication and backup restoration passed. The stress run used an ephemeral test key. |
| Packaged application resources | The shipped app archive, practice service and local search assets ran with Linux Electron 45.8.3. Assistant tests exercised a rejected decision, role-only merge, recovery after HTTP 503, synthetic text and picture requests, coaching, restart, sample project restoration and Word search. |
| Local search | The real packaged multilingual encoder ranked the intended process first for 26 of 30 selected-text queries and in the first three for 30 of 30. All 30 generated Word files opened in LibreOffice. See the pilot guide for limitations. |
| Windows x64 build | Both installer and payload archives tested. The extracted 81 files matched the unpacked build. Checked the version and 78 app archive entries, client assets, practice service and embedding files. The installer is unsigned. |
| Pending | Native Windows installation, OS credential protection, uninstall and upgrade. Live OpenRouter and private model evaluation, process-owner review, complex Word diagram fidelity and generation quality remain unverified. |

The assistant integration tests used an isolated local HTTP fixture with scripted replies. They do not measure LLM accuracy. No live provider credentials were available. The Windows workflow builds the benchmark set and exercises the installed executable on a Windows runner when triggered.

## Archived verification for Process Designer 1.2.0

The comparison starts at commit `152aff2` on `claude/elegant-cerf-txhqsm`. The selected `main` branch contained only a license. Changes were developed in the working branch. No public release or company deployment was made.

## Results

| Check | Before changes | Current result |
| --- | --- | --- |
| TypeScript and production builds | Passed | Passed. The web build still reports the existing chunk optimization warning. |
| Core and server tests | 120 passed | 128 passed across five files |
| Browser tests including setup | 39 passed | 41 passed on system Chromium, including every model type |
| Database upgrade | Schema v1 | Verified v1 to v2 with offline disabled, then separately verified v2 to v3 with a retained group and offline access enabled |
| Linux Electron without a secure keyring | Unavailable | Private project creation, recovery on restart, sign-in and initial link passed. Secure downloads were unavailable as intended. |
| Linux Electron with an ephemeral test key | Unavailable | Nine checks passed, including 100 pending edits across restart, a lost acknowledgement, conflict resolution, revocation and sign-out |
| Practice and private recovery | Unavailable | Four scenarios passed, including draft isolation, backup restoration and rejection of duplicate identifiers. |
| Packaged resources on Linux | Unavailable | The packaged app archive and practice worker ran in the matching Linux Electron runtime. Three local and sign-in checks and four practice and restoration scenarios passed. Secure company downloads were skipped without an OS keyring. |
| Windows x64 package | Unavailable | Cross-built on Linux. Verified installer archive, uninstaller presence, embedded payload, x64 executable and bundled application files |
| Native Windows installation, removal and key protection | Unavailable | Pending native validation. The included Windows workflow has not run here. |

The server and browser suites ran on Linux using Node.js 24.22.3. The browser download endpoint was inaccessible, so Playwright launched the installed Chromium. All 41 browser scenarios passed in a single 1.2.0 run, including the every-model-type scenario. Electron 45.8.3 and electron-builder 26.18.0 are pinned in the lockfile.

### Reproduce

From the repository root, install dependencies with `npm ci`. Run the following commands with access to Chromium and the platform's Electron runtime.

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run desktop:test
npm run desktop:win
npm run audit:features
npm run bench:sync -- 500
```

To use an installed browser on Linux, set `PD_CHROMIUM=/usr/bin/chromium` for the browser suite. On a Linux test machine without a login keyring, `PD_TEST_KEYRING=1 npm run desktop:test` runs an isolated entry point with a random test key. The test uses production SQLite, authenticated encryption and sync code. It substitutes only the OS key retrieval step. This entry point is excluded from the installer. No unattended test opens company data. Each desktop run creates an isolated profile. The company tests run a temporary loopback server. The practice tests use a worker with no listening port. Set `PD_STRESS=1` to include the 100-edit scenario.

### Evidence and boundaries

- [Browser scenarios](../e2e/guided.spec.ts) build EPC and BPMN diagrams from tasks, check reused roles and systems, toggle simplified tools, and verify favorites and recent models after reload.
- [Server regression tests](../packages/server/test/server.test.ts) exercise duplicate sends, distinct and conflicting fields, permission checks, locks, deleted items, review changes and per-model publication snapshots.
- [Desktop scenarios](../scripts/desktop-test.mjs) verify local save, reopening, first link, encrypted cache reopening, automatic upload after an offline restart, explicit same-field resolution, policy revocation followed by recovery, and sign-out. The local test server returns HTTP 503 to simulate an outage.
- The extended desktop test queues **100** edits to one field, closes and reopens the app and replaces one successful response with an HTTP 503 **after** the server commits. It checks that exactly 100 transactions were recorded, the queue cleared and the final value is correct. This exercises retry safety for one writer. It is not a concurrency benchmark.
- The [practice scenarios](../scripts/practice-test.mjs) exercise a practice outage and restart, publication, new draft, retained reader text, private backup export, rename, archive, unarchive, malformed restore rejection and a separate restored copy. Follow [the walkthrough](quick-test.md) to try it interactively.
- The [Windows workflow](../.github/workflows/windows.yml) builds, installs and reinstalls the x64 package, runs the smoke tests against the installed program, then invokes uninstall. It requires a native Windows runner and secure OS storage. This unsigned build requires organizational approval wherever local application policy calls for it.
- Package inspection tested the outer NSIS and inner 7-Zip archives, compared the extracted 73 files with the unpacked build, and compared desktop code and every web asset inside `app.asar` with the build inputs. No test key provider or local database was included. The distributed checksum identifies this particular build.
- [Workbook](ARIS-audit.xlsx) and [Markdown](ARIS-audit.md) share one generator. The workbook was reopened to verify 16 sheets, 57 selected tasks, a frozen header and filters. The inventories include 22 model types, 103 symbols, 41 object types, 77 connection types, 58 attributes, 27 rules and 8 reports.

### Server reliability

The server suite also checks rollback of a failed publication, missing and changed assignment links, protection of review snapshots, session revocation, refusal of reused transaction IDs, incremental edits, deletion and fallback to authorized snapshots. A fresh server opened the actual downloaded backup and accepted a new login. Its data matched the captured repository and excluded a later edit. The CLI created and verified pre-upgrade and post-upgrade archives from a test file using the previous release’s schema. No scheduler was installed.

The [architecture review](enterprise-architecture.md) covers measurements and operating limits. See [recovery](recovery.md) for the procedure. The release retains SQLite with full WAL synchronization, a single authoritative server and separate device storage.

### Before a company rollout

1. Run the Windows workflow and a manual install, upgrade and uninstall on a representative managed PC. Confirm private projects survive. Arrange trusted code signing before broad distribution.
2. Pilot with two non-administrator accounts and a staging copy. Test a real network outage, seven-day expiry, reauthentication, permission changes and recovery of pending edits. Validate backups and device replacement procedures.
3. Measure refresh time, memory use and concurrency on a representative large repository. The [synthetic probe](enterprise-architecture.md#measurements) measured response bytes. Exercise full refreshes as well as incremental responses. There is no universal company-size threshold for replacing SQLite.
4. Verify representative AML exports in both directions with the target ARIS release. Compare names, identifiers, assignments, languages, links and layout. Measure equivalent authoring tasks with ARIS users before making comparative speed claims.

The [feature assessment](ARIS-audit.md) uses the existing [research references](01-research.md) and code and test evidence. Vendor pages were blocked from the build environment. No licensed ARIS installation was available. The workbook separates 1.2.0 estimates from the original baseline. Of 45 Designer tasks, 44 have a score. The weighted estimate for those tasks is 76%. Real ARIS XML exchange is excluded until verified. Adjacent product areas are scored separately. No complete feature parity or independently measured usability advantage is claimed.
