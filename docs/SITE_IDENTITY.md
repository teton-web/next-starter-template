# Identity and public discovery

Configure each environment before building. The server resolves the public presentation in `lib/site-identity.ts`. Use a canonical origin such as `https://example.com` without a path, query or credentials. Keep authentication callbacks on the active deployment.

| Setting | Public use |
| --- | --- |
| `NEXT_PUBLIC_SITE_NAME` | Header, title, footer, sign-in, email, app manifest and feed |
| `NEXT_PUBLIC_SITE_URL` | Public deployment origin and fallback for canonical links |
| `CANONICAL_SITE_URL` | Preferred URL for search, sharing, structured data, mail assets and feeds |
| `SITE_DESCRIPTION` | Home page, manifest, feed and default metadata |
| `SITE_LOCALE` | Language tag such as `en-GB`. This controls language metadata. Translate page copy separately. |
| `SITE_LOGO_PATH` | Optional local asset. The site name works without it. |
| `SITE_ICON_PATH` and `SITE_APPLE_ICON_PATH` | Square app icons at 192 and 180 pixels respectively. Replace the bundled 512-pixel icon too when using the default paths. |
| `SITE_SOCIAL_IMAGE_PATH` | Local sharing image. Otherwise the generated preview uses the name and host. A valid published hero or album cover takes precedence. |
| `SITE_SUPPORT_EMAIL` | Public support link and fallback reply address. Keep the private form recipient in `CONTACT_TO_EMAIL`. |

Use root-relative paths into `public/`, for example `/brand/logo.png`. Check that each file exists and has the expected dimensions before deployment. Omit unused overrides. The resolver falls back for empty or malformed settings. Rebuild after changing assets or identity so generated files and client settings agree. Keep keys, addresses intended for internal use and provider values out of public copy.

## Before opening a clone

- Replace the default home text and artwork. Review sign-in, a rendered email and the installed app manifest.
- Have the operator review the privacy and terms pages, legal identity, support contact, applicable retention periods, consent, third-party processors and accessibility claims for the actual product. Remove any claim that does not apply.
- Check the production domain and set `INDEXABLE_HOSTS` to a comma-separated list including the canonical host. Avoid preview hosts. Leave `SEARCH_INDEXING_ENABLED` off until publishing is intentional, then set it to `true` and rebuild.
- Check page source on the intended alias. Confirm canonical, Open Graph and Twitter images point to the right host. Parse the Article JSON on a published article and look for its current URL in both `/sitemap.xml` and `/llms.txt`. Verify the robots file references that sitemap.
- Look for RSS autodiscovery on article routes. `/articles/rss.xml` contains the newest 30 published articles and stable IDs across address changes. Drafts, queued changes, withdrawn entries and redirect sources are absent. The sitemap and text index use the same public rows and enabled modules. They omit synthetic modification times for static pages. Split the index before exceeding 24,000 articles, 24,000 pages or 1,900 albums.

On a gated, preview, unlisted or indexing-off host, the robots file disallows crawling, the sitemap is empty and the text index and RSS endpoint return 404. Admin, sign-in, recovery and checkout results keep private indexing directives. Indexing controls do not confer access permissions. See [publishing](PUBLISHING.md) and [launch checks](LAUNCH.md).
