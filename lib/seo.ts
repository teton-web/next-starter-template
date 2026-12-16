import type { Metadata } from "next"
import { siteIdentity, type SiteIdentity } from "@/lib/site-identity"

export function absoluteUrl(path = "/", site = siteIdentity()) {
  return new URL(path, site.origin + "/").href
}

export function publicImage(path?: string | null, site = siteIdentity()) {
  const fallback = absoluteUrl(site.socialImage, site)
  if (!path?.trim()) return fallback
  try {
    const url = new URL(path, site.origin + "/")
    if (url.search || url.hash || url.username || url.password || !/\.(png|webp|jpe?g|avif)$/i.test(url.pathname)) return fallback
    if (url.origin === site.origin || (url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com"))) return url.href
  } catch {
    return fallback
  }
  return fallback
}

type PageOptions = {
  title?: string
  description?: string | null
  image?: string | null
  imageAlt?: string | null
  article?: { publishedAt: Date; updatedAt: Date }
  feed?: boolean
}

export function pageMetadata(path: string, options: PageOptions = {}, site = siteIdentity()): Metadata {
  const title = options.title || site.name
  const description = options.description?.trim() || site.description
  const canonical = absoluteUrl(path, site)
  const image = publicImage(options.image, site)
  const article = options.article
  return {
    title: options.title || { absolute: site.name },
    description,
    alternates: {
      canonical,
      ...(options.feed ? { types: { "application/rss+xml": absoluteUrl("/articles/rss.xml", site) } } : {}),
    },
    openGraph: {
      ...(article ? { type: "article" as const, publishedTime: article.publishedAt.toISOString(),
        modifiedTime: article.updatedAt.toISOString() } : { type: "website" as const }),
      locale: site.locale.replaceAll("-", "_"), siteName: site.name,
      title, description, url: canonical, images: [{ url: image, alt: options.imageAlt || title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  }
}

export function noindexMetadata() {
  return {
    robots: {
      index: false, follow: false, nocache: true,
      googleBot: { index: false, follow: false, noimageindex: true },
    },
  }
}

export function organizationJsonLd(site: SiteIdentity = siteIdentity()) {
  return {
    "@context": "https://schema.org", "@type": "Organization", "@id": site.origin + "/#organization",
    name: site.name, url: site.origin + "/", logo: absoluteUrl(site.logo || site.icon, site),
    ...(site.supportEmail ? { email: site.supportEmail } : {}),
  }
}

export function websiteJsonLd(site = siteIdentity()) {
  return {
    "@context": "https://schema.org", "@type": "WebSite", "@id": site.origin + "/#website",
    name: site.name, url: site.origin + "/", inLanguage: site.locale, description: site.description,
    publisher: { "@id": site.origin + "/#organization" },
  }
}

export function articleJsonLd(entry: {
  routePath: string; title: string; excerpt: string | null; publishedAt: Date; updatedAt: Date
}, image: string | null, site = siteIdentity()) {
  const url = absoluteUrl(entry.routePath, site)
  return {
    "@context": "https://schema.org", "@type": "Article", "@id": url + "#article",
    url, mainEntityOfPage: url, headline: entry.title, description: entry.excerpt || site.description,
    image: [publicImage(image, site)], inLanguage: site.locale,
    datePublished: entry.publishedAt.toISOString(), dateModified: entry.updatedAt.toISOString(),
    publisher: { "@id": site.origin + "/#organization" }, isPartOf: { "@id": site.origin + "/#website" },
  }
}
