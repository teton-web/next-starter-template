# Next.js Starter Template

A production-ready Next.js starter with **Better Auth**, Neon/Drizzle **migrations only**, Doppler-oriented secrets, App Router hardening, and optional product surfaces behind `isEnabled`.

**License:** [MIT](LICENSE) © Teton Web Ventures LLC. Public template: [github.com/teton-web/next-starter-template](https://github.com/teton-web/next-starter-template). GitHub **About** and topics: Better Auth (`better-auth`), not Auth.js.

Platform boundaries: [ADR 0001](docs/adr/0001-starter-boundaries.md) · flags: [docs/FEATURE_FLAGS.md](docs/FEATURE_FLAGS.md).

Pull requests target **`origin/dev`**. Start with the [deployment and launch checklist](docs/LAUNCH.md) and [local verification](docs/TOOLCHAIN.md). For an existing product, follow [downstream maintenance](docs/MAINTENANCE.md).

## Features

- **Next.js 16** with App Router
- **Drizzle ORM** with Neon PostgreSQL (migrations only — never `db:push`)
- **Better Auth** — credentials + optional Resend magic link + optional Google OAuth behind flag `oauth` (no public signup)
- **Feature flags** — Node `isEnabled`; Doppler `FEATURE_<KEY>=0` hard-off; `/admin/features` for optional modules
- **Resend** + React Email templates with [offline previews, delivery tracking and retries](docs/EMAIL.md)
- **Tailwind CSS 4** + **shadcn/ui**
- **TypeScript** (build fails on type errors)
- Preview/production **site gate** (flag + hashed password on `/admin/features`; local `dev` ungated)
- [Publishing](docs/PUBLISHING.md) for pages and articles, with separate live copies, revisions, scheduled release and redirects
- [Media library](docs/MEDIA.md) with search, crops, usage tracking and reviewed batch actions
- [Site identity](docs/SITE_IDENTITY.md), contact form, privacy and terms, RSS feed, sitemap, `llms.txt` and social images
- [Activity and retention reporting](docs/OPERATIONS.md) for administrators
- Session-gated uploads with MIME/signature checks

## Getting started

Follow the questions in [`AGENTS.md`](AGENTS.md) and run [onboarding](docs/ONBOARDING.md) once in a fresh product repository. The command writes `AGENTS.md`, `VISION.md` and `README.md`, retargets setup and removes the first-run marker. You can run it without an agent or an issue tracker.

### Prerequisites

- Node.js 24 and [Bun](https://bun.sh) 1.3.9 ([toolchain notes](docs/TOOLCHAIN.md))
- [Doppler CLI](https://docs.doppler.com/docs/install-cli)
- A Neon PostgreSQL database
- An optional Resend account for email

### Clone path (new product)

Use **Use this template** on GitHub or export a clean snapshot. Follow the [one-time onboarding guide](docs/ONBOARDING.md) before connecting providers. Use a **new** Doppler project named after the product slug. Do not reuse `next-starter-template` or another product’s Doppler/`DATABASE_URL`. Copy names from `.env.example`. See [docs/DOPPLER_ENV_SETUP.md](docs/DOPPLER_ENV_SETUP.md).

```bash
git clone <product-repository-url> <slug>
cd <slug>
bun install --frozen-lockfile
doppler setup --project <slug> --config development
bun run env:verify:doppler
bun run db:migrate
bun run db:seed
```

1. `bun run db:migrate` on an empty Neon database. Never `db:push` / `db:push:force` ([docs/DATABASE_MIGRATIONS.md](docs/DATABASE_MIGRATIONS.md)).
2. `bun run db:seed` with an explicit `SEED_ADMIN_EMAIL` and unique `SEED_ADMIN_PASSWORD`. A second run leaves existing accounts unchanged. See [bootstrap and migration policy](docs/DATABASE_MIGRATIONS.md).
3. Sign in at `/login` and **change the seed password** (seed users start with `mustChangePassword`).
4. Import the repo in Vercel. Sync Doppler configs to Preview/Production, then have the migration operator apply `db:migrate` to each target before deploying dependent code.
5. At `/admin/features`, enable **only** the optional flags this site needs. Platform modules stay on; optional flags default off.

### This template (maintainers)

Work on **this** public template (package name `next-starter-template`) uses the starter Doppler project:

```bash
git clone https://github.com/teton-web/next-starter-template.git
cd next-starter-template
bun install --frozen-lockfile
doppler setup --project next-starter-template --config development
bun run env:verify:doppler
bun run db:migrate
bun run db:seed
bun run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in at `/login`.

## Authentication

- Credentials (email + password) via Better Auth with database sessions
- Public registration is disabled; admins are created by `bun run db:seed`
- Optional Resend magic-link when `RESEND_API_KEY` and `EMAIL_FROM` are set
- Optional Google OAuth when flag `oauth` is on and `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are set (invite/seed emails only; does not create users)
- Soft-deleted users (`users.deleted_at`) cannot authenticate
- Admin UI is at `/admin`; unauthenticated users are sent to `/login?callbackUrl=...`

## Project structure

```
├── app/                    # App Router
│   ├── (auth)/             # login, forgot, reset
│   ├── admin/              # protected admin
│   ├── api/                # Route Handlers
│   ├── error.tsx
│   ├── global-error.tsx
│   └── not-found.tsx
├── components/ui/          # shadcn/ui
├── emails/                 # React Email templates
├── lib/
│   ├── auth.ts
│   ├── api/                # json helpers, pagination, rate limit
│   └── db/schema/          # Better Auth identity, CMS, media
├── drizzle/                # versioned SQL migrations
└── scripts/                # env verify, seed admin
```

## Environment variables

See `.env.example`. Required: `DATABASE_URL`, `AUTH_SECRET`.

## Scripts

Use `bun run verify` from a fresh Git checkout for local release checks with synthetic settings. Run `bun run e2e` separately with [disposable PostgreSQL and Chromium](docs/DATABASE_MIGRATIONS.md). See [performance budgets](docs/PERFORMANCE.md) and [updating a product](docs/MAINTENANCE.md).

```bash
bun run lint
bun run test
bun run audit
bun run env:verify
bun run db:generate
bun run db:migrate
bun run db:seed
```

`bun run audit` is `bun audit --audit-level=high` (Bun 1.3: high and critical only). See [SECURITY.md](SECURITY.md).

## Feature flags

Node `isEnabled(key)` (Route Handlers / server): Doppler kill switch `FEATURE_<KEY>=0` (exact `"0"` only) → optional DB row → catalog default → required-env checks. Platform keys (`auth`, `admin`, `cms`, `media`, `contact`, `seo`, `analytics`, `theme`) stay on and are not UI-off. Optional keys default **off** (`site_gate`, `waitlist`, `stripe`, `galleries`, `scheduled_publish`, `oauth`, `cron`). `proxy.ts` must not open Neon per request.

Enable only what the clone needs on `/admin/features`. Full rules: [docs/FEATURE_FLAGS.md](docs/FEATURE_FLAGS.md). Boundaries: [ADR 0001](docs/adr/0001-starter-boundaries.md).

## Deployment

Follow the [launch checklist](docs/LAUNCH.md). Link Vercel, sync separate Doppler configs to Preview and Production and run `db:migrate` against their respective databases before deployment. Leave `RESEND_API_KEY` unset unless the app sends mail. Preview uses separate sandbox settings. Run `bun run preflight` with the intended configuration before launch and `bun run smoke --help` for read-only checks against the deployed alias.

## Site gate (clones)

The gate is **off** by default. Preview/production turn it on only when the `site_gate` flag is on **and** a password is stored (scrypt `passwordHash` on `/admin/features`). HMAC cookies use `AUTH_SECRET` or `SITE_GATE_SIGNING_SECRET`, not the typed password. `/api/health` stays public. Local `dev` stays ungated.

For existing clones that still have Doppler `SITE_GATE_PASSWORD`, the site stays gated on pull: leftover env is used **only** while the flag row has no hash. Before or with the pull: enable `site_gate` and set a password in `/admin/features`, then remove `SITE_GATE_PASSWORD` from Doppler. After that, preview/prod gating for anonymous visitors comes from `GET /api/site-gate/public-state`, not leftover env and not an admin cookie.

## Work tracking

Choose a tracker only if useful. Keep internal work logs and client material out of the repository. Follow the [public release checklist](docs/PUBLIC_RELEASE.md) before publishing.

## Contributing

PRs target **`origin/dev`**. GitHub **About** and topics stay Better Auth (`better-auth`).

## License

[MIT](LICENSE) © Teton Web Ventures LLC

## Security

See [SECURITY.md](SECURITY.md). Report vulnerabilities privately; do not file public issues for credential or auth bypasses.
