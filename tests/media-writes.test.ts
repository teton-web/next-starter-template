import { describe, expect, mock, test } from "bun:test"
import { dbExecute, setDbTransaction } from "./helpers/mock-db"
import { createBlobDriver } from "@/lib/storage/blob-driver"
import { withMediaWrite } from "@/lib/media/writes"
import { persistMediaObject } from "@/lib/media/persist"
import { blobInventory, reconcileMedia } from "@/lib/media/reconcile"
import sharp from "sharp"

const key = "media/image/2026/02/asset-photo.png"
const thumb = key.replace(".png", "-thumb.jpg")
const tiny = async () => sharp({ create: { width: 5, height: 5, channels: 3, background: "blue" } }).png().toBuffer()

function setup() {
  const put = mock(async (path: string) => ({ pathname: path, url: "/" + path }))
  const del = mock(async (path: string) => { expect(path).toStartWith("media/") })
  const driver = createBlobDriver("test", { put, del })
  dbExecute.mockImplementation(async () => ({ rows: [] }))
  return { driver, put, del }
}

describe("media write recovery", () => {
  test("portrait metadata and thumbnails honor the camera orientation", async () => {
    const sample = await sharp({ create: { width: 120, height: 80, channels: 3, background: "blue" } })
      .withMetadata({ orientation: 6 }).jpeg().toBuffer()
    const writes: Buffer[] = []
    const result = await persistMediaObject({
      async put(path, content) {
        writes.push(content)
        return { key: path, url: "/" + path }
      },
    }, "portrait.jpg", sample, "image/jpeg", "image")
    expect(result).toMatchObject({ width: 80, height: 120 })
    expect(await sharp(writes[1]).metadata()).toMatchObject({ width: 80, height: 120 })
    expect(writes[0]).toEqual(sample)
  })

  test("confirmed failure removes new original and successful thumbnail, never prior objects", async () => {
    const { driver, put, del } = setup()
    await expect(withMediaWrite(driver, async (_, objects) => {
      await persistMediaObject(objects, key, await tiny(), "image/png", "image")
      objects.retire("media/image/2026/02/prior-photo.jpg")
      throw new Error("insert failed")
    })).rejects.toThrow("insert failed")
    expect(put.mock.calls[0]?.[2]).toMatchObject({ allowOverwrite: false, addRandomSuffix: false, access: "public" })
    expect(del.mock.calls.map(call => call[0])).toEqual([key, thumb])
  })

  test("a failed second put keeps the original as thumbnail and cannot delete the unknown key", async () => {
    const { driver, put, del } = setup()
    put.mockImplementationOnce(async path => ({ pathname: path, url: "/" + path }))
    put.mockRejectedValueOnce(new Error("provider unavailable"))
    const saved = await withMediaWrite(driver, async (_, objects) => persistMediaObject(objects, key, await tiny(), "image/png", "image"))
    expect(saved.thumbnailKey).toBe(key)
    expect(del).not.toHaveBeenCalled()
  })

  test("ambiguous commit retains both generations for review", async () => {
    const { driver, del } = setup()
    setDbTransaction(async fn => {
      await fn({})
      throw new Error("commit not acknowledged")
    })
    await expect(withMediaWrite(driver, async (_, objects) => {
      await objects.put(key, await tiny(), "image/png")
      objects.retire(thumb)
    })).rejects.toThrow("commit not acknowledged")
    expect(dbExecute).not.toHaveBeenCalled()
    expect(del).not.toHaveBeenCalled()
  })

  test("an unavailable reference lookup preserves every object", async () => {
    const { driver, del } = setup()
    dbExecute.mockRejectedValueOnce(new Error("database offline"))
    await withMediaWrite(driver, async (_, objects) => objects.retire(key, thumb))
    expect(del).not.toHaveBeenCalled()
  })

  test("shared keys and unmanaged keys are retained, duplicates retired once and failed deletes deferred", async () => {
    const { driver, del } = setup()
    dbExecute.mockImplementation(async () => ({ rows: [{ key: thumb }] }))
    del.mockRejectedValueOnce(new Error("delete failed"))
    const result = await withMediaWrite(driver, async (_, objects) => {
      objects.retire(key, key, thumb, "other/file.png", null)
      return "committed"
    })
    expect(result).toBe("committed")
    expect(del).toHaveBeenCalledTimes(1)
    expect(del.mock.calls[0]?.[0]).toBe(key)
  })

  test("read-only Blob pages exclude recent objects, unrelated paths and active references", async () => {
    const old = new Date(0)
    const recent = new Date()
    const list = mock(async (cursor?: string) => ({
      blobs: cursor ? [{ pathname: thumb, size: 5, uploadedAt: old }] : [
        { pathname: key, size: 10, uploadedAt: old },
        { pathname: key.replace("asset", "new"), size: 10, uploadedAt: recent },
        { pathname: "other/file.png", size: 10, uploadedAt: old },
      ],
      cursor: cursor ? undefined : "more", hasMore: !cursor,
    }))
    const report = mock((path: string) => { expect(path).toStartWith("media/") })
    const stats = await reconcileMedia(blobInventory("test", list), report, +recent, async () => new Set([key]))
    expect(list).toHaveBeenCalledTimes(2)
    expect(stats).toEqual({ examined: 4, skipped: 2, referenced: 1, candidates: 1, candidateBytes: 5 })
    expect(report).toHaveBeenCalledWith(thumb)
  })
})
