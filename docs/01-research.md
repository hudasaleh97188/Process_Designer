# ARIS Designer: research findings

This is what we learned about ARIS Designer/Architect before building, where it came from, and how it shaped this product.

## 1. How the research was done (and what we chose not to do)

**Clean-room, from public documentation only. The ARIS installer was not downloaded or decompiled.**

- The ARIS Express download [requires signing in and accepting SAG Aris GmbH's licence agreement](https://ariscommunity.com/aris-express/download). Nobody but you can accept that on your behalf.
- The vendor's published [trial terms (Feb 2026)](https://aris.com/wp-content/uploads/2026/02/Trial-License-Terms-and-Conditions_Feb2026.pdf), clause (c), prohibit to "disassemble, reverse engineer, reverse compile … copy or create derivative works", except where law allows it. We did not find the ARIS Express licence text itself outside the login.
- Decompiled code would put this codebase at legal risk. Behaviour described in public manuals does not.

It also turned out to be unnecessary: the vendor publishes the complete Designer help (1,462 topics), Architect help (1,499 topics), the 231-page Method Manual and the XML interchange specification.

| Source | Used for |
|---|---|
| [ARIS Designer help 10.0 SR28](https://docs.aris.com/10.0.28.0/yad-designer/en/) | Complete function catalogue and behaviour |
| [ARIS Advanced Architect help 10.0 SR27](https://docs.aris.com/10.0.27.0/ypl-advanced-architect/en/) | Administration, merge, consolidation, model generation |
| [ARIS Method Manual, October 2026](https://docs.aris.com/latest/yaa-method-guide-en-us.pdf) | Model types, object types, EPC logic rules |
| [XML export/import interface description](https://ariscommunity.com/system/files/files/interface_description_aris_xml_export_import(1).pdf) | AML file format |
| [Products functionality matrix](https://cdn.ariscommunity.com/documents/ARIS_Platform_Products_Functionality_Matrix_Okt11.pdf) (2011) | What separates Express, Designer and Architect |
| [ARIS 10 features overview](https://ariscommunity.com/system/files/files/ARIS_10_Features_Overview.pdf), [SR28 new features](https://docs.aris.com/10.0.28.0/yay-new-features-overview-presentation-guide/en/New-Features-Overview-Presentation.pdf) | Recent direction |
| [ARIS Quick Modelling Guide](https://ariscommunity.com/system/files/files/ARISQuickModellingGuide.pdf), [Basic rules of EPC modelling](https://ariscommunity.com/users/rbaureis/2010-03-22-basic-rules-epc-modelling) | Semantic rules |
| [ARIS Simulation quick start](https://ariscommunity.com/system/files/Quick%20Start%20Guide%20ARIS%20Simulation.pdf) | Simulation attributes |

"ARIS" is a trademark of SAG Aris GmbH. This project is independent of it, and uses the name only to describe compatibility.

## 2. The idea that makes ARIS different from a drawing tool

Everything in ARIS rests on one distinction:

- An **object definition** lives once in the repository: "SAP S/4HANA", "Sales Manager", "Check credit limit".
- An **occurrence** is one appearance of that definition in one model.

Rename the definition and all of its appearances change. Because relationships are stored between *definitions*, the repository can answer questions no drawing can: which processes stop if this system fails, who is accountable for what, where a document is used. Connections follow the same definition/occurrence split.

Consequences the product must respect:

| Behaviour | Rule taken from the documentation |
|---|---|
| Paste (Ctrl+V) | Creates **occurrence** copies: same definition, new appearance |
| Paste as definition (Ctrl+Shift+V) | Creates new, independent definitions |
| Variant copy | New definition that keeps a link to its master |
| Delete in a model | Removes the occurrence; the definition stays in the repository |
| "Delete with objects" | Also deletes definitions, but only those with no occurrence in any model that is being kept |
| Fragments | Placing a fragment always creates new definitions |
| Consolidate | Merges duplicates into a master: relationships and assignments move across; an attribute is only filled in if the duplicates agree on it |
| Merge | Models and objects match by GUID, folders by path and name, connections by source + target + type |
| Model generation | Never creates definitions. One occurrence per structural object, several for satellites, so an org unit repeats next to each function |

## 3. Function catalogue

| Area | What ARIS Designer/Architect offers |
|---|---|
| Repository | Databases, nested groups, object/model/connection definitions, search, favourites, access rights by group, function privileges |
| Modeling | Symbols bar filtered by method, mini toolbar, connection mode, Smart Modeling insert icons, drop-on-connection insert, Guided Modeling (guides and snapping), satellites, fragments, groupings, free-form text, graphics, lanes |
| SmartDesign | Table entry by keyboard that generates the graphic |
| Attributes | Large set of typed attributes, several languages side by side, attribute placement in the model |
| Navigation | Assignments (drill-down), model overview, occurrences, connected objects, hide/show by depth |
| Layout | Automatic layout for whole model or a part, alignment, equal spacing, insert/remove space |
| Matrix | Matrix models that create real relationships; generate graphic from matrix |
| Quality | Semantic checks grouped in rule types and profiles; improvement proposals |
| Change control | Versions, change lists, graphical comparison, locks |
| Variants | Master/variant links for models and objects |
| Analysis | Queries across relationships, reports to Office/PDF, macros (JavaScript), RACI |
| Open BPM | BPMN 2.0, EPC → BPMN transformation, BPMN import/export, XSD |
| Administration | Method filters, templates, symbol editor, users, identifiers, consolidation, merge, backup |
| Specialist | Balanced Scorecard, enterprise architecture, ArchiMate, DMN, UML, SAP Solution Manager, test designer, simulation, risk and compliance |

## 4. EPC rules that the checker enforces

From the Method Manual (3.4.1.2) and the vendor's modelling guides:

1. A process starts and ends with an event (or a process interface).
2. A function or event has at most one incoming and one outgoing control-flow connection. Branching needs a rule.
3. A rule is a split (1 → n) or a join (n → 1).
4. **Events cannot make decisions**: an event must not be followed by an OR or XOR split.
5. A split should be closed by a join of the same kind.
6. Loops re-enter through an XOR join.
7. Alternating event/function used to be mandatory. Current guidance is to keep only events that matter, so we report it as information and not as an error.

## 5. What users complain about

| Complaint | Source | What we do |
|---|---|---|
| Steep learning curve, UI for specialists | [Zenotris](https://zenotris.com/signavio-vs-aris/), [G2 comparison](https://www.g2.com/compare/sap-signavio-vs-software-ag-software-ag-aris) | One screen, command palette, only valid choices offered |
| New reports need JavaScript, "beyond the competencies of most people" | [PeerSpot](https://www.peerspot.com/products/aris-cloud-reviews) | Built-in reports and a no-code relationship query builder |
| Auto-layout is an "automatic annoyance" | [ARIS Community](https://ariscommunity.com/users/sadnan/2010-05-24-part-2-things-i-do-not-about-aris-business-architect) (2010) | Layered layout that keeps satellites next to their function |
| Cannot hide one object's assignment icon | same | Per-object switch |
| No rotation of objects or text | same | Rotate text on any symbol |
| Hard to find objects inside a model | same | Find-in-model, searchable occurrence list |
| Expensive; AI features only on the Enterprise tier | [PeerSpot](https://www.peerspot.com/products/comparisons/aris-bpa_vs_sap-signavio-process-manager), [ARIS Community](https://ariscommunity.com/users/sabine-steffensky/2026-06-24-what%E2%80%99s-new-aris-ai-companion-your-process-knowledge-activated) | Open source, self-hosted |

Some of these posts are old and may be fixed in current ARIS releases. They are used as design input, not as claims about the current product.

## 6. Improvements built on top of parity

1. **Runs in the browser.** Nothing to install.
2. **Live co-editing** with cursors and selections, in place of one editor per model.
3. **Checks run as you model**, with one-click fixes, where ARIS runs them on demand.
4. **Duplicate prevention.** Naming an object searches the repository and offers to reuse a match; a finder locates near-duplicates to consolidate.
5. **Everything is a transaction**: autosave, undo, audit history and versions share one mechanism.
6. **Table ⇄ diagram.** The step table edits existing processes as well as creating new ones.
7. **Simulation with a heat map** in the same screen.
8. **Open formats**: AML, BPMN 2.0, Excel, CSV, SVG, PNG and JSON.
9. **Command API.** Every edit is a named, schema-described command. A future agent uses the same door as the UI, with the same rights and the same undo.
