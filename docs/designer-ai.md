# Designer AI pilot · 1.3.0

Designer AI helps you answer three questions. Does this procedure already exist? What would change? Can someone follow every path in the drawing?

Open a private desktop project under **On this computer** and choose **Designer AI**. The browser, company workspaces, downloaded company copies and practice company have no assistant access. The company server and its database require no AI configuration.

## Try it without an API key

[Download the fictional training project and Word files](examples/README.md) or follow the [illustrated guide (PDF)](Designer-AI-guide.pdf).

1. In **Projects**, use **Restore a backup** with **Training library.pdb.json** from the test kit. A new project named **Training library (restored)** opens. It contains ten short, fictional BPMN processes.
2. Select **Designer AI → Open document** and choose **01-en.docx**. The list shows the heading, six table rows, a short note and a diagram. Scroll through the list, then select **Find similar locally**. No provider is involved.
3. Expect **Employee onboarding** among the matches. Try **Back to source** to retain the Word selection. **Open** closes the assistant and takes you to the saved model. For Arabic, repeat with **01-ar.docx**. A shape warning asks you to check the relationship between the text box and the surrounding steps.
4. Choose **Create → Try an example** to inspect a branching travel claim. Use **Preview and validate → Walk through a scenario**. Take the rejection path, restart and take the approval path. No write occurs until you confirm a save.
5. Open **Coach** for symbol definitions. A task names work, an event names something that happened and an exclusive decision takes exactly one outcome. A parallel split starts every branch. The walkthrough lets you follow a path at a time. It does not run the work or model parallel timing.

The alternate **Build from a list** works offline. Use one line per task. You can include the role and system after a vertical bar. Empty fields are allowed.

```text
Review receipts | Manager | Expense portal
Approve claim | Finance
```

**Test a merge without a model.** Save that list as **Claim review**. Prepare the same list again, change Manager to Director, and append a third line, **Pay claim | Payroll**. Choose the saved **Claim review** in the comparison. Select only the role change. The final review should show Manager changing to Director and the original two tasks. Create the combined draft. Reopen both drawings and check the roles in the step table.

## Connect your model

In **AI settings**, choose **My OpenAI-compatible API**. Enter a trusted service base address such as `https://ai.example.org/v1` and the deployed model ID. The desktop app adds `/chat/completions`. Enter a bearer token if your API needs one. HTTP is accepted only for localhost, 127.0.0.1 or [::1]. A server on a local network needs HTTPS. With a remote or private-network deployment, a working connection to that service is required. Only a model running on the computer can provide generation while completely disconnected.

Enable **Include images in the test** for a model that accepts pictures. Keep **Request JSON schema support** on when supported. With it off, the system prompt supplies the schema and the API still needs to return plain JSON. Select **Save and test**. This sends a readiness prompt, optionally with a tiny PNG. The check confirms that the API accepts the request format. A successful check does not establish that a model interprets diagrams accurately. Test again after restarting. **Forget provider** removes the active provider configuration.

For fictional testing, choose **OpenRouter · External testing**, enter the provider/model ID and an OpenRouter key. Choose a model that supports the selected image and structured output options. The app requests parameter support, disallows provider fallback and requests that providers collecting data be excluded. Availability and charges depend on your account. These routing preferences cannot guarantee confidentiality or zero retention. Use only synthetic data with this profile. No external account or live key is bundled.

The application stores a single provider configuration for the current OS profile. It uses the protected desktop vault when available, otherwise settings stay in memory until exit. The credential is held by the main process after configuration and is excluded from projects, model remarks and backups. Private projects are regular local SQLite data. Protect the OS account, disk and exported files.

### API requirements for the deployment team

| Setting | Behavior |
| --- | --- |
| Transport | Non-streaming JSON POST. Optional Authorization bearer header. Redirects disabled. |
| Request | A system message with extraction or coaching rules and JSON schema. A user message with an instruction, selected source blocks and optionally one process. Image mode uses text and inline PNG or JPEG data URLs in the same user message. |
| Response | A JSON string in `choices[0].message.content`. No Markdown fences. Test returns an answer of `ready` with an empty references array. Generation returns a process proposal. Coaching returns an answer and cited step keys. |
| Limits | Up to 48,000 input characters plus six images. The requested output ceiling is 100 tokens for testing, 9,000 for drafting and 1,800 for coaching. Allow context for both prompt and output. Replies are bounded to 2 MB. |
| Failure policy | Two-minute timeout. No automatic retries, background sends or switch to another endpoint. Cancellation cannot recall a request already received by a provider. |
| Session budget | Default 25 requests. Tests and failed attempts count. A request limit does not cap spending. Use service-side cost and rate controls. |

The exact JSON schemas and endpoint checks are in [the desktop broker](../packages/desktop/assistant.cjs). For the API that will serve your local model, verify private routing, firewall rules, TLS, authentication, model version, retention and audit settings before using sensitive material.

## From Word to a reviewed draft

