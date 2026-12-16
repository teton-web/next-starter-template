import { and, desc, eq, isNull, lte, or } from "drizzle-orm"
import { db } from "@/lib/db"
import { cmsEntries, cmsPublications, cmsRedirects, locales, mediaAssets } from "@/lib/db/schema"
import { isReservedSlug, isValidSlug, routeForEntry } from "./slugs"
import { cmsPreviewKeyCandidates, pickCmsPreviewEntry } from "@/lib/cms/preview-pure"
function defaultLocale() {
  return db.select({ id: locales.id }).from(locales).orderBy(desc(locales.isDefault), locales.id).limit(1)
}

function publiclyListedWhere() {
  return and(eq(cmsPublications.localeId, defaultLocale()), isNull(cmsPublications.withdrawnAt),
    lte(cmsPublications.publishedAt, new Date()))
}

export async function getDefaultLocaleId() {
  return (await defaultLocale())[0]?.id ?? null
}

export async function getPublishedEntryByPath(routePath: string) {
  const [result] = await db.select({
    entry: cmsPublications, heroUrl: mediaAssets.storageUrl, heroAlt: mediaAssets.altText,
    heroWidth: mediaAssets.width, heroHeight: mediaAssets.height,
  }).from(cmsPublications)
    .leftJoin(mediaAssets, and(eq(cmsPublications.heroMediaId, mediaAssets.id), isNull(mediaAssets.archivedAt)))
    .where(and(eq(cmsPublications.routePath, routePath), publiclyListedWhere())).limit(1)
  return result ?? null
}

export async function publishedRedirect(path: string) {
  const [target] = await db.select({
    routePath: cmsPublications.routePath, entryType: cmsPublications.entryType, slug: cmsPublications.slug,
  }).from(cmsRedirects).innerJoin(cmsPublications, and(eq(cmsRedirects.entryId, cmsPublications.id),
    eq(cmsRedirects.localeId, cmsPublications.localeId)))
    .where(and(eq(cmsRedirects.routePath, path), publiclyListedWhere())).limit(1)
  if (!target || target.routePath === path || !isValidSlug(target.slug) || isReservedSlug(target.slug)) return null
  return target.routePath === routeForEntry(target.entryType, target.slug) ? target.routePath : null
}

export type PublishedCmsRow = NonNullable<Awaited<ReturnType<typeof getPublishedEntryByPath>>>

export async function listPublishedEntries(entryType: "page" | "article", limit = 1000, offset = 0) {
  return db.select({
    id: cmsPublications.id, title: cmsPublications.title, excerpt: cmsPublications.excerpt,
    routePath: cmsPublications.routePath, publishedAt: cmsPublications.publishedAt, updatedAt: cmsPublications.updatedAt,
  }).from(cmsPublications)
    .where(and(eq(cmsPublications.entryType, entryType), publiclyListedWhere()))
    .orderBy(desc(cmsPublications.publishedAt), cmsPublications.id)
    .limit(Math.max(1, Math.min(1000, limit))).offset(Math.max(0, offset))
}

export async function getCmsEntryForPreview(idOrSlug: string) {
  const { id, slug, routePaths } = cmsPreviewKeyCandidates(idOrSlug)
  if (!id) return null

  const rows = await db
    .select({
      entry: cmsEntries,
      heroUrl: mediaAssets.storageUrl,
      heroAlt: mediaAssets.altText,
      heroWidth: mediaAssets.width,
      heroHeight: mediaAssets.height,
    })
    .from(cmsEntries)
    .leftJoin(mediaAssets, eq(cmsEntries.heroMediaId, mediaAssets.id))
    .where(
      or(
        eq(cmsEntries.id, id),
        eq(cmsEntries.slug, slug),
        ...routePaths.map((path) => eq(cmsEntries.routePath, path)),
      ),
    )

  const picked = pickCmsPreviewEntry(
    rows.map((row) => row.entry),
    id,
  )
  if (!picked) return null
  return rows.find((row) => row.entry.id === picked.id) ?? null
}
