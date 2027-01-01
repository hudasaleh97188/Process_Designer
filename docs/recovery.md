# Backup, upgrade and recovery

The central SQLite file includes all databases, users, permissions, model history, versions and publications. It also includes authentication records. Restrict access to backup operators. Use encrypted storage and a separate, protected off-host copy.

## Create a consistent copy

From the checkout on the server, use the production account, Node 24 and the same `PD_DATA` directory as the running service. By default the command reads `data/process-designer.db` relative to the working directory. Opening a missing source fails. It cannot create a replacement server.

```sh
export PD_DATA=/srv/process-designer/data
npm run backup -- create /srv/private-backups/designer
npm run backup -- verify "/srv/private-backups/designer/REPLACE-WITH-PRINTED-FILENAME.db"
```

Replace the placeholder with the printed file path. In the browser an administrator can also use **Users and server → Backup** and run the verification command on the downloaded copy. The CLI accepts schema versions 1 through 3 and checks SQLite integrity, foreign keys, expected tables and the highest transaction sequence of each database. It reports schema and row counts. It never upgrades the archive.

Schedule the create command using the server's job scheduler. The following Linux cron example assumes Node and npm are on the service account’s PATH. The destination is outside the application directory.

```cron
15 1 * * * cd /srv/process-designer && PD_DATA=/srv/process-designer/data npm run backup -- create /srv/private-backups/designer
```

The example runs at 01:15 server time. Configure the scheduler to report nonzero exits, missing output, or an old backup. Copy successful archives off-host, verify the copy, and define a retention policy with the process owner. The command never deletes older backups. No scheduled job or storage provider is configured by this repository.

## Upgrade to server schema 3

1. Let desktop users synchronize pending work and close editing sessions. Record visible database names, publication counts and a few representative processes.
2. Create a pre-upgrade backup and verify it. Keep it with the matching previous server source.
3. Stop the original writer. Test the upgrade on a copy in an empty directory. Start this release using the copied file named `process-designer.db`. Schema upgrades run at startup.
4. Check sign-in, permissions, links, approvals, and a disconnected draft. Old publications lack a record of cross-model links. Review and republish affected source models to show those links. Return pending older reviews for fresh submission if their links cannot be verified.
5. Upgrade the actual server during the agreed change window. Use the matching desktop client for incremental refresh. Older desktop clients still receive full snapshots.

## Restore drill

1. Verify the archive and copy it into a new empty directory as `process-designer.db`. Keep the original archive untouched. Never mix a restored database with the former writer's WAL or shared-memory files.
2. Use an isolated machine or a loopback-only port and direct `PD_DATA` to the new directory. Start the matching application version. The first account screen should not appear on an initialized company database.
3. Sign in afresh. Confirm restricted folders, history, pending reviews, the publication list and at least one linked process. Check that changes made after backup are absent. Run an edit on the test copy and restart it to confirm persistence.
4. Record the backup timestamp, restore duration and validation results. Repeat after upgrades and at regular intervals. Practice recovery of adverse conditions such as disk exhaustion separately.
5. For an actual recovery, stop all writers before redirecting the service to the verified data directory. Reassess sessions and API credentials, since a restored database can restore old authorization records. Reconcile changes acknowledged after the backup from independent records. Offline queues contain unacknowledged edits only.
6. For rollback to an older server use its matching pre-upgrade file. Preserve the newer data separately for reconciliation.

A server backup excludes private desktop projects and unsynchronized device queues. Follow the [desktop storage procedure](desktop.md#storage-and-recovery) for those. A server restore cannot recover a lost device key.
