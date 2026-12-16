import { smoke } from "./smoke-helper"
import { expect, test } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

test("article and inbox pages advance without dropping older entries or exposing inboxes", async ({ page, request }) => {
  const db = await fixtureConnection()
  try {
    await db.query(`
      insert into cms_entries(id,locale_id,entry_type,title,slug,route_path,status)
        select 'paging-'||n,id,'article','Note '||n,'paging-'||n,'/articles/paging-'||n,'published'
          from locales cross join generate_series(1,21) n where is_default;
      insert into cms_publications(id,version,locale_id,entry_type,slug,route_path,title,body,published_at,updated_at)
        select id,version,locale_id,entry_type,slug,route_path,title,body,'2024-05-01','2024-05-01'
          from cms_entries where id like 'paging-%';
      insert into contact_inquiries(id,name,email,message)
        select 'paging-'||n,'Reader '||n,'reader'||n||'@example.com','Sample question '||n from generate_series(1,21) n;
      insert into waitlist_entries(id,name,email)
        select 'paging-'||n,'Reader '||n,'reader'||n||'@example.com' from generate_series(1,21) n;
    `)
    smoke("/articles/paging-1", "development")
    for (const path of ["/admin/contact", "/admin/waitlist"]) {
      expect((await request.get(path + "?page=2", { maxRedirects: 0 })).status()).toBe(307)
    }
    for (const path of ["/articles", "/admin/contact", "/admin/waitlist"]) {
      if (path === "/admin/contact") await signIn(page, path)
      else await page.goto(path)
      const main = page.getByRole("main")
      const rows = main.getByRole("listitem")
      await expect(rows).toHaveCount(20)
      const before = await rows.allTextContents()
      const nav = main.getByRole("navigation", { name: "Results pages" })
      await nav.getByRole("link", { name: "Next" }).click()
      await expect(page).toHaveURL(new RegExp(path + "\\?page=2$"))
      await expect(rows).toHaveCount(1)
      expect(before).not.toContain(await rows.first().textContent())
      if (path === "/articles") {
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/articles\?page=2$/)
      }
      await nav.getByRole("link", { name: "Previous" }).click()
      await expect(rows).toHaveCount(20)
      expect(await rows.allTextContents()).toEqual(before)
    }
    await page.route("**/api/admin/users", route => route.fulfill({ status: 503, json: { error: "internal detail" } }), { times: 1 })
    await page.goto("/admin/users")
    await expect(page.getByRole("main")).not.toContainText("No users yet.")
    await expect(page.getByRole("main")).not.toContainText("internal detail")
    await page.getByRole("button", { name: "Retry" }).click()
    await expect(page.getByRole("button", { name: "Invite", exact: true })).toBeVisible()
  } finally {
    await db.query("delete from cms_entries where id like 'paging-%'")
    await db.query("delete from contact_inquiries where id like 'paging-%'")
    await db.query("delete from waitlist_entries where id like 'paging-%'")
    await db.end()
  }
})
