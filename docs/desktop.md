# Process Designer for Windows

## Designer AI in version 1.3.0

Use **On this computer** for the [Designer AI pilot](designer-ai.md). Search and try an example locally, then optionally configure a model API. Only the private desktop editor has this feature. The shared server has no new AI endpoint or migration.

## Choose where work belongs

| Goal | Start here | When the network returns |
| --- | --- | --- |
| Try editing, recovery and publishing | Choose **Open practice workspace** while signed out | The fictional company and all test data stay on this device. |
| Keep a project private | Create it under **On this computer** | It stays private until you explicitly copy it to a server. |
| Edit a company draft on the go | Sign in and choose **Make available offline** before disconnecting | Pending changes synchronize automatically while the app runs. Conflicts pause the queue. |
| Work on a company database without downloading it | Open the **Online only** database | Editing requires a connection. Wait for **Up to date** before closing. |

### Install

On GitHub, open **Actions → Windows desktop**. Choose a successful run for the revision you want and download **Process-Designer-Windows-x64** under **Artifacts**. Sign in to GitHub to download artifacts. Extract the ZIP and compare the installer hash with the accompanying `.sha256` file. If there is no successful run or the artifact has expired, [build the installer from source](../README.md#run-the-desktop-app).

Use 64-bit Windows and the per-user installer `Process-Designer-1.3.0-x64.exe`. This build is unsigned and Windows may warn about an unknown publisher. Verify its origin and checksum with your administrator before running. The PowerShell command `Get-FileHash .\Process-Designer-1.3.0-x64.exe -Algorithm SHA256` prints the digest. Follow your organization’s application policy.

Close any running copy, run the installer, select the installation directory and open **Process Designer** from Start. For updates, close the application and install the new build in the same directory. Uninstall through Windows **Installed apps**. Project data stays in your Windows profile. This build has no automatic updater.

### Try the example first

Follow [the first test](quick-test.md). Practice uses a separate SQLite file and a background worker inside the application. The worker invokes the same server routes in memory. It never listens for incoming network connections. **Go offline** and **Reconnect** pause and resume this example. Exiting practice returns to the sign-in screen. Reopening practice resumes the same data. Use fictional names and information.

### Start a process privately

1. Enter a project name and choose **Create project**. This works without an account or server.
2. Choose **Build from steps**, enter a process name, and select EPC or BPMN. Enter tasks in order and optional roles and systems. Matching roles and systems are reused. Choose **Create diagram**.
3. Edit the diagram to add branches or change start and end events. **Simple mode** hides selected advanced tools. Use **Show advanced tools** to bring them back. Click **Favorite** to pin a model in this profile.
4. Wait for **Saved locally**. Return through **Projects** to reopen this project later.

### Protect a private project

From **Projects**, open the three-dot menu next to a project. **Rename project** changes its title in the list. **Archive project** hides it until you choose **Archived → Unarchive**. Archives stay on this device.

Use **Save backup…** and keep the resulting `.pdb.json` file on a protected drive. Private projects, their backups and practice data rely on your Windows account and disk protection. The app does not encrypt them. **Restore a backup** accepts files up to 64 MiB, checks the model graph, clears locks and restores drafts as a new project. Keep the original until you have opened and checked the copy. This file contains current project data only. Use the [server backup procedure](recovery.md) for company accounts, history and publications.

### Start sharing

Enter your organization's server origin, for example `https://designer.example.org`, user name and password under **Company server**. Only HTTPS origins are accepted outside loopback development. Use an account on a server running this release.

To share a private project, choose **Link to server**, pick a company database and a writable folder, review the model and object counts and choose **Create shared drafts**. A new folder inherits its parent's permissions. The copy gets fresh identifiers. Comments, configuration and approvals stay behind. This operation does not publish anything.

**Continue editing the company copy.** The private original stays separate. Linking it again creates another copy. If the connection dropped during creation, check the destination before starting a new link.

### Prepare for travel

1. An administrator must enable offline access for this database. The app also requires secure operating-system storage.
2. In **Projects**, choose **Make available offline**. Wait for **Available offline**. This downloads the part of the database you can read. Repeat for each database you need.
3. Open the company database before leaving and check for **Up to date**. Check the sign-in expiry on **Projects**. Offline access lasts up to seven days from the last desktop sign-in. Sign out and reconnect while online to renew it after synchronizing.
4. Edit the downloaded workspace normally. **Offline · Saved locally** and a pending count indicate that edits are stored on this device. The queue survives application restart. Reopen the app to resume synchronization.
5. Keep the app running when the server becomes reachable. **Up to date** means the server has acknowledged the changes and the app refreshed its view. **Remove download** is available once the queue is empty.

Online-only workspaces become read-only when disconnected. An edit already in flight can be held in memory until the connection returns. Closing or losing the session before acknowledgement can lose it. Download essential work before disconnecting.

### Resolve a conflict

The server checks the current account, permissions, draft status, locks and original values before it accepts changes. Edits to different fields can merge. A conflict pauses the affected workspace's ordered queue. Other projects can continue.

Open **Review changes** to inspect the saved transaction. For a field conflict compare **Before**, **Server** and **Mine**.

- **Apply my edit** resubmits your transaction against the displayed server values. A newer conflicting edit will pause it again.
- **Retry** tries the same edit after a lock, review or permission issue has been resolved.
- **Discard this edit** drops the entire saved transaction and replays later queued work. Check whether any later edit depended on it.

Closing the dialog keeps the pending edit. A deleted item may need to be recreated manually. Capture the saved changes before discarding. If the administrator disables offline access or revokes access, the cached view is removed on contact. Encrypted pending edits stay on the device. After rights are restored, sign in to the same server with the same account and download the database again.

### Publish for readers

Saving or synchronizing a draft never publishes it. Finish synchronization first. Use the online review and publication controls. To continue editing a published process, choose **Model → Start a new draft**. This requires write access and the 1.2.0 server. Readers keep the published version until a new publication or withdrawal. The server rejects an open review, stale status or a lock held by another author. Use the browser for locks, administration and live collaborator cursors. A manager can publish directly when policy allows. If second-person approval is enabled, submit for review and have another authorized user approve. Pending reviews must be completed. Changed review content requires a fresh review.

The reading portal at `/p/<database-id>` uses saved publications. A future Connect client can request `GET /api/databases/<id>/portal?model=<model-id>` with an authorized account to render the selected model with its own published definitions. The list endpoint combines visible publications. Fetch the selected model again when navigating between publications. This release provides the existing portal and its API. A separate Connect product remains future work.

## Operate the shared server

Use Node.js 24 with npm. Run `npm ci`, `npm run build` and `npm start` in the repository. The default local address is `http://127.0.0.1:4300`. The first account becomes administrator. Follow [the deployment settings](../README.md#run-it-for-a-team) for a company HTTPS reverse proxy, original Host header and browser WebSocket support. The desktop app bundles its own interface. Its practice service uses in-process requests. No listening port or separate Node.js installation is needed on the user’s computer.

**Back up before upgrading.** Use **Users and server → Backup**. By default the central file is `data/process-designer.db`. Starting this release upgrades the database to schema 3. Schema 2 added the offline flag, disabled by default. Schema 3 preserves that setting and records transaction fingerprints and model detail links. Older publications need a fresh review and publication to restore cross-model links. See the [upgrade procedure](recovery.md). An older server rejects the newer file. For rollback restore the pre-upgrade backup into a separate clean data directory with the old server.

In the browser, open the home page as an administrator, select **More** on the database, then **Allow desktop offline access**. Use **Disable desktop offline access** to reverse the policy. It governs downloads in this application. It cannot erase an unreachable device or prevent an authorized user from exporting information. Access revocation reaches a disconnected device on contact or when the local session expires. Use managed devices, screen locks and disk encryption.

### Storage and recovery

The app stores `projects.sqlite` under Electron's user data folder, normally `%APPDATA%\Process Designer`. Keep the app closed when copying or restoring this directory. Keep a separate backup of private projects and test recovery before replacing a device.

- Private projects are compressed SQLite records protected by the Windows profile's file permissions. They have no application-level encryption.
- Company snapshots, pending edits and the session are encrypted with AES-256-GCM. Electron secure storage protects the key. The account and server origin scope each download. The Windows profile and its protected key are required to read a backup. A copied database alone is insufficient. Sign-out locks company content. Without secure storage, private work and online company access are still available.
- Favorites and recent model identifiers use local profile preferences. They do not roam between devices.
- The desktop client polls for a revision while running. Eligible clients receive just the changed or removed entities. A restricted view, new server instance or policy change needs a fresh snapshot. Large repositories, high latency and large numbers of clients need capacity testing before an organization-wide roll-out. The browser continues to use WebSockets.

### Build and validate

After `npm ci` and `npm run build`, start the desktop app with `npm run desktop`. Run `npm run desktop:test` with a display. `npm run desktop:win` builds the Windows x64 installer under `dist/`. The Windows workflow installs it in a temporary directory and runs the desktop smoke tests against that installed executable. See [verification and outstanding checks](verification.md).
