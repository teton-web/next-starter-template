import { listPublishedEntries } from "@/lib/cms/queries"
import { listPublishedGallerySitemapEntries } from "@/lib/gallery/queries"
import { isEnabled } from "@/lib/flags/resolve"
import { staticPublicSitemapPaths } from "./static-paths"
import { stripePayConfig, stripePayPageVisible } from "@/lib/stripe/config"
import { absoluteUrl } from "@/lib/seo"
import { discoveryAllowed } from "@/lib/discovery"

const labels: Record<string, string> = {
  "/": "Home", "/contact": "Contact", "/privacy": "Privacy", "/terms": "Terms",
  "/articles": "Articles", "/waitlist": "Waitlist", "/gallery": "Gallery", "/pay": "Pay",
}

async function collectEntries(type: "page" | "article") {
  const entries = []
  for (let offset = 0; offset < 24000; offset += 500) {
    const batch = await listPublishedEntries(type, 500, offset)
    for (const item of batch) entries.push({ url: absoluteUrl(item.routePath), label: item.title, lastModified: item.updatedAt })
    if (batch.length < 500) break
  }
  return entries
}

export type DiscoveryEntry = { url: string; label: string; lastModified?: Date }

export async function discoveryEntries(): Promise<DiscoveryEntry[]> {
  if (!(await discoveryAllowed())) return []
  const [waitlistEnabled, galleriesEnabled, stripe, pages, articles] = await Promise.all([
    isEnabled("waitlist"), isEnabled("galleries"), isEnabled("stripe"), collectEntries("page"), collectEntries("article"),
  ])
  const paths = staticPublicSitemapPaths({
    waitlistEnabled, galleriesEnabled, stripeEnabled: stripePayPageVisible(stripe, stripePayConfig()),
  })
  const albums = galleriesEnabled ? await listPublishedGallerySitemapEntries() : []
  return [
    ...paths.map(path => ({ url: absoluteUrl(path), label: labels[path] })),
    ...pages, ...articles,
    ...albums.map(album => ({ url: absoluteUrl(`/gallery/${album.slug}`), label: album.title, lastModified: album.updatedAt })),
  ]
}