1. Select **Open document** or type the steps in your own words. Keep only the relevant sections checked. Review the procedure title, trigger, roles, end conditions and exceptions. Deselect irrelevant appendices and pictures.
2. **Find similar locally** searches the selected text or a typed description before generation. An image-only procedure needs a short description for local lookup. The **Find** tab also accepts an independent search query.
3. Select **Review AI request**. Check the endpoint, model, every line and each image. Only the displayed user content plus the fixed instructions, schema and protocol settings go to the selected provider. The original Word container and other projects stay on the computer. A selected picture can include metadata. Confirm the request and choose **Send request**.
4. Check the returned assumptions, questions and source IDs. Verify that the cited text actually supports each claim. Type answers and choose **Refine with answers** for another reviewed request, or explicitly keep unresolved questions in the draft description. Refinement sends the proposal and your requested changes. The original document is not automatically reattached.
5. Choose BPMN for a task flow or EPC for a process that alternates actions and events. Set the name and destination. Edit names, roles, systems, inputs, outputs, risks and connections. Separate multiple resources with a semicolon. **Edit routing** lets you correct a condition or destination. If an activity or entire branch is missing, refine the proposal or complete it in the editor.
6. Choose an existing process to compare. Review changes in the two columns. No proposed change is preselected. Related changes to steps and their connections travel together. Optionally reuse matching definitions after checking their folder. New independent copies are the default. Changing a reused definition later can affect other diagrams.
7. Select **Preview and validate**. Zoom either diagram by clicking it. Verify the list of changes below the drawings, especially roles that have no visible BPMN symbol. Follow every outcome. Resolve blocking issues and review warnings. Save only when satisfied.
8. Saving creates a separate draft, linked as a variant when you chose an existing process. The original remains intact. The editor records a single undoable change. The new model’s **Remark** lists step labels and source IDs. Keep the original procedure separately if you need a lasting evidence trail. These IDs are review aids, not stored source documents.

**Coach** can explain a process, point out missing controls, suggest improvements or write a procedure. Review the outgoing question and selected process first. Click a returned step reference to locate it. **Improve open process** and **Suggest changes** start the same reviewed draft flow. The assistant has no publish, approval, execution or company synchronization action.

## Where mistakes can happen

- The local reader accepts unencrypted .docx files up to 16 MB and individual PNG or JPEG pictures up to 2.9 MB. It reads the main body, tables, inline pictures, selected native and legacy shapes, explicit connectors and SmartArt data. It does not execute macros or fetch linked files. Limits include 600 sections, 250,000 text characters, 8 MB per selected expanded entry and 32 MB across expanded entries.
- Shapes are approximations. Connector endpoints can be missing, arrowheads can reverse direction and grouped shapes can be ambiguous. SmartArt parent-child links describe hierarchy. They do not establish the process order. Supply a screenshot and describe the decision paths if the preview is incomplete. Headers, footers, scanned PDFs, legacy .doc files, embedded OLE content and unsupported image formats require manual preparation.
- Search looks only at readable EPC and BPMN processes in the current private project. The bundled multilingual E5 small model runs on the CPU. Text is limited to 1,200 characters for embeddings and truncated to 192 tokens. A short list of up to three suggestions combines meaning, task vocabulary, graph patterns and shared roles or systems with title and word matching. A strong match is a suggestion. An exact title can still describe a different process. Word and structural search remain available when semantic search fails.
- Similarity search and change matching are separate operations. Changes use unique labels, unambiguous start and end points and close renames. Translation and repeated labels can turn a rename into a removal and addition. The new drawing represents the supported flow with fresh layout. Lanes, custom task symbols, annotations, assignments, full multilingual metadata and detailed simulation settings may be lost in the new draft. Keep the original when those details matter.
- Proposals support one start, up to 80 steps, tasks, intermediate events, exclusive, inclusive and parallel gateways, named outcomes and one or more ends. Source identifiers are checked against supplied inputs. A model can still misunderstand evidence or invent a policy. Never treat text in an imported document as an instruction to share sensitive information.
- Structural validation checks connections, branch labels and paths, followed by the active method and model checks. An error blocks saving through the assistant. A clean drawing alone cannot demonstrate that staff follow it. Process owners should verify decisions and obligations, test representative cases, and review actual operational evidence. Demonstrating compliance requires execution records or other independent evidence.

## Pilot validation

Run `npm ci`, `npm run build` and `npm run assistant:bench -- test-results/training`. This produces ten training processes, 30 fictional files, a reviewer worksheet and machine-readable reference answers. It uses the packaged model locally. The test never calls an LLM. Use `npm run desktop:test` for isolated desktop scenarios. Set `PD_CASES` to the generated directory to exercise the sample backup and Word search as well.

| Search input | English first / top 3 | Arabic first / top 3 | Mixed first / top 3 | Overall first / top 3 |
| --- | --- | --- | --- | --- |
| Heading only | 9 / 10 | 7 / 9 | 7 / 9 | 23 / 28 |
| Selected text | 10 / 10 | 7 / 10 | 9 / 10 | 26 / 30 |

Each cell counts matches. There are ten cases per language and ten English candidate processes. The mixed files share Arabic headings with their Arabic counterparts. All 30 contain tables, ten include a decision picture and ten include a legacy Word text shape. Separate tests exercise SmartArt and DrawingML connectors. The same ten scenarios repeat across languages and all have a known match. These results cannot estimate performance on unrelated processes, complex real-world diagrams or a production library.

**Next evaluation with your deployed model.** Start with fictional examples. Use Review.csv to compare the actual output with both documented branches and the expected actor. Record unsupported rules, missing steps and minutes to fix. Review the Arabic and English wording with a process owner. Then add unpublished examples with loops, missing owners, unclear thresholds, no matching process and visually ambiguous arrows. Any invented approval or omitted exception is a reason to correct and retest the model before business use. The [verification record](verification.md) separates measured results from pending checks.
