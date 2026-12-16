import { expect, test } from "@playwright/test"
import { readFileSync } from "node:fs"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

test("gallery attachment retries, ordering, publication and usage stay consistent on mobile", async ({ page, request }) => {
  const db = await fixtureConnection()
  const flag = (enabled: boolean) => page.request.patch("/api/admin/features", { data: { key: "galleries", enabled } })
  const list = "/admin/media/gallery"
  const published = "/gallery/example-album"
  const main = page.getByRole("main")
  const button = (name: string) => main.getByRole("button", { name, exact: true })
  const counts = async () => (await db.query(`select
    (select count(*)::int from media_assets where filename='example-photo.png') as uploaded,
    (select count(*)::int from gallery_album_items where album_id=$1) as attached,
    (select count(*)::int from media_usages where entity_id=$1) as uses`, [albumId])).rows[0]
  let albumId = ""
  let uploads = 0
  page.on("request", req => { if (req.url().endsWith("/api/upload")) uploads++ })
  try {
    await page.setViewportSize({ width: 320, height: 720 })
    await signIn(page)
    expect((await flag(true)).status()).toBe(200)
    await db.query(`insert into media_assets (id,storage_key,storage_url,filename,kind,created_at)
      select 'album-asset-'||n, 'sample-album-'||n, '/icon-192.png', 'album-photo-'||n||'.png', 'image',
        now() - n * interval '1 minute' from generate_series(1,510) n`)
    await page.route("**/api/admin/gallery?*", route => route.fulfill({ status: 503, json: { error: "private reason" } }), { times: 1 })
    await page.goto(list)
    await expect(main).not.toContainText("No albums yet.")
    await button("Retry").click()
    await expect(main).toContainText("No albums yet.")
    await main.getByLabel("Title").fill("Example album")
    await main.getByLabel("Slug (optional)").fill("example-album")
    await button("Create draft").click()
    await main.getByRole("link", { name: "Manage Example album" }).click()
    await expect(main.getByLabel("Title")).toHaveValue("Example album")
    albumId = new URL(page.url()).pathname.split("/").at(-1)!
    expect((await request.get(published)).status()).toBe(404)

    // Reject just the audit insert. Item and usage inserts must roll back together.
    await db.query("alter table audit_logs add constraint demo_album_failure check (entity_type <> 'gallery_album_item') not valid")
    await main.getByLabel("File", { exact: true }).setInputFiles({
      name: "example-photo.png", mimeType: "image/png", buffer: readFileSync("public/icon-192.png"),
    })
    await main.getByLabel("Alt text").fill("Layers")
    await button("Upload into album").click()
    await expect(button("Retry attachment")).toBeEnabled()
    await expect(main).not.toContainText("demo_album_failure")
    expect(await counts()).toEqual({ uploaded: 1, attached: 0, uses: 0 })
    await db.query("alter table audit_logs drop constraint demo_album_failure")
    await button("Retry attachment").click()
    const media = main.getByRole("region", { name: "Album media" })
    await expect(media).toContainText("example-photo.png")
    expect(await counts()).toEqual({ uploaded: 1, attached: 1, uses: 1 })
    expect(uploads).toBe(1)

    const picker = main.getByRole("region", { name: "Add from library" })
    await picker.getByLabel("Search library").fill("album-photo-510")
    await expect(picker.getByRole("listitem")).toHaveCount(1)
    await picker.getByRole("button", { name: "Attach", exact: true }).click()
    const items = media.getByRole("listitem")
    await expect(items).toHaveCount(2)
    await items.first().getByRole("button", { name: "Down" }).click()
    await expect(items.first()).toContainText("album-photo-510")
    await main.getByLabel("Cover image").selectOption("album-asset-510")
    await button("Publish").click()
    await expect(button("Unpublish")).toBeEnabled()
    expect((await request.get(published)).status()).toBe(200)
    expect(await counts()).toEqual({ uploaded: 1, attached: 2, uses: 3 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const archive = () => page.request.patch("/api/admin/media", { data: { id: "album-asset-510", archived: true } })
    expect((await archive()).status()).toBe(409)
    await items.first().getByRole("button", { name: "Remove" }).click()
    await expect(items).toHaveCount(1)
    await expect(main.getByLabel("Cover image")).toHaveValue("")
    expect((await archive()).status()).toBe(200)
    expect((await page.request.post("/api/admin/gallery/" + albumId + "/items", {
      data: { mediaAssetId: "album-asset-510" },
    })).status()).toBe(404)
    expect(await counts()).toEqual({ uploaded: 1, attached: 1, uses: 1 })
    await button("Delete album").click()
    await button("Confirm deletion").click()
    await expect(page).toHaveURL(new RegExp(list + "$"))
    await expect(main).toContainText("No albums yet.")
    expect((await request.get(published)).status()).toBe(404)
    expect(await counts()).toEqual({ uploaded: 1, attached: 0, uses: 0 })

    const created = await page.request.post("/api/admin/gallery", {
      data: { title: "Example album", slug: "example-album", coverMediaAssetId: "album-asset-1" },
    })
    expect(created.status()).toBe(201)
    albumId = (await created.json()).album.id
    expect(await counts()).toEqual({ uploaded: 1, attached: 1, uses: 2 })
    const index = await (await page.request.get("/api/admin/gallery?limit=1")).json()
    expect(index).toMatchObject({ limit: 1, total: 1, albums: [{ id: albumId, itemCount: 1 }] })
    expect(index).not.toHaveProperty("assets")
  } finally {
    await db.query("alter table audit_logs drop constraint if exists demo_album_failure")
    await db.query("delete from media_usages where entity_id=$1", [albumId])
    await db.query("delete from gallery_albums where slug='example-album'")
    await db.query("delete from media_assets where id like 'album-asset-%' or filename='example-photo.png'")
    await flag(false)
    await db.query("delete from feature_flags where key='galleries'")
    await db.end()
  }
})
