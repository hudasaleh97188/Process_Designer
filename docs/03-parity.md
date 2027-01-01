# Comparison with ARIS Designer

This overview records the original capability review. See the [scored audit and release changes](ARIS-audit.md) for priorities, evidence and qualifications.

What ARIS Designer/Architect offers according to its public manuals, and what this application does. "Yes" means it is built and usable in the interface; it does not mean identical in every option.

## Covered

| ARIS function | Here | Notes |
|---|---|---|
| Databases, groups, definitions and occurrences | Yes | Same model, also for connections |
| Model types | 22 | ARIS has well over a hundred. The common ones are here; see *Not covered* |
| Symbols bar, mini toolbar, Smart Modeling | Yes | The next likely symbols come first |
| Connection rules of the method | Yes | Invalid connections are not offered |
| Insert into a connection, insert or remove space | Yes | |
| Guides and snapping | Yes | |
| Copy as occurrence, definition or variant | Yes | Same shortcuts as ARIS |
| Fragments | Yes | Insert always creates new objects |
| SmartDesign (table entry) | Yes | Also edits existing processes, in both directions |
| Attributes, several languages | Yes | 58 attribute types; not the thousands of ARIS |
| Attribute placement in the model | Yes | |
| Assignments, drill-down, model overview | Yes | |
| Automatic layout, alignment | Yes | Whole model or selection |
| Matrix models | Yes | A cell creates a real relationship |
| Semantic checks and profiles | Yes | 27 rules, own rules without scripting |
| Versions, comparison, locks | Yes | |
| Variants with comparison | Yes | |
| Consolidation, merge, model generation | Yes | |
| Queries and reports | Yes | 8 reports; own queries by selection |
| EPC to BPMN | Yes | Uses the same objects |
| BPMN 2.0 import and export | Yes | |
| ARIS XML (AML) import and export | Yes | See *Assumptions* |
| Method filter, templates | Yes | |
| Rights by group, users, teams, backup | Yes | |
| Simulation | Basic | Time, cost, people and queues. No shift calendars or animations |
| Publishing and approval | Yes | In ARIS this is the separate Connect product |

## Improvements

| Improvement | Why |
|---|---|
| Runs in the browser | Nothing to install |
| Several people in one model at the same time | ARIS locks a model for one editor |
| Checks run while drawing and can repair | On request in ARIS |
| Known names are offered while typing | Prevents duplicates instead of cleaning them up |
| Diagram and step table together | Authors who do not draw can still contribute |
| Simulation in the same window, comparing two runs | A separate product in ARIS |
| Every change can be undone, traced and taken back | One mechanism for undo, history and versions |
| Editing continues when the connection breaks | Changes are sent when it returns, as long as the page stays open |
| Search and command palette (Ctrl+K) | Finds models, objects and functions |
| Command interface over HTTP | Same rights and checks as in the interface. Intended base for an agent later |

## Not covered

- **Model types:** DMN, ArchiMate, UML, SAP Solution Manager, test design, process schedules, XSD and most specialist diagrams. BPMN choreography and conversation diagrams.
- **Scripting:** JavaScript macros and own report scripts. Use queries, Excel export or the HTTP interface.
- **Word reports.** The process manual is HTML, and PDF through the browser's print dialog.
- **Symbol editor.** Colours, lines and fonts can be changed with templates, shapes cannot.
- **Single sign-on, LDAP, SCIM.** Accounts are local.
- **Interface languages.** Names and texts can be in 12 languages; menus are English.
- **Scheduled reports and e-mail notifications.** Personal favorites were added in the desktop release.
- **Function privileges.** There are three roles and five levels of rights per folder.
- **Process mining, risk management workflows** and other ARIS products beyond the designer.

## Assumptions that need a real ARIS system to confirm

ARIS XML was built from the published interface description and tested by exporting and importing here. It was **not** tested against a real ARIS server, because none was available. In particular:

- Some internal type names of less common objects and connections are derived from the naming pattern. Import reports types it does not know and keeps their data where it can.
- Positions are written with a scale of 2, and durations as `DDDD:HH:MM:SS`.

Before relying on it, export one model from ARIS, import it here, and the other way round.
