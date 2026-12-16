import { z } from "zod"
import { jsonOk, parseJson } from "@/lib/api/helpers"
import { errorResponse } from "@/lib/api/http-error"
import { writeAuditLog } from "@/lib/admin/audit"
import { requireGalleryAdmin } from "@/lib/gallery/access"
import { galleryWrite, createGalleryAlbum } from "@/lib/gallery/mutations"
import { parsePagination } from "@/lib/api/pagination"
import { listAdminGalleryAlbums } from "@/lib/gallery/queries"

const createSchema = z.object({
  title: z.string().trim().min(1).max(180),
  slug: z.string().trim().max(220).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["draft", "published"]).default("draft"),
  coverMediaAssetId: z.string().nullable().optional(),
  sortOrder: z.int32().optional(),
})

export async function GET(request: Request) {
  try {
    const auth = await requireGalleryAdmin()
    if (auth instanceof Response) return auth

    const page = parsePagination(new URL(request.url).searchParams, { defaultLimit: 20, maxLimit: 50 })
    return jsonOk(await listAdminGalleryAlbums(page))
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const userId = await requireGalleryAdmin()
    if (userId instanceof Response) return userId

    const body = await parseJson(request, createSchema)
    if (body instanceof Response) return body

    return await galleryWrite(async (tx) => {
      const album = await createGalleryAlbum(tx, body)
      await writeAuditLog(
        {
          actorUserId: userId,
          action: "create",
          entityType: "gallery_album",
          entityId: album.id,
          metadata: { slug: album.slug, status: album.status },
        },
        tx,
      )
      return jsonOk({ album }, 201)
    })
  } catch (error) {
    return errorResponse(error)
  }
}
