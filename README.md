# Process Designer

Process Designer is a browser and Windows desktop application for modelling, checking and publishing business processes. Start with a list of tasks, draw a diagram or work from a Word procedure. Reviewers can check changes while readers keep seeing the last published version.

[First Windows walkthrough](docs/quick-test.md) · [Illustrated AI guide (PDF)](docs/Designer-AI-guide.pdf) · [Documentation](docs/README.md) · [Test results](docs/verification.md)

![Process Designer showing a process diagram and its modelling tools](docs/images/designer.png)

## Choose where to start

| Your goal | Where to begin | What happens to your work |
| --- | --- | --- |
| Learn the editor and try publishing | On Windows, choose **Open practice workspace**. Follow the [15-minute walkthrough](docs/quick-test.md). | The fictional company stays on your computer. |
| Design privately or try Designer AI | Choose **On this computer → Create project** or restore the [training library](docs/examples/README.md). | The project stays local until you explicitly share a copy. AI requests require a separate review. |
| Work with colleagues | [Start the server](#start-the-shared-server) and use a browser or sign in from **Company server**. | Shared drafts, permissions, versions and publications live on the server. |
| Edit a company draft offline | Choose **Make available offline** and wait for **Available offline**. See the [offline guide](docs/desktop.md#prepare-for-travel). | The desktop app queues edits, synchronizes on reconnect and asks you to resolve conflicts. |

**Windows x64 pilot 1.3.0.** The installer is unsigned. See [installation and verification](docs/desktop.md#install) for how to check a build. To build it yourself, see [Run the desktop app](#run-the-desktop-app). A private project and the practice company work without a server or an AI account.

## Try Designer AI with a Word procedure

1. Download the [fictional project and example Word files](docs/examples/README.md). In **Projects**, choose **Restore a backup** and select `Training library.pdb.json`.
2. Open **Designer AI → Open document**, choose `01-en.docx` and review the selected sections. Choose **Find similar locally**. Look for **Employee onboarding** among the results.
3. Choose **Try an example** to explore a decision without an API key. To generate a draft from Word, first [connect a model](docs/designer-ai.md#connect-your-model). Review the destination, text and pictures before sending.
4. Compare the proposed steps with a saved process, select the changes you want and choose **Preview and validate**. Follow each outcome. Saving creates a separate draft and preserves the original.

Local multilingual search, the example, symbol help and list-based drafting work offline. Generating a diagram from a document or asking a model a question requires a reachable OpenAI-compatible API. Use fictional data only with OpenRouter. The assistant is available only in private desktop projects.

[Read the full pilot guide](docs/designer-ai.md) for diagram limitations, privacy, API settings and the 30-case search evaluation. The reported search results measure retrieval. Live model accuracy still needs evaluation with your chosen provider.

## Build from source

Use Git, [Node.js 24](https://nodejs.org/) and npm. Run the following commands once, then choose the server, desktop or both. The build includes a multilingual model for local desktop search.

```sh
git clone https://github.com/hudasaleh97188/Process_Designer.git
cd Process_Designer
npm ci
npm run build
```

### Start the shared server

```sh
npm start
```

Open [http://127.0.0.1:4300](http://127.0.0.1:4300) and create the first account. That account becomes the administrator. A sample database is included. Restart the server after rebuilding the web app.

### Run the desktop app

From the repository root in a graphical session, run the following command after building.

```sh
npm run desktop
```

To build the Windows x64 installer, run `npm run desktop:win`. The installer is written to `dist/Process-Designer-1.3.0-x64.exe`. The app bundles the editor, practice service and local search model. An installed desktop client needs no separate Node.js installation.

## What you can do

- **Model processes.** Choose from 22 model types and 103 symbols, including BPMN and event-driven process chains (EPC). Edit the diagram and step table together. Store names in multiple languages, including Arabic.
- **Reuse definitions.** Link roles, systems, data and risks across models. Check where a definition is used before changing it. Create variants and drill down into detailed models.
- **Validate and analyse.** Run 27 built-in checks, add custom rules, simulate waiting time, workload and cost, and produce responsibility or risk reports. Process owners still need to confirm that policies and actual operating records support the design.
- **Review and publish.** Co-edit in the browser, control access by folder, save versions, request review and publish for the reading portal. Synchronizing a draft never publishes it.
- **Exchange models.** Work with ARIS XML (AML), BPMN 2.0, Excel, CSV, SVG, PNG, print and PDF. See [format coverage and limitations](docs/03-parity.md).

| Diagram and step table | Simulation | Reading portal |
| --- | --- | --- |
| ![Step table and diagram](docs/images/steps.png) | ![Simulation results](docs/images/simulation.png) | ![Published process](docs/images/portal.png) |

## Run it for a team

The server stores accounts, models, access rights, change history and publications in `data/process-designer.db` by default. Use one authoritative server and protect the database directory. Set up the administrator before opening access to other users. For remote access, configure HTTPS, forward the original Host header and support WebSocket upgrades.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Listening address. A non-loopback host requires the setup code printed at first start. |
| `PORT` | `4300` | HTTP port |
| `PD_DATA` | `data` | Directory containing the SQLite database |
| `PD_TRUST_PROXY` | Disabled | Set to `1` only behind a trusted proxy that sets the forwarded headers. |

Before an upgrade, [create and verify a backup](docs/recovery.md). Older schemas migrate at startup. Publications created before schema 3 need review and republication to restore cross-model links. Server backups exclude private projects and unsynchronized device edits. See [desktop recovery](docs/desktop.md#storage-and-recovery) and the [deployment review](docs/enterprise-architecture.md).

## Automate

Create an access token under your account menu. Keep it in a protected environment variable named `TOKEN`. For a local server, list the databases visible to that account with the following request.

```sh
curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:4300/api/databases
```

`GET /api/commands` lists commands and inputs. Use `POST /api/databases/<id>/commands?dryRun=1` to preview a command before applying it. Replace the folder identifier in this example with a writable destination.

```json
{ "command": "createObject", "args": { "type": "role", "name": "Data steward", "groupId": "<folder id>" } }
```

## Develop and verify

| Command | What it runs |
| --- | --- |
| `npm run dev` | Development server and web app at [localhost:5173](http://localhost:5173) |
| `npm run typecheck` | TypeScript checks |
| `npm test` | Core, server and desktop provider tests |
| `npm run test:e2e` | Browser tests after a build. Install Chromium first with `npx playwright install chromium`. |
| `npm run check` | Type checks, unit tests, build and browser tests |
| `npm run desktop:test` | Separate Electron scenarios against the built app using temporary profiles |
| `npm run assistant:bench -- test-results/training` | Generate 30 synthetic Word files, a training project and review sheet, then test local retrieval after a build |

See [the architecture](docs/02-architecture.md) for the shared core, React editor, Fastify server and Electron desktop client. The [verification record](docs/verification.md) explains the test environment and which checks are still pending.

## Licence and references

[Apache 2.0](LICENSE). [ELK](https://github.com/kieler/elkjs) uses EPL 2.0, IBM Plex fonts use the SIL Open Font License and [multilingual E5 small](https://huggingface.co/intfloat/multilingual-e5-small) uses the MIT licence. The [desktop build script](scripts/build-assistant.mjs) bundles third-party notices for local search.

Process Designer is independent of ARIS. The [ARIS comparison](docs/ARIS-audit.md) and [feature workbook](docs/ARIS-audit.xlsx) document the 1.2.0 assessment and its limitations.
