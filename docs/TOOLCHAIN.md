# Toolchain

Use Node.js 24 (see `.node-version`) and Bun 1.3.9. Install with `bun install --frozen-lockfile` and keep the same runtime major on Vercel. The Node declarations follow the runtime major. Use the lockfile when comparing changes.

## Dependency decisions

- Keep Drizzle on the stable 0.45 line with the matching 0.31 migration tool. Review generated SQL before use.
- Keep Lucide 1, React Day Picker 10 and PostCSS 8 on compatible releases. Check the icon imports, date controls and production CSS after each upgrade.
- Keep the Next.js and Next ESLint config versions paired. Update React and React DOM together.
- The PostCSS and Zod overrides align transitive consumers with the app. Review overrides on updates, including the lint plugins and provider tooling. Remove a pin once the upstream ranges and a fresh frozen install pass `bun run audit`, lint, tests and the production build.
- Weekly dependency updates target `dev`. Recreate an update on the current base if its branch predates the current history. Review the resulting diff rather than merging an unrelated history.

## Typography

The `geist` package supplies variable Geist Sans and Geist Mono through `next/font/local`. Bundling uses local WOFF2 files. The browser receives same-origin, versioned assets, with system fallbacks for missing glyphs. The font license and attribution ship in [public/fonts-license.txt](../public/fonts-license.txt). Update that copy with the upstream license when changing fonts.
