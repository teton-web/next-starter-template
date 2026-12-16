# Database migrations

Schema changes for Neon are applied **only through versioned Drizzle migrations** under `drizzle/`. Do not use `drizzle-kit push` / `bun run db:push` / `db:push:force` (those scripts exit with an error).

## Why

- Preview, production, and local DBs stay reproducible from the same SQL history.
- Code reviews can inspect DDL before it hits shared databases.
- Empty Neon branches can be bootstrapped with `db:migrate` alone (then seed if needed).

## Workflow

1. Edit TypeScript schema in `lib/db/schema/`.
2. Generate SQL:

   ```bash
   bun run db:generate
   ```

3. Review the new `drizzle/00xx_*.sql` file (and journal entry under `drizzle/meta/`). Prefer additive, idempotent changes when possible.
4. Commit **schema + migration together**.
5. Apply on the environment that needs the change:

   ```bash
   bun run db:migrate
   ```

Assign one migration operator per environment. Vercel builds and startup never run migrations. Test the reviewed SQL against a disposable database, take a recoverable snapshot of the target and apply compatible migrations **before** deploying dependent code. Use the matching Doppler config explicitly, for example `doppler run --config preview -- bunx --no-install drizzle-kit migrate`. Verify the journal and smoke checks. If SQL fails, confirm rollback and journal state, repair the cause and rerun. Roll back code to a compatible build. Restore a backup only after reviewing later writes.

## Environment ownership

Use separate databases for development, preview and production. Keep credentials in their corresponding Doppler config. Use `DATABASE_URL` for pooled Neon application traffic and `DATABASE_URL_UNPOOLED` for migrations on the same endpoint and database. The migration command rejects mismatched hosts or database names. A single direct URL works for local TCP PostgreSQL and direct Neon connections. `NEON_DATABASE_URL` is a legacy runtime fallback. Give the direct connection only to migration operators. Never put production settings in preview or a preview branch in production.

Before migration 0011 pause account writes and check `SELECT provider_id, account_id, count(*) FROM accounts GROUP BY 1, 2 HAVING count(*) > 1` privately. Resolve all duplicates without combining separate users. The migration retains existing issuer values, makes that field optional and enforces provider/account uniqueness. Restart every app instance. See the [Better Auth upgrade guide](https://better-auth.com/docs/guides/1-7-upgrade-guide).

## Optional Neon previews

The manual path needs no service token. In the Neon console use a separate preview project and an empty database with no application tables, set an expiry, and copy only its preview connection settings to the preview config. Migrate from the beginning and use synthetic fixtures. Remove that branch after review and confirm deletion in the console.

For CLI use, sign in with `neon auth` and create a dedicated empty non-default parent called `preview-empty` in the preview project. Ensure it has **no application schema**. A schema-only branch from a populated database can contain tables without migration journal rows. Check the project and parent IDs in the console. Use one active preview per checkout.

```sh
bun run preview:db --project <preview-project-id> --parent <empty-branch-id> --dry-run
bun run preview:db --project <preview-project-id> --parent <empty-branch-id> --apply
# Set the preview URLs privately, migrate and seed that branch, deploy and review.
bun run preview:db --project <preview-project-id> --parent <empty-branch-id> --cleanup --dry-run
bun run preview:db --project <preview-project-id> --parent <empty-branch-id> --cleanup --apply
```

No provider call occurs without `--apply`. Creation requests schema-only with a 24-hour expiry. Cleanup checks the live identity, parent, project, expiry and protected/default status against the local Git receipt before deleting only the created ID. If the CLI fails after creation or expiry removed the branch, inspect the console for the generated preview and verify removal before discarding the stale receipt at `git rev-parse --git-path preview-branch.json`. Remove preview bindings when done. See [Neon branching](https://neon.com/docs/introduction/branching).

## First-time empty database

```bash
bun run db:migrate
bun run db:seed
```

Supply `SEED_ADMIN_EMAIL` and a unique `SEED_ADMIN_PASSWORD` (12 or more characters, at most 72 bytes) directly to the seed operator. Remove those values after setup. A second run never resets credentials, reactivates a user or elevates an existing account. First sign-in requires a password change. Defaults are limited to explicit test or development mode on loopback without a hosted config. Never sync bootstrap settings into the runtime.

## Disposable rehearsal

Use a non-root account with matching PostgreSQL utilities (`initdb` and `pg_ctl`) on PATH. Run `bunx --no-install playwright install chromium` once, then `bun run e2e` from a clean shell outside Doppler. Remove database, port and browser overrides. The runner creates a password-protected private cluster on loopback, checks the data directory, applies every migration twice, exercises rollback and repeat seeding and runs the production build in a temporary copy. Chromium signs in and publishes a draft. An independent anonymous client checks the page before and after removal. The runner stops the server and cluster and discards all fixtures on success or failure. If interrupted by a machine crash, verify the temporary data path and stop only that private cluster before removing its directory.

## Scripts

| Script | Purpose |
|--------|---------|
| `bun run db:generate` | Create migration SQL from schema drift |
| `bun run db:migrate` | Apply pending migrations for the active Doppler config |
| `bun run db:studio` | Drizzle Studio |
| `bun run db:push` / `db:push:force` | **Disabled** — print error and exit 1 |
