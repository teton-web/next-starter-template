# ADR 0001. Starter platform boundaries

## Status

Accepted

## Decision

The shared platform includes Next.js App Router, Tailwind, Better Auth credentials with invited accounts, roles, locales, Neon PostgreSQL, versioned Drizzle migrations, Doppler configuration, Vercel deployment guidance and local verification. Public pages include articles, contact, privacy and terms. The administrator area provides content editing, revisions, publication snapshots, redirects, media usage, inquiries and an activity log.

Use Vercel Blob for deployed uploads and local disk in development. Configure separate preview bindings. Keep search indexing off until a public host is approved. Resend powers optional account and notification email. A credentials-only installation can operate without mail.

The [flag catalog](../FEATURE_FLAGS.md) makes review access, waitlist, galleries, Google sign-in, scheduled publication, cron and a single Stripe Checkout payment opt-in. Respect deployment restrictions and provider requirements. The signed, idempotent payment webhook belongs with checkout.

Product teams own the visual identity, specific content types, catalogs, subscriptions, commerce platforms, customer portals, language-prefixed routing, other editing systems and bot management. A product can add these as its own requirements evolve.

## Consequences

Retain the default locale and entry locale keys for products adding language routes. Preserve product choices when adopting [platform updates](../MAINTENANCE.md). Every shared change should work with synthetic data, no external tracker and optional services disabled.
