# Process Designer comparison with ARIS Designer 10 SR28

Current estimates cover 57 selected tasks in 1.2.0. Baseline and Original tasks preserve the assessment of commit 152aff2. Unverified items are excluded, so denominators can change. docs/01-research.md and docs/03-parity.md reference ARIS Designer 10 SR28 and Architect SR27. Vendor pages were network-blocked. Product boundaries and comparative ease remain provisional.

## Current 1.2.0

| Area | Tasks | Unverified | Weighted task coverage | Missing |
| --- | --- | --- | --- | --- |
| Designer | 45 | 1 | 76% | 5 |
| Architect | 5 | 0 | 29% | 3 |
| Connect | 3 | 0 | 50% | 1 |
| Add-on | 1 | 0 | 50% | 0 |
| Product | 3 | 1 | 75% | 0 |

## Feature audit

| Area | Reference task | Importance | Coverage | Process Designer 1.2.0 | Ease estimate | Action | Priority | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Designer | Place and connect symbols | Critical | 100% | Drag or use keyboard and contextual next symbols | Similar | Retain keyboard shortcuts | Keep | e2e/editing.spec.ts |
| Designer | Smart modeling | Critical | 75% | Allowed next symbols, Simple mode and guided EPC or BPMN creation | Promising | Measure a first model with new authors | P1 | e2e/guided.spec.ts |
| Designer | Shared definition rename | Critical | 100% | Edits propagate. The name editor previews up to three affected models. | Similar | Test a role shared across restricted folders | P1 | packages/web/src/canvas/NameEditor.tsx |
| Designer | Occurrence and definition copies | Critical | 100% | Shortcut hints distinguish reuse from making a new object | Similar | Check naming with first-time authors | P1 | packages/web/src/explorer/menu.tsx |
| Designer | Remove appearance vs delete globally | Critical | 100% | Distinct removal commands | Similar | Show where used before deletion | P1 | e2e/editing.spec.ts |
| Designer | SmartDesign table entry | Critical | 100% | Enter steps before drawing or edit rows alongside the diagram | Promising | Add branches on the canvas | P1 | e2e/guided.spec.ts |
| Designer | Automatic layout | High | 75% | Layered layout for diagram or selection | Unverified | Benchmark dense cross-lane diagrams | P2 | e2e/editing.spec.ts |
| Designer | Undo and redo | Critical | 100% | Inverse operations in the open session | Similar | Retain through connection changes | P0 | e2e/editing.spec.ts |
| Designer | Model selection | High | 75% | Six shortcuts by purpose plus search and preview | Promising | Measure time to select the right notation | P1 | packages/web/src/shell/Guide.tsx |
| Designer | Model assignments | Critical | 100% | Create or assign a detail model and return through parent links | Similar | Check multiple parents across permissions | P1 | packages/web/src/shell/Guide.tsx |
| Designer | Reusable fragments | High | 100% | Save and insert a selection as fresh objects | Similar | Show the copy semantics | P2 | packages/web/src/shell/Dialogs.tsx |
| Designer | Import preview | High | 50% | Clashes and expanded warnings. Undetected losses are still possible. | Limited | Validate unsupported content with real ARIS files | P0 | packages/web/src/shell/Dialogs.tsx |
| Designer | EPC including column display | Critical | 75% | Two EPC types, events, operators and process interfaces | Similar | Verify advanced rules against reference models | P2 | packages/core/src/method/models.ts |
| Designer | BPMN 2.0 collaboration | Critical | 75% | Pools, lanes, tasks, gateways and message flows | Similar | Test additional event semantics | P2 | packages/core/src/method/models.ts |
| Designer | BPMN choreography and conversation | Medium | 0% | No dedicated types | Missing | Assess customer demand | P3 | packages/core/src/method/models.ts |
| Designer | Value chains and function trees | High | 100% | Both types registered with structural links | Similar | Add process landscape starter | P2 | packages/core/src/method/models.ts |
| Designer | Organization charts | High | 75% | Roles, units, positions and people | Similar | Add reporting-line templates | P2 | packages/core/src/method/models.ts |
| Designer | Enterprise data models | Medium | 50% | eERM and terms available | Limited | Expand specialist mappings | P3 | packages/core/src/method/models.ts |
| Designer | IT landscapes | High | 75% | Application and landscape diagrams | Similar | Add dependency shortcuts | P2 | packages/core/src/method/models.ts |
| Designer | Business controls | High | 50% | Risk and control relationships | Limited | Separate modeling from risk workflows | P2 | packages/core/src/method/models.ts |
| Designer | Strategy maps | Medium | 75% | Objectives, indicators and strategy diagrams | Similar | Test scorecard conventions | P3 | packages/core/src/method/models.ts |
| Designer | DMN decision tables | High | 0% | No decision metamodel | Missing | Add decision rules and validation | P2 | packages/core/src/method/models.ts |
| Designer | UML and ArchiMate | Medium | 0% | No dedicated editors | Missing | Prioritize by specialist demand | P3 | packages/core/src/method/models.ts |
| Designer | Attribute definitions | High | 50% | Typed fields cover common data only | Limited | Map required client fields | P2 | packages/web/src/pages/Settings.tsx |
| Designer | Localized content | High | 75% | Localized names and descriptions including Arabic | Similar | Test multilingual interchange | P2 | packages/web/src/pages/Settings.tsx |
| Designer | Translated interface | High | 0% | English controls only | Missing | Add Arabic UI and full RTL layout | P2 | packages/web/src/pages/Settings.tsx |
| Designer | Method filters | High | 75% | Restrict available modeling choices | Similar | Check all entry paths | P1 | packages/web/src/pages/Settings.tsx |
| Designer | Formatting templates | Medium | 75% | Styles and display preferences | Similar | Extend template options | P3 | packages/web/src/pages/Settings.tsx |
| Designer | Find models and objects | High | 100% | Ctrl+K searches repository and open model | Promising | Retain keyboard access | Keep | packages/web/src/shell/CommandPalette.tsx |
| Designer | Favorites | High | 75% | Per-user favorites and recent models in this device profile | Promising | Evaluate cross-device favorites with users | P2 | packages/web/src/lib/library.ts |
| Designer | Semantic checks | Critical | 75% | Errors first, suggested next actions and selected repairs | Promising | Extend safe repairs for recurring errors | P1 | packages/web/src/panels/Issues.tsx |
| Designer | Matrix editing | High | 100% | Cells create repository relationships | Similar | Test bulk operations | P2 | e2e/analysis.spec.ts |
| Designer | Queries | High | 75% | No-code traversal and example queries | Promising | Extend query conditions | P2 | e2e/analysis.spec.ts |
| Designer | Run standard reports | High | 75% | Eight built-in reports including RACI | Limited | Create a report builder | P2 | e2e/analysis.spec.ts |
| Designer | Word reports | Medium | 0% | HTML manuals with print support | Missing | Add DOCX output | P3 | e2e/analysis.spec.ts |
| Designer | Real ARIS XML interchange | Critical | Unverified | Local AML round trip only. Unsupported attributes can be skipped | Unverified | Test both directions against an ARIS server | P1 | e2e/exchange.spec.ts |
| Designer | BPMN file exchange | Critical | 75% | Import external XML and export diagrams | Limited | Add loss detection and vendor fixtures | P2 | e2e/exchange.spec.ts |
| Designer | Excel and CSV exchange | High | 100% | Object tables import and export | Similar | Keep round-trip tests | Keep | e2e/exchange.spec.ts |
| Designer | Print and PDF | Medium | 75% | Browser print with page sizing | Similar | Test Windows printing | P2 | e2e/exchange.spec.ts |
| Designer | Image export | Medium | 100% | SVG and PNG | Similar | Maintain renderer tests | Keep | e2e/exchange.spec.ts |
| Designer | EPC to BPMN conversion | High | 75% | Shared definitions across diagrams | Promising | Check complex gateways | P2 | e2e/exchange.spec.ts |
| Designer | Versions and comparison | Critical | 100% | Create, compare and restore model versions | Similar | Preserve references in reviews | P0 | e2e/governance.spec.ts |
| Designer | Folder permissions | Critical | 75% | Five folder levels with role caps | Limited | Check changed rights on reconnect | P0 | e2e/governance.spec.ts |
| Designer | Object and model locks | Critical | 100% | Ownership enforced for ordinary editors | Similar | Recheck on reconnect | P0 | packages/server/test/server.test.ts |
| Designer | Change history | High | 75% | Transaction history with inverse edits | Similar | Show conflict resolutions | P2 | packages/server/test/server.test.ts |
| Architect | Scripted reports and macros | Medium | 0% | Commands and REST API only | Missing | Prefer a constrained report builder | P3 | packages/core/src/commands/registry.ts |
| Architect | Custom symbol editor | Medium | 0% | Style changes only | Missing | Evaluate user-defined symbols | P3 | packages/core/src/commands/registry.ts |
| Architect | Merge and consolidation | High | 75% | GUID merge and duplicate consolidation | Similar | Audit overwrite preview | P2 | packages/core/src/commands/registry.ts |
| Architect | Single sign-on | High | 0% | Local accounts and tokens | Missing | Evaluate OIDC | P2 | packages/server/src/accounts.ts |
| Architect | Function privileges | High | 50% | Three roles plus folder access | Limited | Add granular policy options | P2 | packages/server/src/accounts.ts |
| Connect | Published reading portal | Critical | 75% | A selected publication retains its definitions while a new draft is edited | Similar | Test cross-links on migrated data and a company reader role | P0 | scripts/practice-test.mjs |
| Connect | Approval routing | Critical | 50% | Second-person policy and changed content checks. Open reviews block fresh drafts. | Limited | Test delegation and escalation needs | P1 | packages/server/test/server.test.ts |
| Connect | Notifications | Medium | 0% | No email delivery | Missing | Add subscriptions | P3 | packages/server/src/live.ts |
| Add-on | Process simulation | Medium | 50% | Duration, people and costs without calendars | Limited | Add shifts and capacity planning | P3 | packages/core/src/simulate/engine.ts |
| Product | Live collaboration | High | 75% | Optimistic transactions with peer presence | Unverified | Test larger teams | P2 | packages/web/src/lib/workspace.ts |
| Product | Offline persistence | Critical | 75% | Private saves and encrypted company downloads survive restart. Automatic retry and field conflict review. | Promising | Validate Windows keys, session expiry and a real network outage | P0 | scripts/desktop-test.mjs |
| Product | Windows installation | Critical | Unverified | Unsigned per-user x64 installer built. Native Windows usage still needs validation. | Unverified | Verify install, upgrade, uninstall and signing on Windows | P0 | .github/workflows/windows.yml |

