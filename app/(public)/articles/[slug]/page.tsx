import { cache } from "react"
import type { Metadata } from "next"
import { notFound, permanentRedirect } from "next/navigation"
import { discoveryAllowed } from "@/lib/discovery"
import { articleJsonLd, pageMetadata } from "@/lib/seo"
import { stringifyForInlineScriptJson } from "@/lib/script-json"
import { readForPage } from "@/lib/db/read"
import { CmsDocument } from "@/components/cms-document"
import { getPublishedEntryByPath, publishedRedirect } from "@/lib/cms/queries"
import { isValidSlug, isReservedSlug, routeForEntry } from "@/lib/cms/slugs"

type Props = { params: Promise<{ slug: string }> }

const load = cache(async (slug: string) => {
  if (!isValidSlug(slug) || isReservedSlug(slug)) notFound()
  const path = routeForEntry("article", slug)
  const row = await readForPage(getPublishedEntryByPath(path))
  if (row) return row
  const target = await readForPage(publishedRedirect(path))
  if (target) permanentRedirect(target)
  notFound()
})

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const row = await load((await params).slug)
  return pageMetadata(row.entry.routePath, { title: row.entry.title, description: row.entry.excerpt,
    image: row.heroUrl, imageAlt: row.heroAlt, article: row.entry, feed: await discoveryAllowed() })
}

export default async function ArticlePage({ params }: Props) {
  const row = await load((await params).slug)
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: stringifyForInlineScriptJson(articleJsonLd(row.entry, row.heroUrl)) }} />
    <CmsDocument title={row.entry.title} body={row.entry.body} heroUrl={row.heroUrl} heroAlt={row.heroAlt}
      heroWidth={row.heroWidth} heroHeight={row.heroHeight} />
  </>
}
