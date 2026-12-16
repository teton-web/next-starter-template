# Publishing and recovery

Create a page or article in **Admin → Content**. Save a draft before opening **Preview saved** in a new tab. Only signed-in editors with moderation access can preview. The public page, article list and discovery files continue to use the last published copy, even if the working title, hero or URL has changed. Review is a private working state.

- **Publish** replaces the live snapshot and records a revision. The original publication date is stable while live. A later edit updates the modified date.
- **Save draft**, **Submit review** and **Restore** all cancel pending publication. Restore copies the selected revision into a new draft and preserves the live snapshot. Review the copy before publishing.
- **Unpublish** withdraws the page and all its aliases. Its last address remains reserved. Deleting an offline, unscheduled draft permanently removes its history and releases its addresses.
- An edit conflict returns HTTP 409. Copy your changes before reloading the latest version. Reapply and save. The editor warns before following an in-app link or closing the document with unsaved changes.

## Address changes

The editor offers a permanent redirect with both paths visible. Leave it selected to preserve inbound links. An API caller changing a previously published address must specify `redirectPrevious` when publishing. A redirect stores the entry ID. Renaming again takes existing aliases straight to the current path. Returning to an old slug consumes that alias. Previously cached permanent responses may persist in browsers or upstream caches. Test a revert with an uncached client.

Only local addresses generated from validated slugs are allowed. The transaction reserves a path per locale against drafts, live copies, withdrawn copies and aliases. Public routes use the default locale. Queries run at the page, outside the proxy.

## Scheduling

Configure `CRON_SECRET` and turn on **Cron** and **Scheduled publish**. Times are entered in the browser’s named time zone. A skipped local minute is invalid. For a repeated minute, choose the first or second UTC instant. The database stores a time-zone-aware instant. **Schedule** sets the earliest allowed publication. The actual change happens when the worker succeeds.

The bundled `0 0 * * *` runs daily in production. Allow 00:00–00:59 UTC on the first daily run after the selected time. A time selected during this window can be picked up if the job has yet to run. Missed runs wait for the next successful invocation. Vercel Hobby supports one invocation per day per job. For more frequent runs on an eligible plan, change the expression in `vercel.json`, the matching editor window in `lib/cms/scheduled-publish-pure.ts`, its help text and the cadence tests together. Check [Vercel cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) first.

A paused flag leaves queued entries private. Cancel any unwanted schedules before re-enabling. Each run locks due rows and skips rows another worker owns. Revision, audit event, redirects, hero usage and publication commit together. A failure rolls the batch back. Check redacted operation logs, restore missing image references if needed, and retry the authorized job. An already committed schedule is cleared. Public readers use request-time queries and writes expire the related cache tags.

## Upgrade and rollback

1. Pause editor writes and cron. Take a restorable database branch or snapshot and record the previous application version. Verify the intended direct migration endpoint.
2. Rehearse `bun run db:migrate` against a copy. Migration `0013` copies currently published rows, treating older naive dates as UTC. It reserves live heroes separately and keeps future releases queued. Compare the prior public paths with active rows in `cms_publications`. Check the time zone of any older custom imports first.
3. Apply versioned migrations to the intended database. Deploy the matching code before reopening writes. Compare public and preview responses, inspect hero usage, and test a rename and restore on the disposable copy. Enable cron only when ready.
4. For rollback, freeze writes again. With no intervening writes, restore the pre-upgrade snapshot and the matching prior deployment. If edits have occurred, preserve an export and reconcile working copies, aliases and active publications on a separate branch before switching. A code-only downgrade reads the wrong table and can expose unpublished changes. Keep the original backup until both surfaces have been verified.

Run `bun run e2e` to rehearse legacy rows, concurrent edits, withdrawal, time changes, overlapping jobs and a failed audit transaction on disposable PostgreSQL.