## Baseline

| Area | Tasks | Unverified | Weighted task coverage | Missing |
| --- | --- | --- | --- | --- |
| Designer | 45 | 1 | 74% | 6 |
| Architect | 5 | 0 | 29% | 3 |
| Connect | 3 | 0 | 40% | 1 |
| Add-on | 1 | 0 | 50% | 0 |
| Product | 3 | 0 | 20% | 2 |

## Original tasks

| Area | Reference task | Importance | Coverage | Process Designer at 152aff2 | Ease estimate | Original action | Priority | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Designer | Place and connect symbols | Critical | 100% | Drag or use keyboard and contextual next symbols | Similar | Retain keyboard shortcuts | Keep | e2e/editing.spec.ts |
| Designer | Smart modeling | Critical | 75% | Palette and mini toolbar offer allowed symbols | Promising | Add a beginner view | P1 | e2e/editing.spec.ts |
| Designer | Shared definition rename | Critical | 100% | Rename propagates across occurrences | Similar | Preview affected models | P1 | e2e/editing.spec.ts |
| Designer | Occurrence and definition copies | Critical | 100% | Separate shortcuts preserve or replace identity | Similar | Explain each option | P1 | e2e/editing.spec.ts |
| Designer | Remove appearance vs delete globally | Critical | 100% | Distinct removal commands | Similar | Show where used before deletion | P1 | e2e/editing.spec.ts |
| Designer | SmartDesign table entry | Critical | 100% | Enter and edit process steps alongside the diagram | Promising | Guide first-time authors | P1 | e2e/editing.spec.ts |
| Designer | Automatic layout | High | 75% | Layered layout for diagram or selection | Unverified | Benchmark dense cross-lane diagrams | P2 | e2e/editing.spec.ts |
| Designer | Undo and redo | Critical | 100% | Inverse operations in the open session | Similar | Retain through connection changes | P0 | e2e/editing.spec.ts |
| Designer | Model selection | High | 75% | Grouped types with search and preview | Similar | Recommend by purpose | P1 | packages/web/src/shell/Dialogs.tsx |
| Designer | Model assignments | Critical | 100% | Create or assign a detail model | Similar | Add direct return to parent | P1 | packages/web/src/shell/Dialogs.tsx |
| Designer | Reusable fragments | High | 100% | Save and insert a selection as fresh objects | Similar | Show the copy semantics | P2 | packages/web/src/shell/Dialogs.tsx |
| Designer | Import preview | High | 50% | Clash count and collapsible warnings | Limited | Surface data loss before import | P1 | packages/web/src/shell/Dialogs.tsx |
| Designer | EPC including column display | Critical | 75% | Two EPC types, events, operators and process interfaces | Similar | Verify advanced rules against reference models | P2 | packages/core/src/method/models.ts |
| Designer | BPMN 2.0 collaboration | Critical | 75% | Pools, lanes, tasks, gateways and message flows | Similar | Test additional event semantics | P2 | packages/core/src/method/models.ts |
| Designer | BPMN choreography and conversation | Medium | 0% | No dedicated types | Missing | Assess customer demand | P3 | packages/core/src/method/models.ts |
| Designer | Value chains and function trees | High | 100% | Both types registered with structural links | Similar | Add process landscape starter | P2 | packages/core/src/method/models.ts |
| Designer | Organization charts | High | 75% | Roles, units, positions and people | Similar | Add reporting-line templates | P2 | packages/core/src/method/models.ts |
| Designer | Enterprise data models | Medium | 50% | eERM and terms available | Limited | Expand specialist mappings | P3 | packages/core/src/method/models.ts |
| Designer | IT landscapes | High | 75% | Application and landscape diagrams | Similar | Add dependency shortcuts | P2 | packages/core/src/method/models.ts |
| Designer | Business controls | High | 50% | Risk and control relationships | Limited | Separate modeling from risk workflows | P2 | packages/core/src/method/models.ts |
| Designer | Strategy maps | Medium | 75% | Objectives, indicators and strategy diagrams | Similar | Test scorecard conventions | P3 | packages/core/src/method/models.ts |
| Designer | DMN decision tables | High | 0% | No decision metamodel | Missing | Add decision rules and validation | P2 | packages/core/src/method/models.ts |
| Designer | UML and ArchiMate | Medium | 0% | No dedicated editors | Missing | Prioritize by specialist demand | P3 | packages/core/src/method/models.ts |
| Designer | Attribute definitions | High | 50% | Typed fields cover common data only | Limited | Map required client fields | P2 | packages/web/src/pages/Settings.tsx |
| Designer | Localized content | High | 75% | Localized names and descriptions including Arabic | Similar | Test multilingual interchange | P2 | packages/web/src/pages/Settings.tsx |
| Designer | Translated interface | High | 0% | English controls only | Missing | Add Arabic UI and full RTL layout | P2 | packages/web/src/pages/Settings.tsx |
| Designer | Method filters | High | 75% | Restrict available modeling choices | Similar | Check all entry paths | P1 | packages/web/src/pages/Settings.tsx |
| Designer | Formatting templates | Medium | 75% | Styles and display preferences | Similar | Extend template options | P3 | packages/web/src/pages/Settings.tsx |
| Designer | Find models and objects | High | 100% | Ctrl+K searches repository and open model | Promising | Retain keyboard access | Keep | packages/web/src/shell/CommandPalette.tsx |
| Designer | Favorites | High | 0% | No personal pinned list | Missing | Store per user and database | P1 | packages/web/src/shell/CommandPalette.tsx |
| Designer | Semantic checks | Critical | 75% | Live issues, explanations and selected repairs | Promising | Group by severity and show next action | P1 | e2e/analysis.spec.ts |
| Designer | Matrix editing | High | 100% | Cells create repository relationships | Similar | Test bulk operations | P2 | e2e/analysis.spec.ts |
| Designer | Queries | High | 75% | No-code traversal and example queries | Promising | Extend query conditions | P2 | e2e/analysis.spec.ts |
| Designer | Run standard reports | High | 75% | Eight built-in reports including RACI | Limited | Create a report builder | P2 | e2e/analysis.spec.ts |
| Designer | Word reports | Medium | 0% | HTML manuals with print support | Missing | Add DOCX output | P3 | e2e/analysis.spec.ts |
| Designer | Real ARIS XML interchange | Critical | Unverified | Local AML round trip only. Unsupported attributes can be skipped | Unverified | Test both directions against an ARIS server | P1 | e2e/exchange.spec.ts |
| Designer | BPMN file exchange | Critical | 75% | Import external XML and export diagrams | Limited | Add loss detection and vendor fixtures | P2 | e2e/exchange.spec.ts |
| Designer | Excel and CSV exchange | High | 100% | Object tables import and export | Similar | Keep round-trip tests | Keep | e2e/exchange.spec.ts |
| Designer | Print and PDF | Medium | 75% | Browser print with page sizing | Similar | Test Windows printing | P2 | e2e/exchange.spec.ts |
| Designer | Image export | Medium | 100% | SVG and PNG | Similar | Maintain renderer tests | Keep | e2e/exchange.spec.ts |
| Designer | EPC to BPMN conversion | High | 75% | Shared definitions across diagrams | Promising | Check complex gateways | P2 | e2e/exchange.spec.ts |
| Designer | Versions and comparison | Critical | 100% | Create, compare and restore model versions | Similar | Preserve references in reviews | P0 | e2e/governance.spec.ts |
| Designer | Folder permissions | Critical | 75% | Five folder levels with role caps | Limited | Check changed rights on reconnect | P0 | e2e/governance.spec.ts |
| Designer | Object and model locks | Critical | 100% | Ownership enforced for ordinary editors | Similar | Recheck on reconnect | P0 | packages/server/test/server.test.ts |
| Designer | Change history | High | 75% | Transaction history with inverse edits | Similar | Show conflict resolutions | P2 | packages/server/test/server.test.ts |
| Architect | Scripted reports and macros | Medium | 0% | Commands and REST API only | Missing | Prefer a constrained report builder | P3 | packages/core/src/commands/registry.ts |
| Architect | Custom symbol editor | Medium | 0% | Style changes only | Missing | Evaluate user-defined symbols | P3 | packages/core/src/commands/registry.ts |
| Architect | Merge and consolidation | High | 75% | GUID merge and duplicate consolidation | Similar | Audit overwrite preview | P2 | packages/core/src/commands/registry.ts |
| Architect | Single sign-on | High | 0% | Local accounts and tokens | Missing | Evaluate OIDC | P2 | packages/server/src/accounts.ts |
| Architect | Function privileges | High | 50% | Three roles plus folder access | Limited | Add granular policy options | P2 | packages/server/src/accounts.ts |
| Connect | Published reading portal | Critical | 50% | Snapshots and search. Shared definitions can drift between publications | Limited | Protect review and publication snapshots | P0 | packages/server/src/live.ts |
| Connect | Approval routing | Critical | 50% | Optional second person and reviewer selection | Limited | Verify reviewed content before publishing | P0 | packages/server/src/live.ts |
| Connect | Notifications | Medium | 0% | No email delivery | Missing | Add subscriptions | P3 | packages/server/src/live.ts |
| Add-on | Process simulation | Medium | 50% | Duration, people and costs without calendars | Limited | Add shifts and capacity planning | P3 | packages/core/src/simulate/engine.ts |
| Product | Live collaboration | High | 75% | Optimistic transactions with peer presence | Unverified | Test larger teams | P2 | packages/web/src/lib/workspace.ts |
| Product | Offline persistence | Critical | 0% | Queue lost when the window closes | Missing | Persist drafts and detect conflicts | P0 | packages/web/src/lib/workspace.ts |
| Product | Windows installation | Critical | 0% | Browser distribution only | Missing | Package local UI with Electron | P0 | packages/web/src/lib/workspace.ts |

