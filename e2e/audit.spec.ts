import { expect, test } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

test("history uses stable filtered pages, with live links only for permitted existing content", async ({ page, request }) => {
  const db = await fixtureConnection()
  const email = process.env.SEED_ADMIN_EMAIL
  const url = "?resource=cms_entry&id=history-entry&from=2024-01-01&through=2024-01-01&limit=1"
  try {
    await db.query(`
      insert into users(id,name,email) values('history-user','Former','former@example.com');
      insert into cms_entries(id,locale_id,entry_type,title,slug,route_path)
        select 'history-entry',id,'page','Test entry','test-entry','/test-entry' from locales where is_default;
      insert into audit_logs(id,actor_user_id,actor_kind,entity_type,entity_id,action,outcome,metadata,created_at) values
        ('history-1',null,'system','cms_entry','history-entry','update','success','{"operation":"publish"}','2024-01-01 23:59:59'),
        ('history-2','history-user','member','cms_entry','history-entry','update','partial','{"body":"private","operation":"private"}','2024-01-01 23:59:59'),
        ('history-3',null,null,'cms_entry','history-entry','delete',null,'{"email":"private"}','2024-01-02');
      delete from users where id = 'history-user'
    `)
    expect((await request.get("/api/admin/audit")).status()).toBe(401)
    await signIn(page, "/admin/audit" + url)
    const events = page.getByRole("list", { name: "Audit events" })
    await expect(events).toContainText("Deleted account")
    await expect(events).toContainText("partial")
    await expect(events.getByRole("link", { name: "Open entry" })).toHaveAttribute("href", "/admin/content/history-entry")
    const result = await page.request.get("/api/admin/audit" + url)
    expect(await result.text()).not.toMatch(/private|ipAddress|userAgent|metadata|former@/)
    expect(await result.json()).toMatchObject({ total: 2, logs: [{ id: "history-2", operation: null }] })
    await page.getByRole("link", { name: "Next", exact: true }).click()
    await expect(events).toContainText("System")
    await expect(events).toContainText("publish")
    await page.getByLabel("Outcome").selectOption("partial")
    await page.getByRole("button", { name: "Apply filters" }).click()
    await expect(page.getByText("Showing 1–1 of 1 events")).toBeVisible()
    await db.query("delete from cms_entries where id='history-entry'")
    await page.reload()
    await expect(events).toContainText("history-entry")
    await expect(events.getByRole("link", { name: "Open entry" })).toHaveCount(0)
    const legacy = await page.request.get("/api/admin/audit?id=history-entry&outcome=unknown")
    expect(await legacy.json()).toMatchObject({ total: 1, logs: [{ outcome: "unknown", href: null, actor: "Unknown actor" }] })
    expect((await page.request.get("/api/admin/audit?from=incorrect")).status()).toBe(400)
    await db.query("update users set capabilities='[\"moderate\"]' where email=$1", [email])
    expect((await page.request.get("/api/admin/audit")).status()).toBe(403)
    await page.goto("/admin/audit")
    await expect(page).toHaveURL(/\/admin$/)
  } finally {
    await db.query("update users set capabilities='[\"admin\"]' where email=$1", [email])
    await db.query("delete from audit_logs where id like 'history-%'")
    await db.query("delete from cms_entries where id='history-entry'")
    await db.query("delete from users where id='history-user'")
    await db.end()
  }
})
