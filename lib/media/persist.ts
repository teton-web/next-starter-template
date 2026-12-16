import sharp from "sharp"
import type { StorageDriver } from "@/lib/storage"

export async function persistMediaObject(
  driver: Pick<StorageDriver, "put">,
  key: string,
  bytes: Buffer,
  contentType: string,
  kind: "image" | "video" | "document",
) {
  const stored = await driver.put(key, bytes, contentType)
  let width: number | null = null
  let height: number | null = null
  let thumbnailUrl: string | null = stored.url
  let thumbnailKey: string | null = stored.key

  if (kind === "image") {
    try {
      const meta = await sharp(bytes).metadata()
      width = meta.autoOrient.width
      height = meta.autoOrient.height
      const thumb = await sharp(bytes).autoOrient().resize(400, 400, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer()
      const thumbKey = key.replace(/\.[^.]+$/, "-thumb.jpg")
      const thumbStored = await driver.put(thumbKey, thumb, "image/jpeg")
      thumbnailKey = thumbStored.key
      thumbnailUrl = thumbStored.url
    } catch {
      // keep original as thumbnail
    }
  }

  return { stored, width, height, thumbnailUrl, thumbnailKey }
}
