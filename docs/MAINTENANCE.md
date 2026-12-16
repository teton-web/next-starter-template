# Updating a product from the starter

## What belongs where

Start a new product with [one-time onboarding](ONBOARDING.md). Give it an independent Git history, its own origin, package name, Doppler project, database branches, Vercel link and provider accounts. Review the generated vision, agent instructions and README. Keep the MIT and font attribution. The public starter retains its first-run marker. An onboarded product has no marker. Never repeat onboarding to update an existing product.

Use the [platform decision](adr/0001-starter-boundaries.md) to scope each update.

| Area | What to compare |
| --- | --- |
| Platform | Runtime versions, dependency pairs, migration runner, schema, Route Handlers, validation, credential lifecycle, role checks, flag resolution, publication rules, media writes and their tests |
| Optional integrations | Resend, OAuth, payments, site gate, scheduled jobs, gallery and waitlist. Check stored preferences, the effective state, environment bindings and preview policy. Keep unused modules off. |
| Product | Vision, identity, domains, public assets, copy, localized routes, admin permissions, legal text, custom schema, integrations, secrets, deployment settings and operating procedures. Preserve these decisions in the product. |

## Adopt one change

1. Record the last adopted starter version and the candidate commit. Inspect the changes in a **separate** [starter checkout](https://github.com/teton-web/next-starter-template) without any product environment or data. If the previous snapshot predates a history reset, compare exported files and record a new baseline. Avoid merging unrelated histories or adding the starter as a deployment remote.
2. Start from a clean product integration branch. Record its last good commit, deployment ID and migration journal. Prepare a restorable copy before any database change. Select a small change and its tests. Review imports, generated types, related styles, dependency changes and any data compatibility requirements.
3. Create a scoped patch outside both repositories. For example, to adopt the image orientation fix, set `STARTER` to a separate starter checkout and `BASE` and `TARGET` to the reviewed starter commits on either side of that update. Run the following from the product checkout.

```sh
git -C "$STARTER" diff --binary "$BASE" "$TARGET" -- \
  lib/media/persist.ts tests/media-writes.test.ts > ../media-update.patch
git apply --stat ../media-update.patch
git apply --check ../media-update.patch
git apply ../media-update.patch
git diff --check
git diff --stat
bun test tests/media-writes.test.ts
```

4. If a hunk overlaps local work, stop and port the behavior and its regression test by hand. Compare the product identity and custom pages before and after. Keep the product's instructions, config, license, environment files and origin. When a dependency is required, update the product manifest deliberately and regenerate its Bun lockfile locally.
5. For schema changes, compare the journals first. On matching histories, carry the new schema, SQL, snapshots and journal as a unit. For divergent histories, adapt the schema to the product, run `bun run db:generate`, review the generated SQL and port any custom backfills into the new migration before applying it. Keep the product journal in order. Never rewrite an applied migration. Rehearse upgrades and empty installs using [disposable databases](DATABASE_MIGRATIONS.md).
6. Complete the checks below, record the result and commit on the product branch. Keep the patch and the starter's Git history out of that commit.

## Compatibility checklist

- [ ] Confirm the product origin, package and Doppler slug, deployment project, public identity, assets and local customizations are unchanged unless explicitly reviewed.
- [ ] Compare [toolchain requirements](TOOLCHAIN.md) and environment **names**. Check renamed settings, required keys, preview isolation and effective flags before enabling any integration.
- [ ] Run `bun install --frozen-lockfile`, `bun run verify`, `bun run audit` and `bun run e2e`. The browser suite uses synthetic fixtures. Test the product's own behavior separately.
- [ ] Apply reviewed migrations to a rehearsal branch twice, check existing rows and verify a rollback path. Pause writers for incompatible transitions.
- [ ] Review account access, a public page, draft isolation, a media reference, optional modules, keyboard navigation and a narrow viewport. For the example patch, use an orientation-tagged portrait and compare the original, stored dimensions and thumbnail.
- [ ] Check the exact preview and production aliases with the [launch checklist](LAUNCH.md). Record any skipped provider checks and the reason.

## Release note format

Keep a short entry per adopted change in the product's private release notes. Record only configuration names. The following example shows the order for a product with migrations through `0010` and no custom migrations.

| Field | Example |
| --- | --- |
| Baseline and target | Record both reviewed starter commits, the product commit and the last compatible deployment. |
| Behavior and compatibility | Node 24 and Bun 1.3.9. Account keys change, delivery state is persisted and CMS drafts are separate from the live copy. |
| Migration order | Pause edits and jobs. Snapshot data. Check for duplicate provider and account pairs. Resolve ambiguous pairs manually. Apply `0011` for account identity, `0012` for delivery history, `0013` for publication backfill and `0014` for audit fields and indexes. Verify the journal and public paths before resuming writes. |
| Environment changes | Review `DATABASE_URL_UNPOOLED` for the operator, `PREVIEW_DATABASE_HOST` for preview and separate preview storage and mail keys. For optional mail events review `MAIL_RECIPIENT_SECRET` and `RESEND_WEBHOOK_SECRET`. |
| Manual verification | Compare active publications and queued dates, sign in, open a private draft, verify a thumbnail, preview an email offline and check public discovery. Record the tested deployment ID and alias. |
| Rollback | Stop writes. Use a compatible application and data snapshot together. Preserve subsequent edits and reconcile on an isolated branch before switching back. Follow the [publication rollback procedure](PUBLISHING.md) for `0013`. Verify aliases again and reconcile external deliveries and media independently. |
