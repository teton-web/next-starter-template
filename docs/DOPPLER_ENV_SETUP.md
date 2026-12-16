# Doppler environment setup

This project uses [Doppler](https://www.doppler.com/) as the source of truth for secrets and environment configuration.

The app still reads configuration from `process.env`, because Next.js and Vercel receive secrets as environment variables. Doppler injects them locally and syncs them to Vercel through the Doppler integration.

## Doppler configs

| Doppler config | Use |
| --- | --- |
| `development` | Local development (`doppler.yaml` default) |
| `preview` | Vercel Preview (sync via Doppler → Vercel) |
| `production` | Vercel Production (sync via Doppler → Vercel) |

Map Doppler `preview` → Vercel Preview and Doppler `production` → Vercel Production when you configure the integration.

## Local development

1. Install the [Doppler CLI](https://docs.doppler.com/docs/install-cli).
2. Authenticate: `doppler login`
3. From the repo root, link this directory (once per machine):

```bash
doppler setup --project <slug> --config development
```

`doppler.yaml` defaults to the package name and `development`, so `doppler run` works without extra flags after setup.

4. Run commands through the package scripts:

```bash
bun run env:verify:doppler
bun run dev
bun run db:migrate
bun run db:seed
```

`build` and `start` stay as plain Next.js commands so **Vercel** can use environment variables synced from Doppler without the Doppler CLI on the platform. Use `build:doppler` / `start:doppler` when testing production builds locally.

Do not copy production values into `.env.local`. Keep secrets in Doppler only.

Required names are listed in `.env.example` and checked by `bun run env:verify`.

## Verify before importing

Run `bun run doppler:verify --config development` to check names only. The local Doppler CLI binding must match the package slug and the `development` default in `doppler.yaml`. For a different destination config, supply its name explicitly. Do not run imports under `doppler run`.

For an existing Vercel installation migrating to Doppler, verify the IDs independently in the provider dashboards. Both CLIs must be signed in, and the linked Vercel project must use the package slug. Choose one matching environment at a time. A dry run does not download an environment file or upload anything.

```bash
bun run doppler:import:vercel --team-id <team-id> --project-id <project-id> --environment preview --dry-run
bun run doppler:import:vercel --team-id <team-id> --project-id <project-id> --environment preview --apply --keys NEXT_PUBLIC_SITE_NAME,NEXT_PUBLIC_SITE_URL
```

Review the names before applying. The command skips existing names, reserved keys, keys outside `.env.example`, bootstrap values, branch overrides, integration ownership and non-readable variables. Apply uses a private temporary directory and verifies the imported names. Avoid simultaneous configuration edits. Check the selected config after any failed import. Never redirect raw provider output into Git.

For new projects, configure directly in Doppler. Sync only the appropriate config to each environment. Keep credentials server-only and use sensitive destination settings for hosted secrets. Never copy production credentials to a preview. If an integration cannot enforce that separation, use a separate scoped integration or provision the hosted settings directly from the corresponding approved config. Redeploy after changing build-time variables.
