# Start a product

Use GitHub’s **Use this template** with the default branch only. Clone that new repository. Alternatively, export a reviewed snapshot with `git archive` into an empty directory, initialize Git with `git init -b main` and add the new GitHub repository as `origin`. Do not clone the starter's history or copy local uploads, tracker records, environment files or deployment links.

Use the first-run questions in `AGENTS.md` once. Prefill answers from the product brief. Only fill remaining gaps. Save the answers as JSON **outside the repository**. For example, to exercise the flow with synthetic data:

```json
{
  "name": "Example",
  "slug": "example",
  "job": "Help readers find community events.",
  "audience": "Local readers",
  "outcomes": ["Browse events", "Read an announcement", "Contact the organizers"],
  "later": ["Online reservations"],
  "access": "Public pages and a private administration area.",
  "auth": "Keep the starter defaults."
}
```

The slug must match the new repository. The audience, brand, tracking preference and domain are optional. Use `brand`, `tracking` and `domain` for those last three fields. Never include secret values. No tracker is required.

```bash
bun install --frozen-lockfile
bun run onboard --brief ../brief.json --dry-run
bun run onboard --brief ../brief.json
bun install --frozen-lockfile
bun run verify
```

Review the new instructions, vision, README, package metadata, license, lockfile, example configuration and Doppler setup before committing. A repeat run leaves existing product edits alone. The command expects a clean, newly generated product with zero or one commit and a matching GitHub origin. It refuses the public starter, inherited histories and linked deployments. It does not create infrastructure, change Git refs, send messages or run migrations.

Keep the MIT and font license notices. Review the public site name, description, icons, privacy and terms. Link new services using the product slug and the product's own credentials. Commit locally to `main` and create `dev` from that commit. Follow your release policy before publishing.
