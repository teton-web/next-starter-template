# Activity and retention

Administrators can filter `/admin/audit` by actor ID, resource type, resource ID, action, outcome and inclusive UTC dates. Select an actor or record ID to narrow the current search. Each page uses the event time and ID to break ties. A link opens the CMS editor only while that record exists. Historical entries may have an unknown actor or outcome. Deleting a member leaves a deleted-account label on new events. An administrator can inspect the linked account's current email, which can differ from its email at the time.

Use opaque IDs in filters. Keep addresses, search terms from inquiries and personal details out of URLs. Access to this page and `GET /api/admin/audit` requires the admin capability. The API omits raw metadata, IP and user agent even on older rows. The history records committed actions and explicit results such as a partially applied batch. It cannot prove that a particular request never occurred. Failed transactions roll back their own events.

## What to record

- Persist an event ID, actor reference and kind, action, resource type and opaque ID, time and outcome. The allowlist in `lib/admin/audit.ts` covers typed state changes, known operations, roles, counters and flags such as whether a password is present.
- Omit message bodies, inquiry text, destinations, subject lines, passwords, tokens, hash values, request headers, network identifiers, arbitrary configuration and URLs. Check both the database row and its API representation when adding an event. Previous versions may have stored more detail. Review old rows privately under the applicable retention policy.
- Session and inquiry tables have their own data fields and access controls. Avoid copying their contents into support tickets or telemetry. Limit database, dashboard and log access to the people who need it.

## Review windows

Run `bun run retention:report` under the intended Doppler configuration with a read-only database role. It runs one read-only transaction and prints counts. It accepts no arguments. A failure to read a table stops the report. The following are starter review thresholds, adjustable in `lib/admin/retention.ts`.

| Records | Review after |
| --- | --- |
| Audit history | 90 days from creation |
| Sessions and verification records | 7 days after expiry |
| Rate limit buckets | 1 day after reset |
| Closed mail deliveries | 30 days since the last change |
| Matched mail receipts | 30 days after both receipt and the last change of the closed delivery |

Review these counts monthly. The template never runs an automatic purge. Rows remain until an operator approves and performs cleanup. Keep queued, accepted, retryable and unmatched mail for reconciliation. Never discard suppression records as routine cleanup. Preserve idempotency keys through the retry and replay window. Accounts, inquiries, subscriptions, media, CMS content, backups, provider logs and payment records need separate owner-defined policies before launch.

For an approved cleanup, check retention requirements and holds, confirm the exact branch, verify a recoverable snapshot and rehearse on an isolated copy. Recompute the cutoffs at execution time, process small batches in a transaction and compare affected counts to the report. Roll back unexpected counts. Re-run the report and check a sample active session and the delivery dashboard. There is no delete flag on the report.

Migration 0014 adds nullable audit fields and indexes. Schedule it during low write traffic on established installations because index creation takes locks. The preceding build remains compatible with the additive schema. Run `bun run e2e` for read-only report, pagination, role and deleted-record checks.
