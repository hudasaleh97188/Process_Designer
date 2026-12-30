# Process Designer

Design business processes on one shared repository: EPC, BPMN, organisation, data, IT landscape, strategy and risk models that all use the same objects. Rename a role once and it changes in every model.

It covers the ideas that make ARIS Designer valuable, runs in the browser, and adds live co-editing, checks while you draw, a table view of every process, and simulation. It is an independent project, built from public documentation only (see [research](docs/01-research.md)).

![A process in the designer](docs/images/designer.png)

## Start

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm ci
```
```bash
npm run build
```
```bash
npm start
```

Open http://127.0.0.1:4300 and create the first account. It becomes the administrator. An example database with every model type is included.

After each `npm run build`, restart the server: it only serves the files that existed when it started.

## Features

- **22 model types** with 103 symbols, and rules for what may be connected with what
- **Objects with many appearances**: where-used, impact, variants, detail models, consolidation of duplicates
- **Keyboard modelling**: type a name, press Tab, type the next one
- **Diagram and step table side by side**; both edit the same process
- **27 checks** while you draw, several with a one-click repair, plus your own rules
- **Simulation** of waiting time, workload and cost, coloured into the diagram
- **Working together** live, with rights per folder, locks, reviews, versions and a reading portal
- **Queries and reports** without programming: RACI, process steps, risk and control matrix and more
- **Exchange**: ARIS XML (AML), BPMN 2.0, Excel, CSV, SVG, PNG, print and PDF
- **Names in several languages**, including right to left

What is covered, what is better and what is missing compared with ARIS is listed in [docs/03-parity.md](docs/03-parity.md).

| Diagram and steps | Simulation | Portal |
|---|---|---|
| ![Steps](docs/images/steps.png) | ![Simulation](docs/images/simulation.png) | ![Portal](docs/images/portal.png) |

## Run it for a team

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4300` | Port |
| `HOST` | `127.0.0.1` | Address to listen on. With any other value the server prints a setup code that the first account needs |
| `PD_DATA` | `data` | Folder of the database file |
| `PD_TRUST_PROXY` | – | Set to `1` behind a reverse proxy that sets the `X-Forwarded-*` headers |

Put a reverse proxy with HTTPS in front of it, and let it pass WebSocket connections and the original `Host` header.

**Backup:** *Users and server → Backup* downloads a complete copy while the server runs. To restore it, stop the server, save the copy as `process-designer.db` in the data folder, remove any `process-designer.db-wal` and `-shm` files next to it, and start again.

## Automate

Every edit in the interface is also a described command. Create an access token under your name in the top right corner.

```bash
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:4300/api/databases
```

`GET /api/commands` lists all commands with their inputs. `POST /api/databases/<id>/commands` runs one, or several as a single step that people can undo. Add `?dryRun=1` to preview the result.

```json
{ "command": "createObject", "args": { "type": "role", "name": "Data steward", "groupId": "<folder id>" } }
```

## Develop

`npm run dev` starts the server and the web app with live reload at http://localhost:5173.

| Command | What it does |
|---|---|
| `npm test` | Unit and server tests |
| `npm run test:e2e` | Browser tests against the built app. Once before: `npx playwright install chromium` |
| `npm run check` | Types, all tests and the build |

- `packages/core`: method, repository, commands, checks, layout, import and export, simulation
- `packages/server`: storage, accounts, rights, live connection, REST
- `packages/web`: designer and portal

Read next: [research](docs/01-research.md), [architecture](docs/02-architecture.md), [comparison with ARIS](docs/03-parity.md), [test report](docs/04-test-report.md).

## Licence

Apache 2.0. The layout engine [ELK](https://github.com/kieler/elkjs) is used under EPL 2.0 and the IBM Plex fonts under the SIL Open Font License. ARIS is a trademark of SAG Aris GmbH; this project is not connected with it.