## Release changes

| Priority | Workflow | What changed after 152aff2 | Remaining limit or next validation | Evidence |
| --- | --- | --- | --- | --- |
| P0 | Private projects | SQLite saves edits on this computer, including across restarts. | Use an encrypted Windows volume for sensitive private projects. | packages/desktop/vault.cjs |
| P0 | Private recovery | Save and validate a project backup. Restore as a new draft. Archive or unarchive a project. | Backups are unencrypted. The restore limit is 64 MiB. | packages/web/src/lib/privateProject.ts |
| P0 | Reader isolation | Start a new draft and edit it while the portal retains the published text. | Use a current server. A pending review must close first. | packages/server/test/server.test.ts |
| P1 | Practice workspace | Try the guided editor, outage, restart and reading portal without credentials. | Local practice cannot validate a real network, managed device or account. | scripts/practice-test.mjs |
| P0 | Link a project | Choose a writable parent. A new folder receives independent drafts. | The private original stays separate. Link only once per copy. | packages/web/src/pages/Desktop.tsx |
| P0 | Company offline access | Admin opt-in, encrypted download and pending changes, seven days per sign-in. | Revocation takes effect on contact or at expiry. Check native Windows storage. | packages/desktop/main.cjs |
| P0 | Automatic sync | Ordered retries, duplicate detection and comparisons of changed fields. | A conflict holds later edits. Undo history ends when the workspace closes. | packages/web/src/lib/desktop.ts |
| P0 | Permissions and locks | The server rechecks current permissions, locks and review state. | Restore rights before retrying rejected work. | packages/server/src/sync.ts |
| P0 | Approvals and publishing | Reject changed review content and preserve the selected publication’s definitions. | Managers may publish drafts directly unless a second person is required. | packages/server/test/server.test.ts |
| P0 | Windows packaging | Electron and a per-user x64 installer with an uninstaller. | Unsigned. Windows installation and OS encryption require native verification. | .github/workflows/windows.yml |
| P1 | Choose a model | Six purpose shortcuts and a step-by-step EPC or BPMN starter. | The starter creates linear flows. Add branching on the canvas. | packages/web/src/shell/Guide.tsx |
| P1 | Simple mode and navigation | Hide selected advanced tools, return to parent models and pin favorites. | Favorites and recent model IDs stay in the local profile. | e2e/guided.spec.ts |
| P1 | Shared changes | Rename shows up to three model names. Copy shortcuts explain reuse. Existing global deletion preview lists affected models. | Only visible occurrences can be enumerated. | packages/web/src/canvas/NameEditor.tsx |
| P1 | Checks and imports | Show errors first, suggest next steps and expand file warnings. | Import warnings depend on the parser detecting the issue. | packages/web/src/panels/Issues.tsx |
| P1 | Method filters | The starter checks enabled types and the generated diagram’s symbols and connections. | Additional entry points need a full filter audit. | packages/web/src/shell/Guide.tsx |
| P1 | ARIS XML | Retained the internal round trip test. | A real ARIS export and import are still unverified. | e2e/exchange.spec.ts |

