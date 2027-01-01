# Process Designer documentation

[Project home](../README.md) · [Version 1.3.0 verification](verification.md) · [Designer AI guide (PDF)](Designer-AI-guide.pdf)

## Pick a first exercise

| You want to… | Follow this guide | Expected result |
| --- | --- | --- |
| Draw your first process | [Private project](desktop.md#start-a-process-privately) | Tasks become an editable EPC or BPMN diagram. |
| See what a reader can access | [Practice company](quick-test.md) | A new draft changes the editor while readers keep seeing the published version. |
| Find an existing process from a procedure | [Fictional Word examples](examples/README.md) | An English or Arabic procedure leads to a matching process in the local project. |
| Review a proposal and combine changes | [Designer AI](designer-ai.md#from-word-to-a-reviewed-draft) | A linked draft contains your selected changes. The original stays intact. |
| Connect a model | [API settings](designer-ai.md#connect-your-model) | A readiness check runs before you send any procedure. |
| Edit an authorized company copy offline | [Travel and synchronization](desktop.md#prepare-for-travel) | Saved edits resume on reconnect. [Conflict resolution](desktop.md#resolve-a-conflict) lets you choose between competing changes. |

## Understand the approval process

1. **Draft.** The designer records what is supposed to happen. Use the step table to check who performs each task and which systems and documents are involved.
2. **Validate.** Review the model checks. Follow each decision path, including rejection, return and escalation. An error-free drawing can still misstate a policy.
3. **Review and publish.** Confirm the procedure with its owner. Follow the [company publication workflow](desktop.md#publish-for-readers) and check the reading portal using a reader account.
4. **Check actual performance.** Collect evidence from the systems where work happens. For an invoice, compare the recorded approver, amount and payment time with the approved process. The diagram and its simulation alone cannot show that the control operated.

## Operate a shared installation

- [Server setup and configuration](../README.md#run-it-for-a-team) covers the first administrator, HTTPS, ports and the data directory.
- [Desktop storage and recovery](desktop.md#storage-and-recovery) covers local files, protected credentials and pending edits.
- [Backup, upgrade and recovery](recovery.md) explains consistent SQLite backups, schema upgrades and a restore drill.
- [Enterprise architecture review](enterprise-architecture.md) records the 1.2.0 synchronization design, measurements and rollout considerations, which still apply to the 1.3.0 server.

## Develop and evaluate

- [Build and run](../README.md#build-from-source) and [test commands](../README.md#develop-and-verify)
- [Architecture and data flow](02-architecture.md) and [REST command example](../README.md#automate)
- [Current verification and open checks](verification.md) and [Designer AI evaluation](designer-ai.md#pilot-validation)
- [Feature comparison with ARIS](ARIS-audit.md) and [Excel workbook](ARIS-audit.xlsx), assessed for 1.2.0
- Historical material includes [research notes](01-research.md), the [original comparison](03-parity.md) and the [initial test report](04-test-report.md).
