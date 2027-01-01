// Estimates scored against bounded tasks from the project's public-documentation review.
import { writeFileSync, existsSync } from 'node:fs'
import { modelTypes, symbols, objectTypes, attributeTypes, connectionTypes, rules, reports, toXlsx } from '@pd/core'
const weights = { Critical:4, High:3, Medium:2, Low:1 }
const levels = Object.keys(weights).reverse()
const rows = []
function area(product, reference, list) {
  if (!existsSync(reference)) throw Error(reference)
  for (const [task,importance,score,ours,usability,action,priority] of list) {
    rows.push([product,task,levels[importance-1],score === null ? 'Unverified' : score+'%',ours,usability,action,priority,reference])
  }
}
area('Designer','e2e/editing.spec.ts',[
 ['Place and connect symbols',4,100,'Drag or use keyboard and contextual next symbols','Similar','Retain keyboard shortcuts','Keep'],
 ['Smart modeling',4,75,'Palette and mini toolbar offer allowed symbols','Promising','Add a beginner view','P1'],
 ['Shared definition rename',4,100,'Rename propagates across occurrences','Similar','Preview affected models','P1'],
 ['Occurrence and definition copies',4,100,'Separate shortcuts preserve or replace identity','Similar','Explain each option','P1'],
 ['Remove appearance vs delete globally',4,100,'Distinct removal commands','Similar','Show where used before deletion','P1'],
 ['SmartDesign table entry',4,100,'Enter and edit process steps alongside the diagram','Promising','Guide first-time authors','P1'],
 ['Automatic layout',3,75,'Layered layout for diagram or selection','Unverified','Benchmark dense cross-lane diagrams','P2'],
 ['Undo and redo',4,100,'Inverse operations in the open session','Similar','Retain through connection changes','P0'],
])
area('Designer','packages/web/src/shell/Dialogs.tsx',[
 ['Model selection',3,75,'Grouped types with search and preview','Similar','Recommend by purpose','P1'],
 ['Model assignments',4,100,'Create or assign a detail model','Similar','Add direct return to parent','P1'],
 ['Reusable fragments',3,100,'Save and insert a selection as fresh objects','Similar','Show the copy semantics','P2'],
 ['Import preview',3,50,'Clash count and collapsible warnings','Limited','Surface data loss before import','P1'],
])
area('Designer','packages/core/src/method/models.ts',[
 ['EPC including column display',4,75,'Two EPC types, events, operators and process interfaces','Similar','Verify advanced rules against reference models','P2'],
 ['BPMN 2.0 collaboration',4,75,'Pools, lanes, tasks, gateways and message flows','Similar','Test additional event semantics','P2'],
 ['BPMN choreography and conversation',2,0,'No dedicated types','Missing','Assess customer demand','P3'],
 ['Value chains and function trees',3,100,'Both types registered with structural links','Similar','Add process landscape starter','P2'],
 ['Organization charts',3,75,'Roles, units, positions and people','Similar','Add reporting-line templates','P2'],
 ['Enterprise data models',2,50,'eERM and terms available','Limited','Expand specialist mappings','P3'],
 ['IT landscapes',3,75,'Application and landscape diagrams','Similar','Add dependency shortcuts','P2'],
 ['Business controls',3,50,'Risk and control relationships','Limited','Separate modeling from risk workflows','P2'],
 ['Strategy maps',2,75,'Objectives, indicators and strategy diagrams','Similar','Test scorecard conventions','P3'],
 ['DMN decision tables',3,0,'No decision metamodel','Missing','Add decision rules and validation','P2'],
 ['UML and ArchiMate',2,0,'No dedicated editors','Missing','Prioritize by specialist demand','P3'],
])
area('Designer','packages/web/src/pages/Settings.tsx',[
 ['Attribute definitions',3,50,'Typed fields cover common data only','Limited','Map required client fields','P2'],
 ['Localized content',3,75,'Localized names and descriptions including Arabic','Similar','Test multilingual interchange','P2'],
 ['Translated interface',3,0,'English controls only','Missing','Add Arabic UI and full RTL layout','P2'],
 ['Method filters',3,75,'Restrict available modeling choices','Similar','Check all entry paths','P1'],
 ['Formatting templates',2,75,'Styles and display preferences','Similar','Extend template options','P3'],
])
area('Designer','packages/web/src/shell/CommandPalette.tsx',[
 ['Find models and objects',3,100,'Ctrl+K searches repository and open model','Promising','Retain keyboard access','Keep'],
 ['Favorites',3,0,'No personal pinned list','Missing','Store per user and database','P1'],
])
area('Designer','e2e/analysis.spec.ts',[
 ['Semantic checks',4,75,'Live issues, explanations and selected repairs','Promising','Group by severity and show next action','P1'],
 ['Matrix editing',3,100,'Cells create repository relationships','Similar','Test bulk operations','P2'],
 ['Queries',3,75,'No-code traversal and example queries','Promising','Extend query conditions','P2'],
 ['Run standard reports',3,75,'Eight built-in reports including RACI','Limited','Create a report builder','P2'],
 ['Word reports',2,0,'HTML manuals with print support','Missing','Add DOCX output','P3'],
])
area('Designer','e2e/exchange.spec.ts',[
 ['Real ARIS XML interchange',4,null,'Local AML round trip only. Unsupported attributes can be skipped','Unverified','Test both directions against an ARIS server','P1'],
 ['BPMN file exchange',4,75,'Import external XML and export diagrams','Limited','Add loss detection and vendor fixtures','P2'],
 ['Excel and CSV exchange',3,100,'Object tables import and export','Similar','Keep round-trip tests','Keep'],
 ['Print and PDF',2,75,'Browser print with page sizing','Similar','Test Windows printing','P2'],
 ['Image export',2,100,'SVG and PNG','Similar','Maintain renderer tests','Keep'],
 ['EPC to BPMN conversion',3,75,'Shared definitions across diagrams','Promising','Check complex gateways','P2'],
])
area('Designer','e2e/governance.spec.ts',[
 ['Versions and comparison',4,100,'Create, compare and restore model versions','Similar','Preserve references in reviews','P0'],
 ['Folder permissions',4,75,'Five folder levels with role caps','Limited','Check changed rights on reconnect','P0'],
])
area('Designer','packages/server/test/server.test.ts',[
 ['Object and model locks',4,100,'Ownership enforced for ordinary editors','Similar','Recheck on reconnect','P0'],
 ['Change history',3,75,'Transaction history with inverse edits','Similar','Show conflict resolutions','P2'],
])
area('Architect','packages/core/src/commands/registry.ts',[
 ['Scripted reports and macros',2,0,'Commands and REST API only','Missing','Prefer a constrained report builder','P3'],
 ['Custom symbol editor',2,0,'Style changes only','Missing','Evaluate user-defined symbols','P3'],
 ['Merge and consolidation',3,75,'GUID merge and duplicate consolidation','Similar','Audit overwrite preview','P2'],
])
area('Architect','packages/server/src/accounts.ts',[
 ['Single sign-on',3,0,'Local accounts and tokens','Missing','Evaluate OIDC','P2'],
 ['Function privileges',3,50,'Three roles plus folder access','Limited','Add granular policy options','P2'],
])
area('Connect','packages/server/src/live.ts',[
 ['Published reading portal',4,50,'Snapshots and search. Shared definitions can drift between publications','Limited','Protect review and publication snapshots','P0'],
 ['Approval routing',4,50,'Optional second person and reviewer selection','Limited','Verify reviewed content before publishing','P0'],
 ['Notifications',2,0,'No email delivery','Missing','Add subscriptions','P3'],
])
area('Add-on','packages/core/src/simulate/engine.ts',[
 ['Process simulation',2,50,'Duration, people and costs without calendars','Limited','Add shifts and capacity planning','P3'],
])
area('Product','packages/web/src/lib/workspace.ts',[
 ['Live collaboration',3,75,'Optimistic transactions with peer presence','Unverified','Test larger teams','P2'],
 ['Offline persistence',4,0,'Queue lost when the window closes','Missing','Persist drafts and detect conflicts','P0'],
 ['Windows installation',4,0,'Browser distribution only','Missing','Package local UI with Electron','P0'],
])
const sheets = []
const sheet = (name,header,body,widths) => sheets.push({ name, rows:[header,...body], widths })
function summarize(rows) { return [...new Set(rows.map(r=>r[0]))].map(product=>{
  const items=rows.filter(r=>r[0]===product), scored=items.filter(r=>r[3]!=='Unverified')
  const w=scored.reduce((n,r)=>n+weights[r[2]],0)
  return [product,items.length,items.length-scored.length,Math.round(scored.reduce((n,r)=>n+weights[r[2]]*parseInt(r[3]),0)/w)+'%',items.filter(r=>r[3]==='0%').length]
})
}
const updates = new Map([
 ['Smart modeling',['75%','Allowed next symbols, Simple mode and guided EPC or BPMN creation','Promising','Measure a first model with new authors','P1','e2e/guided.spec.ts']],
 ['Shared definition rename',['100%','Edits propagate. The name editor previews up to three affected models.','Similar','Test a role shared across restricted folders','P1','packages/web/src/canvas/NameEditor.tsx']],
 ['Occurrence and definition copies',['100%','Shortcut hints distinguish reuse from making a new object','Similar','Check naming with first-time authors','P1','packages/web/src/explorer/menu.tsx']],
 ['SmartDesign table entry',['100%','Enter steps before drawing or edit rows alongside the diagram','Promising','Add branches on the canvas','P1','e2e/guided.spec.ts']],
 ['Model selection',['75%','Six shortcuts by purpose plus search and preview','Promising','Measure time to select the right notation','P1','packages/web/src/shell/Guide.tsx']],
 ['Model assignments',['100%','Create or assign a detail model and return through parent links','Similar','Check multiple parents across permissions','P1','packages/web/src/shell/Guide.tsx']],
 ['Import preview',['50%','Clashes and expanded warnings. Undetected losses are still possible.','Limited','Validate unsupported content with real ARIS files','P0','packages/web/src/shell/Dialogs.tsx']],
 ['Favorites',['75%','Per-user favorites and recent models in this device profile','Promising','Evaluate cross-device favorites with users','P2','packages/web/src/lib/library.ts']],
 ['Semantic checks',['75%','Errors first, suggested next actions and selected repairs','Promising','Extend safe repairs for recurring errors','P1','packages/web/src/panels/Issues.tsx']],
 ['Published reading portal',['75%','A selected publication retains its definitions while a new draft is edited','Similar','Test cross-links on migrated data and a company reader role','P0','scripts/practice-test.mjs']],
 ['Approval routing',['50%','Second-person policy and changed content checks. Open reviews block fresh drafts.','Limited','Test delegation and escalation needs','P1','packages/server/test/server.test.ts']],
 ['Offline persistence',['75%','Private saves and encrypted company downloads survive restart. Automatic retry and field conflict review.','Promising','Validate Windows keys, session expiry and a real network outage','P0','scripts/desktop-test.mjs']],
 ['Windows installation',['Unverified','Unsigned per-user x64 installer built. Native Windows usage still needs validation.','Unverified','Verify install, upgrade, uninstall and signing on Windows','P0','.github/workflows/windows.yml']],
])
const current=rows.map(row=>updates.has(row[1])?[...row.slice(0,3),...updates.get(row[1])]:row)
for (const [name,update] of updates) {
  if (!rows.some(row=>row[1]===name) || !existsSync(update.at(-1))) throw Error('Check evidence for '+name)
}
const summary = summarize(current)
const headings=['Area','Tasks','Unverified','Weighted task coverage','Missing']
sheet('Current 1.2.0',headings,summary)
sheet('Feature audit',['Area','Reference task','Importance','Coverage','Process Designer 1.2.0','Ease estimate','Action','Priority','Evidence'],current)
sheet('Baseline',headings,summarize(rows))
sheet('Original tasks',['Area','Reference task','Importance','Coverage','Process Designer at 152aff2','Ease estimate','Original action','Priority','Evidence'],rows)
sheet('Release changes',['Priority','Workflow','What changed after 152aff2','Remaining limit or next validation','Evidence'],[
 ['P0','Private projects','SQLite saves edits on this computer, including across restarts.','Use an encrypted Windows volume for sensitive private projects.','packages/desktop/vault.cjs'],
 ['P0','Private recovery','Save and validate a project backup. Restore as a new draft. Archive or unarchive a project.','Backups are unencrypted. The restore limit is 64 MiB.','packages/web/src/lib/privateProject.ts'],
 ['P0','Reader isolation','Start a new draft and edit it while the portal retains the published text.','Use a current server. A pending review must close first.','packages/server/test/server.test.ts'],
 ['P1','Practice workspace','Try the guided editor, outage, restart and reading portal without credentials.','Local practice cannot validate a real network, managed device or account.','scripts/practice-test.mjs'],
 ['P0','Link a project','Choose a writable parent. A new folder receives independent drafts.','The private original stays separate. Link only once per copy.','packages/web/src/pages/Desktop.tsx'],
 ['P0','Company offline access','Admin opt-in, encrypted download and pending changes, seven days per sign-in.','Revocation takes effect on contact or at expiry. Check native Windows storage.','packages/desktop/main.cjs'],
 ['P0','Automatic sync','Ordered retries, duplicate detection and comparisons of changed fields.','A conflict holds later edits. Undo history ends when the workspace closes.','packages/web/src/lib/desktop.ts'],
 ['P0','Permissions and locks','The server rechecks current permissions, locks and review state.','Restore rights before retrying rejected work.','packages/server/src/sync.ts'],
 ['P0','Approvals and publishing','Reject changed review content and preserve the selected publication’s definitions.','Managers may publish drafts directly unless a second person is required.','packages/server/test/server.test.ts'],
 ['P0','Windows packaging','Electron and a per-user x64 installer with an uninstaller.','Unsigned. Windows installation and OS encryption require native verification.','.github/workflows/windows.yml'],
 ['P1','Choose a model','Six purpose shortcuts and a step-by-step EPC or BPMN starter.','The starter creates linear flows. Add branching on the canvas.','packages/web/src/shell/Guide.tsx'],
 ['P1','Simple mode and navigation','Hide selected advanced tools, return to parent models and pin favorites.','Favorites and recent model IDs stay in the local profile.','e2e/guided.spec.ts'],
 ['P1','Shared changes','Rename shows up to three model names. Copy shortcuts explain reuse. Existing global deletion preview lists affected models.','Only visible occurrences can be enumerated.','packages/web/src/canvas/NameEditor.tsx'],
 ['P1','Checks and imports','Show errors first, suggest next steps and expand file warnings.','Import warnings depend on the parser detecting the issue.','packages/web/src/panels/Issues.tsx'],
 ['P1','Method filters','The starter checks enabled types and the generated diagram’s symbols and connections.','Additional entry points need a full filter audit.','packages/web/src/shell/Guide.tsx'],
 ['P1','ARIS XML','Retained the internal round trip test.','A real ARIS export and import are still unverified.','e2e/exchange.spec.ts'],
],[12,26,54,54,42])
sheet('Roadmap',['Priority','Area','Task','Action'],current.filter(r=>r[7]!=='Keep').sort((a,b)=>a[7].localeCompare(b[7])).map(r=>[r[7],r[0],r[1],r[6]]))
sheet('Task comparison',['Workflow','Product steps','Measured unit','ARIS comparison'],[
 ['Quick modeling','Type a name and press Tab to extend','One key after naming','Need equivalent ARIS task recording'],
 ['Find a model','Ctrl+K, type query, select result','One shortcut and one selection','Need equivalent ARIS task recording'],
 ['Repair missing start event','Open Checks and choose Add start event','Two clicks from canvas when fix exists','Need equivalent ARIS task recording'],
 ['Edit as a table','Switch to Steps and edit a cell','One view choice before editing','Need equivalent ARIS task recording'],
 ['Import unsupported content','Choose file, inspect notes, decide whether to proceed','One loss decision plus one merge choice on clashes','Need real AML and ARIS access'],
])
sheet('Models',['Model','View','Family','Use','Source ID'],[...modelTypes.values()].map(m=>[m.name,m.view,m.family,m.description,m.id]))
for(const [name,map] of Object.entries({Symbols:symbols,Objects:objectTypes,Connections:connectionTypes,Attributes:attributeTypes}))
  sheet(name,['Name','ID','Type or group','AML mapping in code'],[...map.values()].map(m=>[m.name,m.id,m.type??m.view??m.tag,m.api]))
