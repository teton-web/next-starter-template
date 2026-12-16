import { and, eq, isNull, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { galleryAlbumItems, galleryAlbums, mediaAssets, mediaUsages } from "@/lib/db/schema"
import { newId, slugify } from "@/lib/api/helpers"
import { HttpError } from "@/lib/api/http-error"
import { revalidatePublic } from "@/lib/cache/public-cache"
import { getStorageDriver } from "@/lib/storage"
import { shouldPromoteGalleryAssetsOnPublish } from "@/lib/gallery/promote-pure"
import {
  DUPLICATE_ALBUM_ASSET_MESSAGE,
  DUPLICATE_ALBUM_SLUG_MESSAGE,
  isUniqueViolation,
} from "@/lib/gallery/unique-pure"
import type { GalleryAlbumStatus } from "@/lib/gallery/presenters"

export const GALLERY_USAGE_ENTITY = "gallery_album"
export const GALLERY_USAGE_ITEM_FIELD = "item"
export const GALLERY_USAGE_COVER_FIELD = "cover"

export type GalleryAlbumInput = {
  title: string
  slug?: string | null
  description?: string | null
  status?: GalleryAlbumStatus
  coverMediaAssetId?: string | null
  sortOrder?: number
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

// Hold the album lock across ordering, cover changes, media references and the audit write.
export async function galleryWrite<T>(write: (tx: Transaction) => Promise<T>) {
  const result = await db.transaction(write)
  revalidatePublic("gallery")
  return result
}

function gallerySlug(value: string) {
  const slug = slugify(value)
  if (!slug) throw new HttpError(400, "Use letters or numbers in the album address.")
  return slug
}

function checkPublication(status: GalleryAlbumStatus | undefined) {
  if (status === "published" && shouldPromoteGalleryAssetsOnPublish(getStorageDriver()?.name)) {
    throw new HttpError(409, "Make album assets public before publishing.")
  }
}

async function replaceAlbumUsage(
  tx: Transaction,
  input: {
    albumId: string
    assetId: string
    fieldKey: string
    sortOrder?: number
  },
) {
  await tx
    .delete(mediaUsages)
    .where(
      and(
        eq(mediaUsages.entityType, GALLERY_USAGE_ENTITY),
        eq(mediaUsages.entityId, input.albumId),
        eq(mediaUsages.fieldKey, input.fieldKey),
        eq(mediaUsages.assetId, input.assetId),
      ),
    )
  await tx.insert(mediaUsages).values({
    id: newId(),
    assetId: input.assetId,
    entityType: GALLERY_USAGE_ENTITY,
    entityId: input.albumId,
    fieldKey: input.fieldKey,
    sortOrder: input.sortOrder ?? 0,
  })
}

async function deleteAlbumUsages(tx: Transaction, albumId: string, fieldKey?: string, assetId?: string) {
  const conditions = [eq(mediaUsages.entityType, GALLERY_USAGE_ENTITY), eq(mediaUsages.entityId, albumId)]
  if (fieldKey) conditions.push(eq(mediaUsages.fieldKey, fieldKey))
  if (assetId) conditions.push(eq(mediaUsages.assetId, assetId))
  await tx.delete(mediaUsages).where(and(...conditions))
}

export async function createGalleryAlbum(tx: Transaction, input: GalleryAlbumInput) {
  const now = new Date()
  const id = newId()
  const slug = input.slug ? gallerySlug(input.slug) : (slugify(input.title) || "album") + "-" + id.slice(0, 8)
  checkPublication(input.status)

  try {
    const [album] = await tx
      .insert(galleryAlbums)
      .values({
        id,
        slug,
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? "draft",
        coverMediaAssetId: null,
        sortOrder: input.sortOrder ?? 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning()

    if (input.coverMediaAssetId) {
      await addGalleryAlbumItem(tx, id, input.coverMediaAssetId, 0)
      const result = await updateGalleryAlbum(tx, id, { coverMediaAssetId: input.coverMediaAssetId })
      if (!result) throw new HttpError(409, "Could not save the cover.")
      return result.album
    }
    return album
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_ALBUM_SLUG_MESSAGE)
    throw error
  }
}

export async function updateGalleryAlbum(tx: Transaction, id: string, input: Partial<GalleryAlbumInput>) {
  const existing = await requireGalleryAlbum(tx, id)
  checkPublication(input.status)
  if (input.coverMediaAssetId) {
    const [cover] = await tx
      .select({ id: mediaAssets.id })
      .from(galleryAlbumItems)
      .innerJoin(mediaAssets, eq(mediaAssets.id, galleryAlbumItems.mediaAssetId))
      .where(
        and(
          eq(galleryAlbumItems.albumId, id),
          eq(mediaAssets.id, input.coverMediaAssetId),
          eq(mediaAssets.kind, "image"),
          isNull(mediaAssets.archivedAt),
        ),
      )
      .limit(1)
      .for("update")
    if (!cover) throw new HttpError(409, "Choose an active image in this album.")
  }

  try {
    const [album] = await tx
      .update(galleryAlbums)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.slug !== undefined && input.slug ? { slug: gallerySlug(input.slug) } : {}),
        ...(input.description !== undefined ? { description: input.description ?? null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.coverMediaAssetId !== undefined
          ? { coverMediaAssetId: input.coverMediaAssetId ?? null }
          : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        updatedAt: new Date(),
      })
      .where(eq(galleryAlbums.id, id))
      .returning()

    if (album && input.coverMediaAssetId !== undefined) {
      await deleteAlbumUsages(tx, album.id, GALLERY_USAGE_COVER_FIELD)
      if (album.coverMediaAssetId) {
        await replaceAlbumUsage(tx, {
          albumId: album.id,
          assetId: album.coverMediaAssetId,
          fieldKey: GALLERY_USAGE_COVER_FIELD,
        })
      }
    }

    return album ? { album, previousStatus: existing.status } : null
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_ALBUM_SLUG_MESSAGE)
    throw error
  }
}

export async function deleteGalleryAlbum(tx: Transaction, id: string) {
  await requireGalleryAlbum(tx, id)
  await deleteAlbumUsages(tx, id)
  const [album] = await tx.delete(galleryAlbums).where(eq(galleryAlbums.id, id)).returning()
  return album ?? null
}

async function nextGalleryAlbumItemSortOrder(tx: Transaction, albumId: string): Promise<number> {
  const [row] = await tx
    .select({
      maxSort: sql<number>`coalesce(max(${galleryAlbumItems.sortOrder}), -1)`,
    })
    .from(galleryAlbumItems)
    .where(eq(galleryAlbumItems.albumId, albumId))

  return Number(row?.maxSort ?? -1) + 1
}

async function requireGalleryAlbum(tx: Transaction, albumId: string) {
  const [album] = await tx
    .select()
    .from(galleryAlbums)
    .where(eq(galleryAlbums.id, albumId))
    .limit(1)
    .for("update")
  if (!album) throw new HttpError(404, "Gallery album not found")
  return album
}

async function requireMediaAsset(tx: Transaction, mediaAssetId: string) {
  const [asset] = await tx
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaAssetId), isNull(mediaAssets.archivedAt)))
    .limit(1)
    .for("update")
  if (!asset) throw new HttpError(404, "Media asset not found")
  return asset
}

