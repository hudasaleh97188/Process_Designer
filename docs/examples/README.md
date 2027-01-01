# Try local process search

These fictional examples work in the [Windows desktop app](../desktop.md#install). You can complete this exercise without an API key, a company account or a network connection after downloading the files.

## Download the project and a procedure

Open each link on GitHub and choose **Download raw file**. Keep the original filename and extension. If you cloned the repository, the files are already in `docs/examples`.

| File | Contents |
| --- | --- |
| [Training library.pdb.json](Training%20library.pdb.json) | Ten short BPMN processes in a private project backup |
| [01-en.docx](01-en.docx) | English procedure with a decision diagram embedded as a picture |
| [01-ar.docx](01-ar.docx) | Arabic procedure with a Word text box |
| [01-mixed.docx](01-mixed.docx) | Mixed Arabic and English procedure with a table |

## Find the match

1. In **Projects**, choose **Restore a backup** and select **Training library.pdb.json**. A new project called **Training library (restored)** opens.
2. Choose **Designer AI → Open document** and select **01-en.docx**. Check the heading, table rows and diagram. Leave all sections selected.
3. Choose **Find similar locally**. The results should include **Employee onboarding**. Select **Open** to inspect it or **Back to source** to keep your selection.
4. Repeat with the Arabic and mixed-language documents. Verify that the procedure calls for missing signatures when the employment file is incomplete. Search suggests a related process, so check the details before reusing it.

For a walkthrough with screenshots, open the [six-page guide](../Designer-AI-guide.pdf). To create a new diagram from the document, [configure an API](../designer-ai.md#connect-your-model) and review the request before sending. A text-only model requires deselecting embedded pictures.

## Reproduce the full evaluation

After [building from source](../../README.md#build-from-source), run the following command from the repository root.

```sh
npm run assistant:bench -- test-results/training
```

The script generates 30 Word procedures in three language groups, a ten-process backup, `Review.csv` and `reference.json`. The ranking columns record local search results. Fill in the remaining review columns after checking real model output against the expected roles and both decision outcomes. The script makes no generation requests. See the [evaluation results and limits](../designer-ai.md#pilot-validation).