## Roadmap

| Priority | Area | Task | Action |
| --- | --- | --- | --- |
| P0 | Designer | Undo and redo | Retain through connection changes |
| P0 | Designer | Import preview | Validate unsupported content with real ARIS files |
| P0 | Designer | Versions and comparison | Preserve references in reviews |
| P0 | Designer | Folder permissions | Check changed rights on reconnect |
| P0 | Designer | Object and model locks | Recheck on reconnect |
| P0 | Connect | Published reading portal | Test cross-links on migrated data and a company reader role |
| P0 | Product | Offline persistence | Validate Windows keys, session expiry and a real network outage |
| P0 | Product | Windows installation | Verify install, upgrade, uninstall and signing on Windows |
| P1 | Designer | Smart modeling | Measure a first model with new authors |
| P1 | Designer | Shared definition rename | Test a role shared across restricted folders |
| P1 | Designer | Occurrence and definition copies | Check naming with first-time authors |
| P1 | Designer | Remove appearance vs delete globally | Show where used before deletion |
| P1 | Designer | SmartDesign table entry | Add branches on the canvas |
| P1 | Designer | Model selection | Measure time to select the right notation |
| P1 | Designer | Model assignments | Check multiple parents across permissions |
| P1 | Designer | Method filters | Check all entry paths |
| P1 | Designer | Semantic checks | Extend safe repairs for recurring errors |
| P1 | Designer | Real ARIS XML interchange | Test both directions against an ARIS server |
| P1 | Connect | Approval routing | Test delegation and escalation needs |
| P2 | Designer | Automatic layout | Benchmark dense cross-lane diagrams |
| P2 | Designer | Reusable fragments | Show the copy semantics |
| P2 | Designer | EPC including column display | Verify advanced rules against reference models |
| P2 | Designer | BPMN 2.0 collaboration | Test additional event semantics |
| P2 | Designer | Value chains and function trees | Add process landscape starter |
| P2 | Designer | Organization charts | Add reporting-line templates |
| P2 | Designer | IT landscapes | Add dependency shortcuts |
| P2 | Designer | Business controls | Separate modeling from risk workflows |
| P2 | Designer | DMN decision tables | Add decision rules and validation |
| P2 | Designer | Attribute definitions | Map required client fields |
| P2 | Designer | Localized content | Test multilingual interchange |
| P2 | Designer | Translated interface | Add Arabic UI and full RTL layout |
| P2 | Designer | Favorites | Evaluate cross-device favorites with users |
| P2 | Designer | Matrix editing | Test bulk operations |
| P2 | Designer | Queries | Extend query conditions |
| P2 | Designer | Run standard reports | Create a report builder |
| P2 | Designer | BPMN file exchange | Add loss detection and vendor fixtures |
| P2 | Designer | Print and PDF | Test Windows printing |
| P2 | Designer | EPC to BPMN conversion | Check complex gateways |
| P2 | Designer | Change history | Show conflict resolutions |
| P2 | Architect | Merge and consolidation | Audit overwrite preview |
| P2 | Architect | Single sign-on | Evaluate OIDC |
| P2 | Architect | Function privileges | Add granular policy options |
| P2 | Product | Live collaboration | Test larger teams |
| P3 | Designer | BPMN choreography and conversation | Assess customer demand |
| P3 | Designer | Enterprise data models | Expand specialist mappings |
| P3 | Designer | Strategy maps | Test scorecard conventions |
| P3 | Designer | UML and ArchiMate | Prioritize by specialist demand |
| P3 | Designer | Formatting templates | Extend template options |
| P3 | Designer | Word reports | Add DOCX output |
| P3 | Architect | Scripted reports and macros | Prefer a constrained report builder |
| P3 | Architect | Custom symbol editor | Evaluate user-defined symbols |
| P3 | Connect | Notifications | Add subscriptions |
| P3 | Add-on | Process simulation | Add shifts and capacity planning |

## Task comparison

| Workflow | Product steps | Measured unit | ARIS comparison |
| --- | --- | --- | --- |
| Quick modeling | Type a name and press Tab to extend | One key after naming | Need equivalent ARIS task recording |
| Find a model | Ctrl+K, type query, select result | One shortcut and one selection | Need equivalent ARIS task recording |
| Repair missing start event | Open Checks and choose Add start event | Two clicks from canvas when fix exists | Need equivalent ARIS task recording |
| Edit as a table | Switch to Steps and edit a cell | One view choice before editing | Need equivalent ARIS task recording |
| Import unsupported content | Choose file, inspect notes, decide whether to proceed | One loss decision plus one merge choice on clashes | Need real AML and ARIS access |

## Models