export async function addGalleryAlbumItem(
  tx: Transaction,
  albumId: string,
  mediaAssetId: string,
  sortOrder?: number,
) {
  await requireGalleryAlbum(tx, albumId)
  await requireMediaAsset(tx, mediaAssetId)
  const order = sortOrder ?? (await nextGalleryAlbumItemSortOrder(tx, albumId))
  const now = new Date()

  try {
    const [item] = await tx
      .insert(galleryAlbumItems)
      .values({ albumId, mediaAssetId, sortOrder: order, createdAt: now, updatedAt: now })
      .returning()

    await replaceAlbumUsage(tx, {
      albumId,
      assetId: mediaAssetId,
      fieldKey: GALLERY_USAGE_ITEM_FIELD,
      sortOrder: order,
    })

    await touchAlbum(tx, albumId)
    return item
  } catch (error) {
    if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_ALBUM_ASSET_MESSAGE)
    throw error
  }
}

async function touchAlbum(tx: Transaction, albumId: string) {
  await tx.update(galleryAlbums).set({ updatedAt: new Date() }).where(eq(galleryAlbums.id, albumId))
}

async function changeOrder(tx: Transaction, albumId: string, mediaAssetId: string, sortOrder: number) {
  const [item] = await tx
    .update(galleryAlbumItems)
    .set({ sortOrder, updatedAt: new Date() })
    .where(and(eq(galleryAlbumItems.albumId, albumId), eq(galleryAlbumItems.mediaAssetId, mediaAssetId)))
    .returning()
  if (!item) throw new HttpError(404, "Album item not found")
  await tx
    .update(mediaUsages)
    .set({ sortOrder })
    .where(
      and(
        eq(mediaUsages.entityType, GALLERY_USAGE_ENTITY),
        eq(mediaUsages.entityId, albumId),
        eq(mediaUsages.fieldKey, GALLERY_USAGE_ITEM_FIELD),
        eq(mediaUsages.assetId, mediaAssetId),
      ),
    )
  return item
}

export async function updateGalleryAlbumItem(
  tx: Transaction,
  albumId: string,
  mediaAssetId: string,
  input: { sortOrder: number; swapWith?: string },
) {
  await requireGalleryAlbum(tx, albumId)
  if (input.swapWith) {
    const [first] = await tx
      .select()
      .from(galleryAlbumItems)
      .where(and(eq(galleryAlbumItems.albumId, albumId), eq(galleryAlbumItems.mediaAssetId, mediaAssetId)))
      .limit(1)
    const [second] = await tx
      .select()
      .from(galleryAlbumItems)
      .where(and(eq(galleryAlbumItems.albumId, albumId), eq(galleryAlbumItems.mediaAssetId, input.swapWith)))
      .limit(1)
    if (
      !first ||
      !second ||
      first.mediaAssetId === second.mediaAssetId ||
      second.sortOrder !== input.sortOrder
    ) {
      throw new HttpError(409, "The album order changed. Refresh and try again.")
    }
    await changeOrder(tx, albumId, second.mediaAssetId, first.sortOrder)
  }
  const item = await changeOrder(tx, albumId, mediaAssetId, input.sortOrder)
  await touchAlbum(tx, albumId)
  return item
}

export async function removeGalleryAlbumItem(tx: Transaction, albumId: string, mediaAssetId: string) {
  const album = await requireGalleryAlbum(tx, albumId)
  const [item] = await tx
    .delete(galleryAlbumItems)
    .where(and(eq(galleryAlbumItems.albumId, albumId), eq(galleryAlbumItems.mediaAssetId, mediaAssetId)))
    .returning()

  if (!item) return null

  await deleteAlbumUsages(tx, albumId, GALLERY_USAGE_ITEM_FIELD, mediaAssetId)

  if (album.coverMediaAssetId === mediaAssetId) {
    await tx
      .update(galleryAlbums)
      .set({ coverMediaAssetId: null, updatedAt: new Date() })
      .where(eq(galleryAlbums.id, albumId))
    await deleteAlbumUsages(tx, albumId, GALLERY_USAGE_COVER_FIELD, mediaAssetId)
  } else await touchAlbum(tx, albumId)

  return item
}
