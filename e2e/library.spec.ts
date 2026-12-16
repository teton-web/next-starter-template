import { expect, test } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

test.use({ viewport: { width: 360, height: 800 } })

test("bounded lists keep URL state and a keyboard picker ignores stale, empty and failed results", async ({ page }) => {
  const db = await fixtureConnection()
  const number = (index: number) => "image-" + String(index).padStart(3, "0") + ".png"
  let release: () => void = () => undefined
  const slow = new Promise<void>(resolve => { release = resolve })
  try {
    await db.query(`insert into media_assets(id, storage_key, storage_url, thumbnail_url, filename, kind, alt_text, size_bytes, archived_at, created_at)
      select 'test-media-' || n, 'library-' || n, '/icon-192.png', '/icon-192.png',
      'image-' || lpad(n::text,3,'0') || '.png', 'image', case when n%2=0 then 'Blue' end,
      100, case when n>130 then now() end, now() - n*interval '1 second'
      from generate_series(1,133) n`)
    await db.query(`insert into media_usages(id,entity_type,entity_id,asset_id,field_key)
      values('test-usage','gallery','album','test-media-129','cover')`)
    await db.query(`insert into cms_entries(id,locale_id,entry_type,slug,route_path,title,created_at,updated_at)
      select 'test-post-'||n, locales.id, 'page', 'sample-'||n, '/sample-'||n, 'Sample '||n, now(),now()-n*interval '1 second'
      from locales cross join generate_series(1,24) n where is_default`)
    await signIn(page, "/admin/media")
    const api = async (query: string) => {
      const res = await page.request.get("/api/admin/media?" + query)
      expect(res.status(), query).toBe(200)
      return res.json()
    }
    const pageOne = await api("limit=12")
    expect(pageOne.assets).toHaveLength(12)
    expect(pageOne.stats).toEqual({ totalAssets: 130, totalBytes: 13000, missingAltCount: 65, unusedAssetCount: 129 })
    expect((await api("offset=120&sort=name")).assets).toHaveLength(10)
    expect((await api("limit=2000")).assets).toHaveLength(48)
    expect((await api("usage=used")).assets[0]).toMatchObject({ filename: number(129), usageCount: 1 })
    expect((await api("usage=unused&alt=missing")).total).toBe(64)
    expect((await api("archive=archived&usage=purgeable")).total).toBe(3)
    expect((await api("kind=video")).total).toBe(0)
    expect((await api("q=Blue")).total).toBe(65)
    await expect(page.getByText(/130 matching/)).toBeVisible()
    await page.getByRole("button", { name: "Next", exact: true }).click()
    await expect(page.getByText("13–24 of 130")).toBeVisible()
    await expect(page).toHaveURL(/offset=12/)
    await page.getByLabel("Image description").selectOption("missing")
    await expect(page.getByText(/65 matching/)).toBeVisible()
    await page.goBack()
    await expect(page.getByText("13–24 of 130")).toBeVisible()
    await expect(page.getByLabel("Image description")).toHaveValue("all")
    await page.goto("/admin/content?sort=oldest")
    await page.getByRole("button", { name: "Next", exact: true }).click()
    await expect(page.getByText("21–24 of 24")).toBeVisible()
    await page.reload()
    await expect(page.getByText("21–24 of 24")).toBeVisible()
    await page.getByRole("button", { name: "Reset filters" }).click()
    await expect(page).toHaveURL(/\/admin\/content$/)
    await expect(page.getByText("1–20 of 24")).toBeVisible()
    await page.goto("/admin/content/test-post-1")
    const choose = page.getByRole("button", { name: "Choose image" })
    const modal = page.getByRole("dialog")
    await choose.focus()
    await page.keyboard.press("Enter")
    const search = modal.getByRole("searchbox")
    await expect(search).toBeFocused()
    await modal.getByRole("button", { name: "Next", exact: true }).click()
    await expect(modal.getByText("7–12 of 130")).toBeVisible()
    const image = (index: number) => modal.getByRole("button", { name: number(index) })
    let failed = false
    await page.route("**/api/admin/media?**", async route => {
      const q = new URL(route.request().url()).searchParams.get("q")
      if (q === "image-001") await slow
      if (q === "image-002" && !failed) {
        failed = true
        return route.fulfill({ status: 503, json: { error: "provider details" } })
      }
      return route.continue()
    })
    const old = page.waitForRequest(req => req.url().includes("q=image-001"))
    await search.fill("image-001")
    await old
    await expect(image(7)).toBeDisabled()
    await expect(modal.getByText("Refreshing…")).toBeVisible()
    await search.fill("image-128")
    await expect(image(128)).toBeEnabled()
    const late = page.waitForResponse(res => res.url().includes("q=image-001"))
    release()
    await late
    await expect(image(128)).toBeEnabled()
    await expect(image(1)).toHaveCount(0)
    await search.fill("image-002")
    await expect(modal.getByRole("alert")).toContainText("Showing previous results")
    await expect(image(128)).toBeDisabled()
    await expect(modal).not.toContainText("provider details")
    await modal.getByRole("button", { name: "Retry" }).click()
    await expect(image(2)).toBeEnabled()
    await search.fill("nothing-matches")
    await expect(modal.getByText("No matching images.")).toBeVisible()
    await search.fill("image-128")
    await expect(image(128)).toBeEnabled()
    await image(128).focus()
    await expect(image(128)).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(modal).toHaveCount(0)
    await expect(choose).toBeFocused()
    await expect(page.getByText("Selected " + number(128))).toBeVisible()
    await page.getByRole("button", { name: "Save draft" }).click()
    await expect(page.getByText("Saved (draft)")).toBeVisible()
    await page.reload()
    await choose.click()
    await expect(modal.getByText("Current image · " + number(128))).toBeVisible()
    await search.fill("image-010")
    await expect(image(10)).toBeEnabled()
    await expect(modal.getByText("Current image · " + number(128))).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(choose).toBeFocused()
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBeTruthy()
  } finally {
    release()
    await db.query("delete from cms_entries where id like 'test-post-%'")
    await db.query("delete from media_assets where id like 'test-media-%'")
    await db.end()
  }
})