| Model | View | Family | Use | Source ID |
| --- | --- | --- | --- | --- |
| Value-added chain diagram | Process | chain | Process landscape: the main processes and how they build on each other | vacd |
| Event-driven process chain (EPC) | Process | epc | Detailed business process with events, functions, rules and everything they use | epc |
| EPC (column display) | Process | epc | EPC with a column for each role, unit or system. The column decides who carries out a function | epcLanes |
| BPMN 2.0 collaboration diagram | Process | bpmn | Process in the BPMN 2.0 standard, with pools, lanes and message flows | bpmn |
| Function tree | Process | tree | Breaks a function down into its parts | functionTree |
| Function allocation diagram | Process | fad | Everything one function needs: roles, data, systems, risks. Keeps the process itself readable | fad |
| Organisational chart | Organisation | org | Units, positions, people and roles | orgChart |
| Data model (eERM) | Data | data | Entity types, their relationships and attributes | dataModel |
| Technical terms model | Data | data | Shared business vocabulary and how the terms relate | terms |
| Information carrier diagram | Data | data | Documents and files, and the information they carry | infoCarriers |
| Knowledge structure diagram | Data | other | Knowledge categories, and who or what holds them | knowledgeMap |
| Application system diagram | Application | other | Structure of an application: modules, IT functions, data and infrastructure | applications |
| IT landscape | Application | other | Applications by domain and the data flowing between them | itLandscape |
| Objective diagram | Strategy | other | Objectives, success factors and what contributes to them | objectives |
| Strategy map (balanced scorecard) | Strategy | other | Cause-and-effect chain of objectives across scorecard perspectives | strategyMap |
| KPI allocation diagram | Strategy | other | Indicators, what they measure and who owns them | kpiTree |
| Capability map | Strategy | other | What the organisation can do, and which systems enable it | capabilityMap |
| Business controls diagram | Risk | other | Risks, the controls that reduce them, owners and regulations | riskControl |
| Customer journey map | Customer | other | Touchpoints along the stages of a customer journey, with feelings and channels | journey |
| Product/service tree | Product | tree | Products and services and what they consist of | productTree |
| Matrix model | Structure | matrix | Relationships between two sets of objects, edited as a table | matrix |
| General diagram | Structure | other | No restrictions. Useful for sketches and for imported models without an equivalent type | general |

## Symbols

| Name | ID | Type or group | AML mapping in code |
| --- | --- | --- | --- |
| Function | function | function | ST_FUNC |
| Process interface | processInterface | function | ST_PRCS_IF |
| System function | systemFunction | function | ST_SYS_FUNC_ACT |
| Value-added chain | valueChain | function | ST_VAL_ADD_CHN_SML_2 |
| Value-added chain start | valueChainStart | function | ST_VAL_ADD_CHN_SML_1 |
| Event | event | event | ST_EV |
| XOR rule | ruleXor | rule | ST_OPR_XOR_1 |
| AND rule | ruleAnd | rule | ST_OPR_AND_1 |
| OR rule | ruleOr | rule | ST_OPR_OR_1 |
| Organisational unit | orgUnit | orgUnit | ST_ORG_UNIT_1 |
| Organisational unit type | orgUnitType | orgUnitType | ST_ORG_UNIT_TYPE_1 |
| Position | position | position | ST_POS |
| Role | role | role | ST_EMPL_TYPE |
| Person | person | person | ST_PERS_INT |
| External person | personExternal | person | ST_PERS_EXT |
| Group | group | group | ST_GRP |
| Location | location | location | ST_LOC |
| Document | document | infoCarrier | ST_DOC |
| File | file | infoCarrier | ST_FILE |
| E-mail | email | infoCarrier | ST_EMAIL |
| Telephone | phone | infoCarrier | ST_PHONE |
| Folder | folder | infoCarrier | ST_FOLDER |
| Record or list | record | infoCarrier | ST_LOG_BOOK |
| Business object | cluster | cluster | ST_CLST |
| Entity type | entity | entity | ST_ENT_TYPE |
| Relationship type | erRelationship | erRelationship | ST_RELSHP_TYPE |
| ERM attribute | erAttribute | erAttribute | ST_ERM_ATTR |
| Technical term | term | term | ST_TECH_TRM |
| Knowledge category | knowledge | knowledge | ST_KNWLDG_CAT_1 |
| Application system | application | application | ST_APPL_SYS_TYPE |
| Module | module | module | ST_MOD_TYPE |
| IT function | itFunction | itFunction | ST_IT_FUNC_TYPE |
| Hardware component | hardware | hardware | ST_HW_CMP_TYPE |
| Architecture domain | domain | domain | ST_ARCH_ELEMENT |
| Product or service | product | product | ST_PERFORM |
| Objective | objective | objective | ST_OBJCTV |
| Critical success factor | successFactor | successFactor | ST_CRIT_FCT |
| Key performance indicator | kpi | kpi | ST_KPI |
| Initiative | initiative | initiative | ST_MEASURE |
| Perspective | perspective | perspective | ST_PERSPECTIVE |
| Capability | capability | capability | ST_CAPABILITY |
| Capability area | capabilityGroup | capability | ST_CAPABILITY_GRP |
| Risk | risk | risk | ST_RISK_1 |
| Control | control | control | ST_CONTR |
| Policy | policy | policy | ST_POLICY |
| Regulation | regulation | regulation | ST_REQUIREMENT |
| Business rule | businessRule | businessRule | ST_BUSINESS_RULE |
| Journey stage | stage | stage | ST_CUST_JRNY_STAGE |
| Customer touchpoint | touchpoint | touchpoint | ST_CUST_TOUCHPT |
| Channel | channel | channel | ST_DISTR_CHNL |
| Organisational unit lane | orgLane | orgUnit | ST_ORG_UNIT_LANE |
| Role lane | roleLane | role | ST_ROLE_LANE |
| System lane | systemLane | application | ST_APPL_SYS_LANE |
| Pool | bpmnPool | pool | ST_BPMN_POOL_1 |
| Lane | bpmnLane | lane | ST_BPMN_LANE_1 |
| Organisational unit lane | bpmnOrgLane | orgUnit | ST_BPMN_ORG_UNIT_LANE |
| Role lane | bpmnRoleLane | role | ST_BPMN_ROLE_LANE |
| System lane | bpmnSystemLane | application | ST_BPMN_APPL_SYS_LANE |
| Task | bpmnTask | function | ST_BPMN_TASK |
| User task | bpmnUserTask | function | ST_USER_TASK |
| Service task | bpmnServiceTask | function | ST_BPMN_SERVICE_TASK |
| Manual task | bpmnManualTask | function | ST_MANUAL_TASK |
| Send task | bpmnSendTask | function | ST_SEND_TASK |
| Receive task | bpmnReceiveTask | function | ST_RECEIVE_TASK |
| Script task | bpmnScriptTask | function | ST_SCRIPT_TASK |
| Business rule task | bpmnRuleTask | function | ST_BUSINESS_RULE_TASK |
| Call activity | bpmnCallActivity | function | ST_BPMN_CALL_ACTIVITY |
| Subprocess (collapsed) | bpmnSubprocess | function | ST_BPMN_SUB_PROCESS_COLLAPSED |
| Subprocess (expanded) | bpmnSubprocessOpen | function | ST_BPMN_SUBPROCESS |
| Start event | bpmnStart | event | ST_BPMN_START_EVENT |
| Message start event | bpmnStartMessage | event | ST_BPMN_MESSAGE_START_EVENT |
| Timer start event | bpmnStartTimer | event | ST_BPMN_TIMER_START_EVENT |
| Conditional start event | bpmnStartConditional | event | ST_BPMN_RULE_START_EVENT |
| Signal start event | bpmnStartSignal | event | ST_BPMN_SIGNAL_START_EVENT |
| Intermediate event | bpmnIntermediate | event | ST_BPMN_INTERMEDIATE_EVENT |
| Message catch event | bpmnCatchMessage | event | ST_BPMN_MESSAGE_INTERMEDIATE_CATCH |
| Timer catch event | bpmnCatchTimer | event | ST_BPMN_TIMER_INTERMEDIATE_EVENT |
| Conditional catch event | bpmnCatchConditional | event | ST_BPMN_RULE_INTERMEDIATE_EVENT |
| Signal catch event | bpmnCatchSignal | event | ST_BPMN_SIGNAL_INTERMEDIATE_EVENT |
| Error boundary event | bpmnCatchError | event | ST_BPMN_ERROR_INTERMEDIATE_EVENT |
| Escalation boundary event | bpmnCatchEscalation | event | ST_BPMN_ESCALATION_INTERMEDIATE_CATCH |
| Message throw event | bpmnThrowMessage | event | ST_BPMN_MESSAGE_INTERMEDIATE_THROW |
| Signal throw event | bpmnThrowSignal | event | ST_BPMN_SIGNAL_INTERMEDIATE_THROW |
| Escalation throw event | bpmnThrowEscalation | event | ST_BPMN_ESCALATION_INTERMEDIATE_THROW |
| Link catch event | bpmnLinkCatch | event | ST_BPMN_LINK_INTERMEDIATE_CATCH |
| Link throw event | bpmnLinkThrow | event | ST_BPMN_LINK_INTERMEDIATE_THROW |
| End event | bpmnEnd | event | ST_BPMN_END_EVENT |
| Message end event | bpmnEndMessage | event | ST_BPMN_MESSAGE_END_EVENT |
| Error end event | bpmnEndError | event | ST_BPMN_ERROR_END_EVENT |
| Signal end event | bpmnEndSignal | event | ST_BPMN_SIGNAL_END_EVENT |
| Escalation end event | bpmnEndEscalation | event | ST_BPMN_ESCALATION_END |
| Terminate end event | bpmnEndTerminate | event | ST_BPMN_TERMINATE_END_EVENT |
| Exclusive gateway | bpmnXor | rule | ST_BPMN_RULE_XOR_3 |
| Parallel gateway | bpmnAnd | rule | ST_BPMN_RULE_AND_1 |
| Inclusive gateway | bpmnOr | rule | ST_BPMN_RULE_OR_1 |
| Event-based gateway | bpmnEventGateway | rule | ST_BPMN_RULE_XOR_4 |
| Complex gateway | bpmnComplex | rule | ST_BPMN_RULE_COMPLEX_1 |
| Data object | bpmnData | cluster | ST_BPMN_DATA_OBJECT |
| Data input | bpmnDataInput | cluster | ST_BPMN_DATA_INPUT |
| Data output | bpmnDataOutput | cluster | ST_BPMN_DATA_OUTPUT |
| Data store | bpmnDataStore | cluster | ST_BPMN_DATA_STORE |
| Text annotation | bpmnAnnotation | annotation | ST_BPMN_ANNOTATION_1 |
| Other object | generic | generic | ST_GENERIC |

