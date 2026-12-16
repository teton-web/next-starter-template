import assert from "node:assert/strict"
import { mkdtemp, rm, utimes } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"
import { fixtureConnection } from "./fixture"
import { createLocalDriver } from "@/lib/storage/local-driver"
import { localInventory, reconcileMedia } from "@/lib/media/reconcile"
import { persistMediaObject } from "@/lib/media/persist"
import { saveCroppedMedia } from "@/lib/media/crop"
import { withMediaWrite } from "@/lib/media/writes"
import { mediaAssets } from "@/lib/db/schema"

async function main() {
  const client = await fixtureConnection()
  process.env.FEATURE_ANALYTICS = "0"
  const originalDirectory = process.cwd()
  const temporary = await mkdtemp(join(tmpdir(), "site-objects-"))
  process.chdir(temporary)
  const root = join(temporary, "public")
  const driver = createLocalDriver()
  const primary = "media/image/2026/01/original.png"
  const thumb = primary.replace(".png", "-thumb.jpg")
  const scan = async () => {
    const result = []
    for await (const obj of localInventory(root)) result.push(obj.key)
    return result.sort()
  }
  try {
    const bytes = await sharp({ create: { width: 42, height: 39, channels: 3, background: "red" } }).png().toBuffer()
    const upload = async () => withMediaWrite(driver, async (tx, objects) => {
      const stored = await persistMediaObject(objects, primary, bytes, "image/png", "image")
      await tx.insert(mediaAssets).values({
        id: "original", storageUrl: stored.stored.url, storageKey: primary, filename: "photo.png",
        thumbnailUrl: stored.thumbnailUrl, thumbnailKey: stored.thumbnailKey,
      })
    })
    await client.query("alter table media_assets add constraint sample_write_failure check (id <> 'original') not valid")
    await assert.rejects(upload)
    assert.deepEqual(await scan(), [])
    await client.query("alter table media_assets drop constraint sample_write_failure")
    await upload()
    await assert.rejects(upload)
    const originalKeys = [primary, thumb].sort()
    assert.deepEqual(await scan(), originalKeys)
    const { rows: [user] } = await client.query("select id from users where deleted_at is null limit 1")
    const crop = () => saveCroppedMedia({
      assetId: "original", userId: user.id, request: new Request("http://localhost"), driver, bytes,
      validated: { kind: "image", extension: "png", contentType: "image/png", safeFilename: "crop.png", sizeBytes: bytes.length },
    })
    await client.query("alter table audit_logs add constraint sample_crop_failure check (entity_type <> 'media_asset') not valid")
    await assert.rejects(crop)
    assert.deepEqual(await scan(), originalKeys)
    assert.equal((await client.query("select storage_key from media_assets where id='original'")).rows[0].storage_key, primary)
    await client.query("alter table audit_logs drop constraint sample_crop_failure")
    await client.query("insert into media_assets(id,storage_key,storage_url,filename,thumbnail_key,archived_at) values('shared','shared.png','/shared.png','shared.png',$1,now())", [thumb])
    assert.equal((await crop()).mode, "replace")
    const replaced = await scan()
    assert.equal(replaced.length, 3)
    assert(!replaced.includes(primary))
    assert(replaced.includes(thumb))
    await client.query("insert into media_usages(id,asset_id,entity_type,entity_id,field_key) values ('example','original','cms_entry','sample','hero')")
    const derivative = await crop()
    assert.equal(derivative.mode, "create")
    assert.notEqual(derivative.id, "original")
    const retained = await scan()
    assert.equal(retained.length, 5)
    for (const key of replaced) assert(retained.includes(key))
    await driver.put(primary, bytes, "image/png")
    for (const key of await scan()) await utimes(join(root, key), new Date(0), new Date(0))
    const report: string[] = []
    const stats = await reconcileMedia(localInventory(root), key => report.push(key))
    assert.equal(stats.referenced, 5)
    assert.deepEqual(report, [primary])
    assert.equal((await scan()).length, 6)
    await client.query("delete from media_assets where id in ('shared','original',$1)", [derivative.id])
    console.log("Verified local media rollback, duplicate write, replacement, shared thumbnail, derivative and read-only inventory.")
  } finally {
    await client.end()
    process.chdir(originalDirectory)
    await rm(temporary, { recursive: true, force: true })
  }
}

main().catch(() => {
  console.error("Media integration check failed.")
  process.exitCode = 1
})
