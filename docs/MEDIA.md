# Media storage and recovery

Use a dedicated public Vercel Blob store per deployment environment. Production reads `BLOB_READ_WRITE_TOKEN`. Preview requires its own `PREVIEW_BLOB_READ_WRITE_TOKEN`. Without a binding local development can use `public/media/`, which stays out of Git. Upload only material intended for public access. Archiving removes library visibility and does not revoke a previously distributed public URL.

## Writes and failures

- Each upload or crop has a new key under `media/`. Both [Blob](https://vercel.com/docs/vercel-blob/using-blob-sdk) and local disk reject overwrites. A missing thumbnail can fall back to the original file.
- The asset row and audit record commit together. Cropping an in-use image creates a derivative. Replacing an unused image retires its previous files after commit. Purge requires an archived, unused asset.
- When a write is rejected before commit, cleanup considers only objects the provider confirmed it created. Before deletion it checks both key columns, archived rows and stored CMS content, including revisions. Shared keys are kept.
- A lost commit response, failed lookup or unsuccessful delete leaves the files in place for operator review. The storage log contains a correlation ID, outcome, duration and category. Find the matching entry in Vercel runtime logs and check database state before retrying. Refresh the library first to avoid creating a second asset after an acknowledged write with a lost HTTP response.

## Read-only reconciliation

1. Check the selected Doppler project, configuration, database branch and matching Blob store. Run `bun run media:reconcile --dry-run` from the repository root. No keys or objects are modified.
2. The inventory skips non-library keys and uploads less than 24 hours old. It compares older originals and thumbnails to stored references in batches. Review candidates are reported by a shortened digest. `--show-keys` prints paths for a private operator terminal only. Keep those paths out of tickets and public logs.
3. If a scan fails, fix the configuration or provider issue and repeat the whole scan. Compare two runs after active uploads have completed. Check external embeds and other consumers manually. This command has no deletion mode. A missing reference in one database cannot prove that a shared store has no consumers.
4. For missing or incorrectly removed files, restore from a verified backup using the provider’s recovery process. Recheck the original and thumbnail URLs and any pages using them. Never point a preview at a production store during recovery.

`bun run test` uses a fake Blob SDK. `bun run e2e` verifies on-disk objects and a disposable PostgreSQL database, including a failed insert, failed crop audit, retry, shared thumbnail, derivative and dry run.
