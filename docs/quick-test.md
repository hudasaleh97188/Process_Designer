# First test on Windows · Process Designer 1.3.0

To try Word import or local process search, use the [Designer AI test](designer-ai.md) in a private project. The fictional company below is for testing synchronization and publishing.

Allow about 15 minutes. Use fictional information. Practice runs entirely on this computer. It uses the same editing, synchronization and publishing code as the shared application. Testing a real network, account or second reviewer needs a separate staging server.

## 1. Open the sample company

1. Review the [installation and checksum instructions](desktop.md#install). This Windows x64 build is unsigned. Close an older copy before installing.
2. Open **Process Designer**. Choose **Open practice workspace**. No Node.js installation, company account or Wi-Fi is required.
3. Check the company name **Meridian Supplies** and the **Practice** indicator. Wait for **Up to date**. If a company account is already open, synchronize pending work before signing out to enter practice.
4. Choose **Build from steps**, keep **EPC** and enter **Travel expenses**. Use a distinct name on repeat runs. Add these two rows with **+ Add step**.

| Task | Role |
| --- | --- |
| Review invoice | Buyer |
| Approve payment | Manager |

Choose **Create diagram**. Expect two green activities in order, with the roles beside them. Wait for **Up to date**.

## 2. Recover an offline edit

1. Choose **Go offline**. This pauses the practice connection without changing the computer’s network.
2. Double-click the first pink event, enter **Expense submitted** and press Enter. Wait for **Offline · Saved locally · 1 pending**.
3. Close the app fully. Reopen it and choose **Open practice workspace** again. Practice reconnects automatically. Open **Travel expenses** from the model list. Check that **Expense submitted** is still there and the status reaches **Up to date**.
4. Try **Go offline** and **Reconnect** once without closing the app. The pending count should stay clear.

Only use this forced-close test with practice data. For a company database, first choose **Make available offline** and confirm **Available offline**. Online-only edits can be lost if you close the app before the server acknowledges them.

## 3. See what a reader sees

1. Choose **Model → Publish to the portal… → Publish**. Open **Portal** on the left and select **Travel expenses**. Check for **Expense submitted**. If you use Simple mode, choose **Show advanced tools** first.
2. Select **Open designer → Model → Start a new draft**. Change the first event to **Unpublished revision**. Press Enter and wait for **Up to date**.
3. Open **Portal** and the same process. A reader should still see **Expense submitted**. Return via **Open designer** and check for **Unpublished revision**.
4. Select **Projects → Exit practice**. The example remains on this device. It cannot publish to your company.

## 4. Recover a private project

1. Under **On this computer**, enter **Finance** and select **Create project**. Use **Build from steps** to create a model called **Monthly expenses**. Wait for **Saved locally**.
2. Select **Projects**, open the three-dot menu for Finance, and choose **Rename project**. Enter **Finance team** and choose **Save name**.
3. Use **Save backup…** from that menu. Keep the downloaded `.pdb.json` file in a protected location. It contains readable, unencrypted project data.
4. Try **Archive project**, then open **Archived** and select **Unarchive**. Choose **Restore a backup** and select the saved file. Check for **Monthly expenses**, then return to **Projects**. Both **Finance team** and **Finance team (restored)** should exist.

Restoration creates a separate private draft. The original stays intact. Private projects only reach a company when you choose **Link to server** and confirm the destination. From then on, edit the company copy to synchronize.

## If something differs

Record the step, screen, workspace type, status text, expected result and actual result. Include the Windows version and app version. Use a screenshot with fictional data only. Keep the original project, backup and pending edits until the problem is understood. Never share passwords or a live database.

See [desktop operation and conflicts](desktop.md), [verification results](verification.md) and [the architecture review](enterprise-architecture.md) for company pilot requirements.
