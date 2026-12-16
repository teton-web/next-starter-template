# Launch checklist

## From a clean copy to a working site

1. Follow [onboarding](ONBOARDING.md), check the Git origin and product slug and run `bun install --frozen-lockfile`. Confirm the Vercel team, project ID, Git repository, root directory and production branch in the dashboard. Leave the build and start commands as `next build` and `next start`. Vercel needs no Doppler binary.
2. Create a separate Doppler project and [map environments](DOPPLER_ENV_SETUP.md). Run `bun run doppler:verify --config development` before imports. Use a separate integration or key selection per environment. Never sync operator credentials or the production config to a preview.
3. Configure the matrix below. Run `doppler run --config development -- bun run preflight` and repeat for `preview` and `production` with the matching operator config. The check reads names and validates configuration locally. It makes no network requests, writes nothing and prints no values. Required or incomplete groups fail. Disabled groups are optional. Run `bun run verify` and `bun run e2e` outside Doppler.
4. Assign one migration operator. Review migration order, verify the target, create a recoverable backup and rehearse the [database steps](DATABASE_MIGRATIONS.md). Apply migrations before dependent code. Supply one-time seed inputs privately and remove them after setup. Sign in and change the initial password.
5. Connect the appropriate Blob store for uploads. For email, [verify the sender domain](https://resend.com/docs/dashboard/domains/introduction) and set a sending key, `EMAIL_FROM` and a monitored `CONTACT_TO_EMAIL`. Leave all mail keys absent for credentials-only sites. Enable optional modules at `/admin/features` and check the **effective** state after each change.
6. Review the site name, logo, favicon, cover image, public URL and support address. Replace sample privacy and terms copy with reviewed, accurate descriptions of the site's operators, forms, retention periods, providers, cookies and rights contacts. Publish an article for release verification and check the preview with an anonymous browser.

## Configuration matrix

| Capability | Development | Preview | Production |
|---|---|---|---|
| Database | Local TCP or isolated Neon development branch | Dedicated preview branch and `PREVIEW_DATABASE_HOST` pinned independently to the exact runtime hostname | Dedicated Neon production endpoint |
| Runtime | `DATABASE_URL` and unique `AUTH_SECRET` of 32+ characters | Same names, separate values | Same names, separate values |
| Migration operator | Direct URL or `DATABASE_URL_UNPOOLED` | Direct connection for this branch only | Direct connection for production only |
| Identity | `NEXT_PUBLIC_SITE_NAME`, `NEXT_PUBLIC_SITE_URL` | Preview HTTPS origin for callbacks, `CANONICAL_SITE_URL` for the intended production URL | Verified public HTTPS origin and matching canonical |
| Auth | Credentials, optional magic link | Credentials only by default. A separate sandbox OAuth app needs `PREVIEW_ALLOW_OAUTH=true` | Set `AUTH_URL` to the public origin and configure only approved sign-in providers |
| Media | Disk for local development | Separate `PREVIEW_BLOB_READ_WRITE_TOKEN`, otherwise unavailable | Dedicated `BLOB_READ_WRITE_TOKEN` |
| Email | Local previews or test sender | Off. With `PREVIEW_RESEND_API_KEY` and `EMAIL_FROM`, form notifications go only to the [Resend test sink](https://resend.com/docs/dashboard/emails/send-test-emails). Account email stays disabled | Verified sender and sending key. Signed events are optional |
| Telemetry | `FEATURE_ANALYTICS=0` disables browser and server events | Always off | Public browser traffic only. Use the same switch to disable server events too |
| Scheduled jobs | Manual tests with synthetic fixtures | Off unless `PREVIEW_ALLOW_CRON=true` with a separate secret and enabled flags | Configure [Vercel Cron](https://vercel.com/docs/cron-jobs) and `CRON_SECRET`, enable Cron and any dependent jobs |
| Payments | Optional test keys | Off unless `PREVIEW_ALLOW_TEST_PAYMENTS=true`, test secret, matching test webhook secret, pricing and flag are set | Configure separately only if used |
| Search and review | Off by default | Never indexed. Set a review password and turn on the site gate for private review | Keep indexing off until the verified host and public content are ready |

Use `VERCEL_ENV` as provided by Vercel. The CLI also honors the matching Doppler config for preview policy. A matching hostname cannot prove who owns the target. Compare it with the intended Neon branch in the console before binding it. Use only synthetic or sanitized preview data. A gate protects navigation. Keep private documents out of public asset storage.

## Promotion and rollback

Record the last known good deployment and its compatible schema before promoting. Compare `git rev-parse HEAD` with the deployment's Git source commit, confirm the target environment and **Ready** state, then compare the deployment ID with the custom domain in the dashboard or [Vercel inspect](https://vercel.com/docs/cli/inspect). A ready preview or an older ready production build does not validate the served version.

Verify `/api/health`, the public home, a known article, sign-in, disabled features and the canonical origin on the actual alias. Confirm the preview gate in a new anonymous session. Check the robots header, HTML metadata, `/robots.txt` and `/sitemap.xml` together. Configure `INDEXABLE_HOSTS` with the canonical hostname and set `SEARCH_INDEXING_ENABLED=true` only when approved for launch. Rebuild after changing public variables.

If the alias points at a stale build, stop promotion and check the Git association, target environment and build logs. For a regression, [restore the previous compatible deployment](https://vercel.com/docs/deployments/rollback-production-deployment), verify the alias again and rerun the same checks. Reverting application code does not restore the database, Blob objects, queued messages or provider settings. Reconcile those separately before reopening writes.

### Read-only smoke checks

From a clean checkout of the approved commit, compare the deployment in the dashboard with the result of `git rev-parse HEAD`. Run these commands against the exact aliases you expect to serve requests. Replace the example hosts, published article path and list of **disabled** public routes. Set `--disabled none` when all three modules are public. The expected host includes a non-default port if present. When the production build and preview come from different source commits, use each deployment's expected SHA separately.

```bash
bun run smoke --origin https://preview.example.com --host preview.example.com \
  --environment preview --canonical https://example.com --indexing off --gate on \
  --article /articles/welcome --disabled /gallery,/waitlist,/pay --commit "$(git rev-parse HEAD)"

bun run smoke --origin https://example.com --host example.com \
  --environment production --indexing on --gate off \
  --article /articles/welcome --disabled /gallery,/waitlist,/pay --commit "$(git rev-parse HEAD)"
```

For production before launch use `--indexing off`. For local builds use `--environment development`, a loopback HTTP origin and an explicit host with port. The default canonical origin is the supplied origin. The script uses anonymous GETs, never follows redirects and never unlocks the gate. With the gate enabled it requires every protected URL to redirect to its own review form destination, checks the form itself and verifies that discovery is off. Rerun without the gate after opening the site to verify the actual article, sign-in and disabled routes. The anonymous check cannot validate an alias behind Vercel Deployment Protection. Verify that deployment through the authorized dashboard and browser and record the limitation.

The health response includes a build environment header and, for a Git build with a full SHA, the first 16 hex characters of its SHA-256 digest. Enable Vercel's [system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables) for `VERCEL_ENV` and `VERCEL_GIT_COMMIT_SHA`. The revision check fails if the fingerprint is missing or different. Omit `--commit` only for a local build without a Git source. A match cannot distinguish rebuilds of the same commit. Compare the exact deployment ID, target, configuration and alias as well. Any failed check exits nonzero. Keep the last good release available until these checks pass.

## Operations

- `GET /api/health` returns only `{"ok":true}` or a 503 with `{"ok":false}`. It checks the database independently of optional providers.
- An administrator can read `/api/admin/readiness` for configuration and stored feature dependencies. It reads the flag table and checks local settings without sending a message or writing an object. Use delivery status and scoped test actions for actual provider availability.
- Find a failure by UTC time, deployment, route and correlation ID in [Vercel logs](https://vercel.com/docs/cli/logs). Example redacted event follows.

```json
{"correlationId":"example","operation":"database","durationMs":82,"outcome":"failed","category":"unavailable"}
```

For database failures confirm branch, connection and applied journal. For storage confirm the environment-specific store and inspect pending cleanup. For mail check sender verification and delivery status before retrying. For scheduled jobs check the selected environment, enablement, schedule and last successful invocation. Never paste raw request bodies, provider responses, credentials, signed URLs or personal data into logs or issue reports.