sheet('Checks',['Rule','Group','Severity','Why'],[...rules.values()].map(r=>[r.name,r.group,r.severity,r.why]))
sheet('Reports',['Report','Purpose'],reports.map(r=>[r.name,r.description]))
const notes=[
 ['Scope','Current estimates cover 57 selected tasks in 1.2.0. Baseline and Original tasks preserve the assessment of commit 152aff2. Unverified items are excluded, so denominators can change.'],
 ['Source','docs/01-research.md and docs/03-parity.md reference ARIS Designer 10 SR28 and Architect SR27. Vendor pages were network-blocked. Product boundaries and comparative ease remain provisional.'],
 ['Scoring','Source and test evidence for the named capability. 100% complete for this task, 75% most, 50% partial, 25% minimal, 0% absent. Unverified excluded. Critical, High, Medium and Low carry 4, 3, 2 and 1 points.'],
 ['Ease','Similar suggests workflow overlap. Promising indicates a potential shortcut. Limited indicates missing options. No ARIS usability timings or direct tests were available.'],
 ['Priority','P0 data protection and desktop, P1 everyday modeling, P2 next release candidates, P3 later. Keep means regression coverage.'],
 ['Verification','See docs/verification.md for actual runs, remaining risks and post-baseline changes. Internal AML mappings are not vendor certification.'],
]
sheet('Method',['Topic','Notes'],notes,[20,90])
sheet('Verification',['Question','Evidence','Result or qualification'],[
 ['How much was compared?','Feature audit','57 selected tasks across Designer and adjacent product areas. Only scored Designer rows contribute to its estimate.'],
 ['Is this easier?','Task comparison','Shortcuts are observable in this application. A timed comparison needs an ARIS user session.'],
 ['Was ARIS tested?','docs/01-research.md','The comparison uses the project’s existing documentation review. No direct vendor session or AML certification.'],
 ['How was the code checked?','docs/verification.md','Reproduction commands and test results cover the baseline and the current revision.'],
 ['What goes online?','docs/desktop.md','Only company drafts synchronize. The publishing workflow controls portal content.'],
 ['Designer documentation','SR28 reference from the existing research','https://docs.aris.com/10.0.28.0/yad-designer/en/'],
 ['Architect documentation','SR27 reference from the existing research','https://docs.aris.com/10.0.27.0/ypl-advanced-architect/en/'],
],[30,42,76])
writeFileSync('docs/ARIS-audit.xlsx',toXlsx(sheets))
const md=sheets.map(({name,rows:[header,...body]})=>['## '+name,'',header,header.map(()=>'---'),...body].map(r=>Array.isArray(r)?'| '+r.map(x=>String(x).replaceAll('|','\\|')).join(' | ')+' |':r).join('\n')).join('\n\n')
writeFileSync('docs/ARIS-audit.md','# Process Designer comparison with ARIS Designer 10 SR28\n\n'+notes[0][1]+' '+notes[1][1]+'\n\n'+md+'\n')
console.log(summary)
