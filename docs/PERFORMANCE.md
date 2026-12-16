# Public page delivery

Run `bun run perf` from a clean shell after the [PostgreSQL and Chromium prerequisites](DATABASE_MIGRATIONS.md#disposable-rehearsal). It builds once in a temporary copy with external HTTP and HTTPS proxies unavailable after installation. It creates synthetic photos, an article and an album in the disposable environment. A local administrator toggles the gallery and waitlist. Every measured page uses a fresh anonymous browser context. Provider script requests receive empty local responses. External requests fail the check. Use `E2E_CAPTURE=1 bun run perf` for temporary screenshots.

## Local baseline

Bun 1.3.9, Node 24, Next.js 16.5.2 and Playwright Chromium. Numbers below are initial encoded response body sizes in KiB rounded up per category. Columns with two numbers give phone (390 × 844) and desktop (1440 × 900) at device pixel ratio 1.

| Page | Optional modules | JS | CSS | Fonts | Images | Initial layout shift |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Home | Off and on | 165 | 11 | 69 | 0 | 0 |
| Articles | Off and on | 168 | 11 | 69 | 0 | 0 |
| Article with hero | Off and on | 168 | 11 | 69 | 3 / 5 | 0 |
| Album with 12 images | On | 168 | 11 | 69 | 49 / 22 | 0 |

Disabled galleries must return 404. The browser checks the first image, then scrolls to the last tile and decodes it separately. The phone may download larger tiles because it has one column. Image transfers vary with the browser's lazy-loading distance. The test counts JavaScript, CSS, WOFF2 and optimized image bodies through the first idle period. Document HTML, service payloads and subsequent navigation are outside these numbers.

## Regression rules

- Fail above 200 KiB JavaScript, 22 KiB CSS, 96 KiB fonts, 180 KiB optimized fixture images or 0.10 accumulated unexpected layout shift. This synthetic initial-load sum is intentionally simple. Use real visitor measurements for field performance.
- Inspect new client imports first. Keep authentication clients, editors and crop tools on their own routes. The browser checks downloaded public JavaScript for representative admin strings. Review a production bundle when adding a library.
- Use [Next Image](https://nextjs.org/docs/app/api-reference/components/image) with a responsive `sizes` value. Set intrinsic dimensions or allocate a fixed aspect ratio. Use eager loading for the lead image and lazy loading for subsequent gallery photos. Supply accurate dimensions, descriptive alternatives and captions for authored content. Check portrait uploads, light and dark themes, and real images at higher pixel densities.
- Repeat after changes to fonts, the hosting configuration, navigation or optional providers. If results vary, inspect several cold runs and compare the same viewport, browser and build. Record the reason and measurements with any deliberate budget adjustment.
- Review Vercel Speed Insights for public routes only when instrumentation is enabled. A local test cannot predict field latency, image content or visitor devices.