## Objects

| Name | ID | Type or group | AML mapping in code |
| --- | --- | --- | --- |
| Function | function | Process | OT_FUNC |
| Event | event | Process | OT_EVT |
| Rule | rule | Process | OT_RULE |
| Organisational unit | orgUnit | Organisation | OT_ORG_UNIT |
| Organisational unit type | orgUnitType | Organisation | OT_ORG_UNIT_TYPE |
| Position | position | Organisation | OT_POS |
| Role | role | Organisation | OT_PERS_TYPE |
| Person | person | Organisation | OT_PERS |
| Group | group | Organisation | OT_GRP |
| Location | location | Organisation | OT_LOC |
| Information carrier | infoCarrier | Data | OT_INFO_CARR |
| Business object | cluster | Data | OT_CLST |
| Entity type | entity | Data | OT_ENT_TYPE |
| Relationship type | erRelationship | Data | OT_RELSHP_TYPE |
| ERM attribute | erAttribute | Data | OT_ERM_ATTR |
| Technical term | term | Data | OT_TECH_TRM |
| Knowledge category | knowledge | Data | OT_KNWLDG_CAT |
| Text annotation | annotation | Structure | OT_BPMN_ANNOTATION |
| Application system | application | Application | OT_APPL_SYS_TYPE |
| Module | module | Application | OT_MOD_TYPE |
| IT function | itFunction | Application | OT_IT_FUNC_TYPE |
| Hardware component | hardware | Application | OT_HW_CMP_TYPE |
| Architecture domain | domain | Application | OT_ARCH_ELEMENT |
| Product or service | product | Product | OT_PERF |
| Objective | objective | Strategy | OT_OBJECTIVE |
| Critical success factor | successFactor | Strategy | OT_CRIT_FCT |
| Key performance indicator | kpi | Strategy | OT_KPI |
| Initiative | initiative | Strategy | OT_MEASURE |
| Perspective | perspective | Strategy | OT_PERSPECTIVE |
| Capability | capability | Strategy | OT_CAPABILITY |
| Risk | risk | Risk | OT_RISK |
| Control | control | Risk | OT_CONTROL |
| Policy | policy | Risk | OT_POLICY |
| Regulation | regulation | Risk | OT_REQUIREMENT |
| Business rule | businessRule | Risk | OT_BUSINESS_RULE |
| Journey stage | stage | Customer | OT_CUST_JRNY_STAGE |
| Customer touchpoint | touchpoint | Customer | OT_CUST_TOUCHPT |
| Channel | channel | Customer | OT_DISTR_CHNL |
| Pool | pool | Structure | OT_BPMN_POOL |
| Lane | lane | Structure | OT_BPMN_LANE |
| Other object | generic | Structure | OT_GENERIC |

## Connections

