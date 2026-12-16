# Transactional email

## Preview before sending

`bun run email:preview` creates a local HTML file under the OS temporary directory. Open the printed file URL to inspect the sign-in, password recovery, verification, invitation, waitlist and contact samples on light and dark backgrounds and in plain text. They use synthetic names and inert sample links. Preview does not query accounts, create links or call Resend. Remove the temporary directory after review.

For one intentional test, use a **development** sender and set `EMAIL_TEST_RECIPIENT` to an approved test inbox. Run `doppler run --config development -- bun run email:preview --send-test welcome`. Substitute `sign-in`, `recovery`, `verify`, `contact` or `waitlist` to select a different proof. The test is labeled and never addresses an application user. Test mode rejects preview deployments. The [provider test sink](https://resend.com/docs/dashboard/emails/send-test-emails) is useful when an actual inbox is unnecessary.

## Setup

1. Apply migration 0012 for delivery state, unique events and recipient suppressions. No backfill sends historical notifications.
2. [Verify the sender domain](https://resend.com/docs/dashboard/domains/introduction) including the required DNS records. Configure a scoped `RESEND_API_KEY`, `EMAIL_FROM` and a monitored `CONTACT_TO_EMAIL` per environment. Optional `EMAIL_REPLY_TO` is the default reply address. Contact notifications use the validated visitor email for replies. Preview redirects only to the test sink and omits reply-to. See [preview policy](LAUNCH.md).
3. For mail-off installations omit the sender and key. Contact submissions remain available, waitlist signups still persist when enabled, and administrators can privately share single-use setup links. Credential login works without email.
4. Set a stable random `MAIL_RECIPIENT_SECRET` before enabling delivery events. It keys recipient fingerprints. The fallback uses `AUTH_SECRET`. A key rotation changes comparisons, so plan suppression continuity before rotating it.

## Delivery policy

The form saves a notification record with the submission. Delivery runs after the response. A submission ID prevents a repeated request after a network interruption from creating another inquiry. The waitlist remains unique by normalized email. Read full messages and notification status in the admin contact and waitlist lists.

Each operation gets a stable [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys). There are at most two transport calls per round and three rounds, with a 23-hour window from the first provider attempt. Timeouts, throttling and service errors allow one automatic retry. An administrator can retry an existing pending, disabled or rejected submission after resolving the cause. A send already in progress has one minute to finish before recovery. Accepted operations never resend. A changed recipient, an expired action or an exhausted budget requires review. Request a fresh account action instead of replaying an old link.

**Accepted** means the provider accepted a request. **Delivered** requires a verified event. To opt in, register `POST /api/email/events` with Resend for delivered, bounced and complained events. Set `RESEND_WEBHOOK_SECRET`, redeploy, and follow the [signature verification guide](https://resend.com/docs/webhooks/verify-webhooks-requests). Remove the subscription and key or set `FEATURE_EMAIL_EVENTS=0` to stop processing. Preview never processes events. A rejected signature returns 400. A transient storage error returns 503 so the provider can retry.

The event ledger stores IDs, category and receipt time. It never stores raw event bodies, message text or account links. Complaints outrank bounces, which outrank delivery confirmations. Bounces and complaints suppress future optional waitlist mail using a keyed fingerprint. Keep suppressions until a reviewed consent or correction request permits removal. Review closed deliveries and matched events after 30 days using the [retention report](OPERATIONS.md). Leave pending, accepted, retryable and unmatched records available for reconciliation. The contact and waitlist records themselves have a separate business retention period.
