import { siteIdentity, type SiteIdentity } from "@/lib/site-identity"
import { absoluteUrl } from "@/lib/seo"

type FeedItem = {
  id: string
  routePath: string
  title: string
  excerpt: string | null
  publishedAt: Date
}

function xml(input: string) {
  const escapes: Record<string, string> = { "&": "&amp;", "'": "&apos;", '"': "&quot;", "<": "&lt;", ">": "&gt;" }
  return input.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/[&'"<>]/g, character => escapes[character])
}

export function articleFeed(rows: FeedItem[], site: SiteIdentity = siteIdentity()) {
  const items = rows.map(row => [
    "<item>",
    `<title>${xml(row.title)}</title>`,
    `<link>${xml(absoluteUrl(row.routePath, site))}</link>`,
    `<guid isPermaLink="false">${xml("article:" + row.id)}</guid>`,
    `<pubDate>${row.publishedAt.toUTCString()}</pubDate>`,
    `<description>${xml(row.excerpt || row.title)}</description>`,
    "</item>",
  ].join("\n"))
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    `<title>${xml(site.name)} · Articles</title>`,
    `<link>${xml(absoluteUrl("/articles", site))}</link>`,
    `<description>${xml(site.description)}</description>`,
    `<language>${xml(site.locale)}</language>`,
    `<atom:link href="${xml(absoluteUrl("/articles/rss.xml", site))}" rel="self" type="application/rss+xml" />`,
    ...items,
    "</channel></rss>",
  ].join("\n")
}