| Name | ID | Type or group | AML mapping in code |
| --- | --- | --- | --- |
| activates | activates | flow | CT_ACTIV_1 |
| creates | creates | flow | CT_CRT_1 |
| is predecessor of | precedes | flow | CT_IS_PREDEC_OF_1 |
| leads to | leadsToRule | flow | CT_LEADS_TO_1 |
| leads to | leadsToEvent | flow | CT_LEADS_TO_2 |
| is evaluated by | evaluatedBy | flow | CT_IS_EVAL_BY_1 |
| links | links | flow | CT_LNK_2 |
| occurs before | occursBefore | flow | CT_OCC_BEFORE_1 |
| sends message to | messageFlow | message | CT_BPMN_MESSAGE_FLOW |
| executes | executes | resp | CT_EXEC_1 |
| is accountable for | accountableFor | resp | CT_IS_TECH_RESP_1 |
| decides on | decidesOn | resp | CT_DECID_ON |
| is consulted on | consultedOn | resp | CT_HAS_CONSLT_ROLE_IN_1 |
| must be informed about | informedAbout | resp | CT_MUST_BE_INFO_ABT_1 |
| contributes to | contributesTo | resp | CT_CONTR_TO_1 |
| is input for | inputFor | data | CT_IS_INP_FOR |
| has output | hasOutput | data | CT_HAS_OUT |
| provides input for | providesInput | data | CT_PROV_INP_FOR |
| creates output to | createsOutput | data | CT_CRT_OUT_TO |
| lies on | liesOn | data | CT_LIES_ON |
| is data source of | holdsData | data | CT_DATA_SRC_OF |
| supports | supports | it | CT_CAN_SUPP_1 |
| encompasses | encompassesModule | it | CT_CAN_SUBS_1 |
| sends data to | exchangesData | it | CT_SENDS_2 |
| uses | uses | it | CT_USE_1 |
| is responsible for | responsibleForSystem | it | CT_IS_RESP_FOR |
| runs on | runsOn | it | CT_RUNS_ON |
| is located at | locatedAt | org | CT_IS_LOC_AT |
| is composed of | composedOf | org | CT_IS_CRT_BY |
| is superior of | superiorOf | org | CT_IS_DISC_SUPER |
| is technical superior of | technicalSuperiorOf | org | CT_IS_TECH_SUPER |
| is manager of | managerOf | org | CT_IS_ORG_MNGR_FOR |
| occupies | occupies | org | CT_OCCUPIES |
| performs | performsRole | org | CT_PERFORMS |
| belongs to | belongsTo | org | CT_BELONGS_TO_1 |
| is generalisation of | generalises | org | CT_IS_GENERAL_OF |
| is process-oriented superior of | processSuperior | hier | CT_IS_PRCS_ORNT_SUPER |
| occurs at | occursAt | risk | CT_OCCURS_AT |
| reduces | mitigates | risk | CT_REDUCES |
| is carried out at | performedAt | risk | CT_IS_CARR_OUT_AT |
| is owner of | ownsRisk | risk | CT_IS_OWN_OF |
| carries out | performsControl | risk | CT_CARRIES_OUT |
| governs | governs | risk | CT_AFFECTS |
| requires | requires | risk | CT_REQUIRES |
| supports | contributesToObjective | strategy | CT_SUPPORT_OBJ |
| influences | influences | strategy | CT_HAS_INFL_ON |
| is sub-objective of | subObjective | strategy | CT_BELONGS_TO_OBJ |
| is critical for | criticalFor | strategy | CT_IS_CRIT_FCT_FOR |
| measures | measures | strategy | CT_MSRS |
| is responsible for | ownsObjective | strategy | CT_IS_RESP_FOR_OBJ |
| belongs to | inPerspective | strategy | CT_BELONGS_TO_PERSP |
| realises | realizes | capability | CT_REALIZES |
| encompasses | hasSubCapability | capability | CT_ENCOMP_CAP |
| enables | enables | capability | CT_ENABLES |
| belongs to | inDomain | capability | CT_BELONGS_TO_DOM |
| has output | hasProduct | product | CT_HAS_OUT_PERF |
| is input for | productInput | product | CT_IS_INP_FOR_PERF |
| consists of | partOfProduct | product | CT_CONS_OF |
| requires | needsKnowledge | knowledge | CT_REQ_KNWLDG |
| disposes of | hasKnowledge | knowledge | CT_DISPOSES_OF |
| encompasses | subKnowledge | knowledge | CT_ENCOMP_KNWLDG |
| is followed by | touchpointBefore | cx | CT_TOUCHPT_PREDEC |
| belongs to | inStage | cx | CT_BELONGS_TO_STAGE |
| uses | usesChannel | cx | CT_USES_CHNL |
| is responsible for | ownsTouchpoint | cx | CT_OWNS_TOUCHPT |
| supports | servesTouchpoint | cx | CT_SERVES_TOUCHPT |
| improves | improves | cx | CT_IMPROVES |
| participates in | participatesIn | erm | CT_CONN_ERM |
| has attribute | hasAttribute | erm | CT_HAS_ATTR |
| is a | subtypeOf | erm | CT_IS_SUBTYPE |
| consists of | hasEntity | erm | CT_CONS_ENT |
| has relation with | termRelated | term | CT_HAS_REL_WITH |
| is a type of | termSpecial | term | CT_CLASSIFIES |
| is part of | termPart | term | CT_IS_PART_OF |
| describes | describesTerm | term | CT_DESC |
| is associated with | annotates | note | CT_BPMN_ANNOTATES |
| is related to | related | note | CT_RELATED |

## Attributes

| Name | ID | Type or group | AML mapping in code |
| --- | --- | --- | --- |
| Name | name | text | AT_NAME |
| Full name | fullName | text | AT_NAME_FULL |
| Identifier | identifier | text | AT_ID |
| Description | description | longtext | AT_DESC |
| Remark | remark | longtext | AT_REM |
| Synonyms | synonyms | text | AT_SYNONYMS |
| Link | link | link | AT_EXT_1 |
| Second link | link2 | link | AT_EXT_2 |
| Person responsible | owner | text | AT_PERS_RESP |
| Author | author | text | AT_AUTH |
| Valid from | validFrom | date | AT_VALID_FROM |
| Valid until | validTo | date | AT_VALID_UNTIL |
| Next review | reviewDate | date | AT_REVIEW_DATE |
| Reference number | reference | text | AT_REF_NUM_1 |
| Average processing time | timeAvg | duration | AT_TIME_AVG_PRCS |
| Minimum processing time | timeMin | duration | AT_TIME_MIN_PRCS |
| Maximum processing time | timeMax | duration | AT_TIME_MAX_PRCS |
| Average waiting time | waitAvg | duration | AT_TIME_AVG_WAIT |
| Cost per execution | cost | money | AT_COST_TOT |
| Frequency per day | frequency | number | AT_FRQ_DAILY |
| Probability | probability | percent | AT_PROB |
| Degree of automation | automation | enum | AT_AUTOMATION_LEVEL |
| Number of employees | headcount | number | AT_NUM_OF_EMPL |
| Cost rate per hour | costRate | money | AT_COST_RATE |
| E-mail | email | text | AT_EMAIL_ADDR |
| Telephone | phone | text | AT_PHONE_NUM |
| Lifecycle status | lifecycle | enum | AT_LIFECYCLE_STATUS |
| Vendor | vendor | text | AT_VENDOR |
| Version | version | text | AT_VERSION |
| Hosting | hosting | enum | AT_HOSTING |
| Business criticality | criticality | enum | AT_CRITICALITY |
| End of support | endOfLife | date | AT_END_OF_LIFE |
| Annual cost | annualCost | money | AT_ANNUAL_COST |
| Confidentiality | confidentiality | enum | AT_CONFIDENTIALITY |
| Contains personal data | personalData | bool | AT_PERSONAL_DATA |
| Retention period | retention | text | AT_RETENTION |
| Key attribute | keyAttribute | bool | AT_KEY |
| Data type | dataType | text | AT_DATA_TYPE |
| Cardinality | cardinality | enum | AT_COMPL_FUNCT |
| Likelihood | likelihood | enum | AT_RISK_LIKELIHOOD |
| Impact | impact | enum | AT_RISK_IMPACT |
| Risk response | riskResponse | enum | AT_RISK_RESPONSE |
| Control frequency | controlFrequency | enum | AT_CTRL_FREQUENCY |
| Effect of control | controlKind | enum | AT_CTRL_EFFECT |
| Control execution | controlExecution | enum | AT_CTRL_EXECUTION |
| Unit | unit | text | AT_KPI_UNIT |
| Target value | target | number | AT_KPI_TARGET |
| Actual value | actual | number | AT_KPI_ACTUAL |
| Warning threshold | threshold | number | AT_KPI_WARN |
| Better when | direction | enum | AT_KPI_DIRECTION |
| Weight | weight | percent | AT_WEIGHT |
| Customer feeling | emotion | enum | AT_CUST_FEELING |
| Moment of truth | momentOfTruth | bool | AT_MOMENT_OF_TRUTH |
| Pain points | painPoints | longtext | AT_PAIN_POINTS |
| Condition | condition | text | AT_BPMN_SEQ_FLOW_CONDITION |
| Loop type | loop | enum | AT_BPMN_LOOP_TYPE_2 |
| Timer definition | timer | text | AT_BPMN_TIMECYCLE |
| Original type | sourceType | text | AT_SOURCE_TYPE |

