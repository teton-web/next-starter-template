# Toolchain

Use Node.js 24 (see `.node-version`) and Bun 1.3.9. Install with `bun install --frozen-lockfile` and keep the same runtime major on Vercel. The Node declarations follow the runtime major. Use the lockfile when comparing changes.

## Dependency decisions

- Keep Drizzle on the stable 0.45 line with the matching 0.31 migration tool. Review generated SQL before use.
- Keep Lucide 1, React Day Picker 10 and PostCSS 8 on compatible releases. Check the icon imports, date controls and production CSS after each upgrade.
- Keep the Next.js and Next ESLint config versions paired. Update React and React DOM together.
- The PostCSS and Zod overrides align transitive consumers with the app. Review overrides on updates, including the lint plugins and provider tooling. Remove a pin once the upstream ranges and a fresh frozen install pass `bun run audit`, lint, tests and the production build.
- Weekly dependency updates target `dev`. Recreate an update on the current base if its branch predates the current history. Review the resulting diff rather than merging an unrelated history.

## Typography

The `geist` package supplies variable Geist Sans and Geist Mono through `next/font/local`. Bundling uses local WOFF2 files. The pinned package supplies the file path in `app/layout.tsx` for Geist Mono with [preloading disabled](https://nextjs.org/docs/app/api-reference/components/font#preload). Check the path and bundled license on upgrades. The browser receives same-origin, versioned assets, with system fallbacks for missing glyphs. The font license and attribution ship in [public/fonts-license.txt](../public/fonts-license.txt). Update that copy with the upstream license when changing fonts.

## Local checks

Run `bun run verify` at the Git root. This checks the staged and working files, creates a temporary source copy, performs a frozen install and runs the environment contract, lint, types, unit tests and production build with synthetic settings. The copy excludes local environment files and deployment links. Dependency installation needs a warm cache or registry access. After installation, the build runs with an unavailable loopback HTTP and HTTPS proxy for external hosts. `bun run perf` checks same-origin fonts and the [delivery budgets](PERFORMANCE.md). Failures identify the stage and return nonzero.

- Run a focused suite with `bun test tests/health.test.ts`.
- Run `bun run test:order` to test files in separate processes in reverse order, followed by two reproducible shuffled runs. Pass file name fragments to focus the individual phase, for example `bun run test:order health analytics`.
- Run `bun run audit` separately with registry access.
- Run `bun run e2e` separately with PostgreSQL tools and Playwright Chromium installed. See [database checks](DATABASE_MIGRATIONS.md).
- Before pushing, run `bun run check:public --template --ref HEAD` and review [publication guidance](PUBLIC_RELEASE.md).

## Browser and accessibility checks

Run `E2E_SUITE=core E2E_SPEC=accessibility bun run e2e` for Chromium with synthetic accounts and content. The browser checks widths of 320, 390, 768 and 1440 CSS pixels in both system themes. The narrow phone and tablet use 125% root text. Checks include visible keyboard focus, skip targets, accessible names, error announcements, dialogs, reduced motion, no horizontal page scrolling, control overlap and automated axe rules. Include `E2E_CAPTURE=1` to keep local screenshots in the printed temporary directory. Remove that directory after inspection. Keep screenshots, traces, reports and private data out of Git.

Use `E2E_SPEC=forms` for error and recovery scenarios, `E2E_SPEC=library` for search races and keyboard selection and `E2E_SPEC=pages` for the paginated article and inbox views. The article error boundary uses the Next.js [retry callback](https://nextjs.org/docs/app/api-reference/file-conventions/error) to request fresh server data. Exercise these paths again after upgrading the framework.

Check product content manually on a phone and with desktop zoom, a screen reader and keyboard alone before launch. Review reading order, labels, focus return, long words, custom media alternatives and contrast after replacing colors. Automation covers the starter fixtures and cannot certify the accessibility of a downstream site.
