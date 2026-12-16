# Media storage and recovery

Use a dedicated public Vercel Blob store per deployment environment. Production reads `BLOB_READ_WRITE_TOKEN`. Preview requires its own `PREVIEW_BLOB_READ_WRITE_TOKEN`. Without a binding local development can use `public/media/`, which stays out of Git. Upload only material intended for public access. Archiving removes library visibility and does not revoke a previously distributed public URL.

Filter by missing descriptions and choose **Edit alt text** to update an image wherever it is used. Deliberately decorative images can keep an empty description. Review the wording in each published context.

## Writes and failures

- Each upload or crop has a new key under `media/`. Both [Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk) and local disk reject overwrites. A missing thumbnail can fall back to the original file.
- The asset row and audit record commit together. Cropping an in-use image creates a derivative. Replacing an unused image retires its previous files after commit. Purge requires an archived, unused asset.
- When a write is rejected before commit, cleanup considers only objects the provider confirmed it created. Before deletion it checks both key columns, archived rows and stored CMS content, including revisions. Shared keys are kept.
- A lost commit response, failed lookup or unsuccessful delete leaves the files in place for operator review. The storage log contains a correlation ID, outcome, duration and category. Find the matching entry in Vercel runtime logs and check database state before retrying. Refresh the library first to avoid creating a second asset after an acknowledged write with a lost HTTP response.

## Gallery albums

Enable galleries in **Features** and open **Galleries**. A new album starts as a draft. Uploading into an album saves the library file first. If the attachment fails, use **Retry attachment** or search for that file in the library. Reuploading creates a different file. An album edit commits its usage changes and audit record together. Published albums show media changes immediately.

Covers must be active images in the album. Removing a cover releases both the item and cover references. Deleting an album leaves the library files in place. Remove all active uses before archiving a file. Run `E2E_SUITE=core E2E_SPEC=gallery bun run e2e` for the mobile workflow, attachment rollback and retry.

## Read-only reconciliation

1. Check the selected Doppler project, configuration, database branch and matching Blob store. Run `bun run media:reconcile --dry-run` from the repository root. No keys or objects are modified.
2. The inventory skips non-library keys and uploads less than 24 hours old. It compares older originals and thumbnails to stored references in batches. Review candidates are reported by a shortened digest. `--show-keys` prints paths for a private operator terminal only. Keep those paths out of tickets and public logs.
3. If a scan fails, fix the configuration or provider issue and repeat the whole scan. Compare two runs after active uploads have completed. Check external embeds and other consumers manually. This command has no deletion mode. A missing reference in one database cannot prove that a shared store has no consumers.
4. For missing or incorrectly removed files, restore from a verified backup using the provider’s recovery process. Recheck the original and thumbnail URLs and any pages using them. Never point a preview at a production store during recovery.

`bun run test` uses a fake Blob SDK. `bun run e2e` verifies on-disk objects and a disposable PostgreSQL database, including a failed insert, failed crop audit, retry, shared thumbnail, derivative and dry run.

## Library and reviewed actions

Search filenames, titles or image descriptions. Visibility, type, usage and missing-alt filters apply before paging. The counts describe the full filtered set. A CMS hero may have separate working and live uses. The hero chooser lists active images only. An image selected on a different page stays visible. Refreshing or failed results cannot be selected. Reload a failed search with Retry.

An administrator can select up to 50 files across pages, choose an action and review the exact selection. The server rechecks the current role, filters, usage and reviewed versions before applying. Files that have changed or fall outside the filters remain untouched. Review the per-file reasons and retry only the remaining selection. Archive skips in-use assets. To reverse it, switch to Archived, select the files and review Restore. No action sends notifications.

The CSV inventory contains IDs, types, sizes, dimensions, presence of alt text, usage, visibility and creation dates. Adding filenames requires explicit inclusion before review. Names can contain sensitive text, so handle the downloaded inventory privately. The server quotes cells and prefixes spreadsheet formula markers. No storage URL, key, free-form caption, uploader, email or message enters the CSV. A review and a confirmed operation both use the bounded media batch endpoint. The audit history records counts and outcome only.