## Checks

| Rule | Group | Severity | Why |
| --- | --- | --- | --- |
| Process starts with an event or process interface | Process logic | error | The start event states what triggers the process. |
| Process ends with an event or process interface | Process logic | error | The end event states the result of the process. |
| Events and functions do not branch | Process logic | error | Without a rule it is unclear whether all paths, one path or some paths are taken. |
| A rule either splits or joins | Process logic | error | A rule with several entries and several exits can be read in more than one way. |
| Events do not decide | Process logic | error | An event is passive. An OR or XOR split needs a function before it that makes the decision. |
| Events and functions alternate | Process logic | info | Classic EPC notation. Many teams leave out trivial events today, so this is advice only. |
| Splits and joins match | Process logic | warning | An AND split closed by an XOR join runs the rest twice. An XOR split closed by an AND join waits forever. |
| Every step can be reached | Process logic | error | Steps inside a closed loop without an entry are never carried out. |
| No isolated objects | Process logic | warning | An object without connections adds nothing to the process. |
| Branch probabilities add up to 100 % | Process logic | warning | Simulation uses these values to decide which branch a case takes. |
| Start events have no incoming flow | BPMN | error | BPMN 2.0: a start event is where a process begins. |
| End events have no outgoing flow | BPMN | error | BPMN 2.0: a path stops at its end event. |
| Paths start and end with events | BPMN | warning | Explicit start and end events make trigger and result visible. |
| Sequence flow stays inside a pool | BPMN | error | BPMN 2.0: participants communicate through message flow. |
| Message flow connects different pools | BPMN | error | BPMN 2.0: messages are exchanged between participants, not inside one. |
| Gateways split or join | BPMN | warning | A gateway with one entry and one exit has no effect. |
| Tasks do not split the flow | BPMN | warning | Several flows leaving a task all run at once, which readers often miss. A parallel gateway makes it explicit. |
| Objects have a name | Naming | warning | Unnamed objects cannot be found or reused. |
| Functions are named as actions | Naming | info | “Check invoice” says what is done. “Invoice” does not. |
| No duplicate definitions | Repository | warning | The same thing defined twice splits every analysis. Consolidate the definitions. |
| Every function has someone who carries it out | Relationships | warning | Work without an owner tends not to get done. |
| Automated functions name their system | Relationships | warning | Needed to see what stops when an application is unavailable. |
| Every risk has a control | Relationships | warning | A risk without a control is accepted by accident. |
| Outputs are used | Relationships | info | Information that nobody uses may not need to be produced. |
| Released models are described and owned | Completeness | warning | Readers need to know what a process is for and whom to ask. |
| Review date has not passed | Completeness | warning | Outdated models lose the trust of their readers. |
| The organisation has no circular reporting | Relationships | error | A unit cannot be above itself. |

## Reports

| Report | Purpose |
| --- | --- |
| Process steps | Each process as a step list with roles, systems, information and risks |
| RACI chart | Who is responsible, accountable, supporting, consulted and informed |
| Application portfolio | Applications with lifecycle, cost and the functions that depend on them |
| Risk and control matrix | Risks with score, controls, owners and the functions affected |
| Personal data register | Information marked as personal data, where it is used and by whom |
| KPI scorecard | Indicators with target, actual value and status |
| Object list | All objects with their attributes, ready to edit in Excel and import again |
| Model inventory | All models with status, owner, review date and size |

## Method

| Topic | Notes |
| --- | --- |
| Scope | Current estimates cover 57 selected tasks in 1.2.0. Baseline and Original tasks preserve the assessment of commit 152aff2. Unverified items are excluded, so denominators can change. |
| Source | docs/01-research.md and docs/03-parity.md reference ARIS Designer 10 SR28 and Architect SR27. Vendor pages were network-blocked. Product boundaries and comparative ease remain provisional. |
| Scoring | Source and test evidence for the named capability. 100% complete for this task, 75% most, 50% partial, 25% minimal, 0% absent. Unverified excluded. Critical, High, Medium and Low carry 4, 3, 2 and 1 points. |
| Ease | Similar suggests workflow overlap. Promising indicates a potential shortcut. Limited indicates missing options. No ARIS usability timings or direct tests were available. |
| Priority | P0 data protection and desktop, P1 everyday modeling, P2 next release candidates, P3 later. Keep means regression coverage. |
| Verification | See docs/verification.md for actual runs, remaining risks and post-baseline changes. Internal AML mappings are not vendor certification. |

## Verification

| Question | Evidence | Result or qualification |
| --- | --- | --- |
| How much was compared? | Feature audit | 57 selected tasks across Designer and adjacent product areas. Only scored Designer rows contribute to its estimate. |
| Is this easier? | Task comparison | Shortcuts are observable in this application. A timed comparison needs an ARIS user session. |
| Was ARIS tested? | docs/01-research.md | The comparison uses the project’s existing documentation review. No direct vendor session or AML certification. |
| How was the code checked? | docs/verification.md | Reproduction commands and test results cover the baseline and the current revision. |
| What goes online? | docs/desktop.md | Only company drafts synchronize. The publishing workflow controls portal content. |
| Designer documentation | SR28 reference from the existing research | https://docs.aris.com/10.0.28.0/yad-designer/en/ |
| Architect documentation | SR27 reference from the existing research | https://docs.aris.com/10.0.27.0/ypl-advanced-architect/en/ |
