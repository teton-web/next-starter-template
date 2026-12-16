import { expect, test } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

test("reviewed cross-page selection, role changes, mixed results, safe export and retry", async ({ page, request }) => {
  const db = await fixtureConnection()
  const endpoint = "/api/admin/media/batch"
  const api = (data: object) => page.request.post(endpoint, { data })
  const email = process.env.SEED_ADMIN_EMAIL
  try {
    await db.query(`insert into media_assets(id, storage_key, storage_url, filename, kind, size_bytes, created_at)
      select 'batch-' || n, 'internal-' || n, '/icon-192.png', 'photo-' || n || '.png', 'image', 42, now() - n*interval '1 second'
      from generate_series(1,13) n`)
    await db.query("update media_assets set filename = $1 where id = 'batch-2'", ['=résumé,"new".png'])
    expect((await request.post(endpoint, { data: {} })).status()).toBe(401)
    await signIn(page, "/admin/media")
    await page.getByRole("checkbox", { name: "Select photo-1.png", exact: true }).check()
    await page.getByRole("button", { name: "Next", exact: true }).click()
    await page.getByRole("checkbox", { name: "Select photo-13.png", exact: true }).check()
    await expect(page.getByText("2 of 50 selected")).toBeVisible()
    await page.getByRole("button", { name: "Review selection" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("2 selected · 2 eligible · 0 excluded")).toBeVisible()
    await expect(dialog).toContainText("photo-1.png")
    await expect(dialog).toContainText("photo-13.png")
    await db.query("insert into media_usages(id,entity_type,entity_id,field_key,asset_id) values('busy','cms_entry','post','hero','batch-1')")
    const confirmation = page.waitForResponse(res => res.url().endsWith(endpoint) && res.request().postDataJSON().stage === "apply")
    await dialog.getByRole("button", { name: "Confirm archive" }).click()
    const confirmed = await confirmation
    expect(confirmed.status()).toBe(200)
    expect(await confirmed.json()).toMatchObject({ affected: 1, excluded: 1 })
    await expect(dialog.getByText("2 selected · 1 processed · 1 excluded")).toBeVisible()
    await expect(dialog).toContainText("Still in use")
    await dialog.getByRole("button", { name: "Done" }).click()
    expect((await db.query("select id from media_assets where archived_at is not null")).rows).toEqual([{ id: "batch-13" }])
    const restore = { action: "restore", query: "archive=archived", ids: ["batch-13"] }
    const review = await (await api({ ...restore, stage: "preview" })).json()
    const apply = { ...restore, stage: "apply", reviewed: review.rows }
    await db.query("update users set capabilities='[]' where email=$1", [email])
    expect((await api(apply)).status()).toBe(403)
    await db.query("update users set capabilities='[\"admin\"]' where email=$1", [email])
    expect((await (await api(apply)).json()).affected).toBe(1)
    expect((await (await api(apply)).json()).affected).toBe(0)
    const csv = { action: "export", query: "q=résumé", ids: ["batch-2", "batch-13", "missing"] }
    const preview = await (await api({ ...csv, stage: "preview" })).json()
    expect(preview).toMatchObject({ affected: 1, excluded: 2 })
    const exportRows = { ...csv, stage: "apply", reviewed: preview.rows }
    const basic = await (await api(exportRows)).json()
    expect(basic.csv).not.toMatch(/résumé|photo-13|internal-|filename/)
    expect(basic.csv).toContain("batch-2")
    const changedScope = await (await api({ ...exportRows, filenames: true })).json()
    expect(changedScope.affected).toBe(0)
    expect(changedScope.csv).toBeUndefined()
    const extendedReview = await (await api({ ...csv, stage: "preview", filenames: true })).json()
    const extended = await (await api({ ...exportRows, filenames: true, reviewed: extendedReview.rows })).json()
    expect(extended.csv).toContain(`"'=résumé,""new"".png"`)
    await db.query("update media_assets set updated_at=now() + interval '1 second' where id='batch-2'")
    expect((await (await api(exportRows)).json()).affected).toBe(0)
    expect((await db.query("select count(*)::int as n from mail_deliveries where id like 'batch-%'")).rows[0].n).toBe(0)
    const history = await db.query("select metadata from audit_logs where entity_type='media_batch'")
    expect(history.rows.some(row => row.metadata.outcome === "partial" && row.metadata.operation === "archive")).toBeTruthy()
    expect(JSON.stringify(history.rows)).not.toMatch(/photo-|résumé|internal-/)
  } finally {
    await db.query("update users set capabilities='[\"admin\"]' where email=$1", [email])
    await db.query("delete from media_assets where id like 'batch-%'")
    await db.end()
  }
})
