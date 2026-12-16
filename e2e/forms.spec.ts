import { expect, test } from "@playwright/test"
import { signIn } from "./sign-in"
import { fixtureConnection } from "../integration/fixture"

test("contact handles field errors, offline retries, duplicate clicks and disabled mail", async ({ page, request }) => {
  const db = await fixtureConnection()
  const email = "contact@example.com"
  const message = "A detailed synthetic inquiry. ".repeat(25) + "Complete text."
  try {
    await page.goto("/contact")
    const send = page.getByRole("button", { name: "Send", exact: true })
    await send.click()
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toBeVisible()
    await expect(page.getByLabel("Name", { exact: true })).toBeFocused()
    await page.getByLabel("Name", { exact: true }).fill("Example")
    await page.getByLabel("Email", { exact: true }).fill(email)
    await page.getByLabel("Message", { exact: true }).fill(message)
    const ids: string[] = []
    let round = 0
    await page.route("**/api/contact", async (route) => {
      ids.push(route.request().postDataJSON().submissionId)
      round++
      if (round === 1) return route.fulfill({ status: 429, json: { error: "private" } })
      if (round === 2) return route.fulfill({ status: 500, json: { error: "private" } })
      if (round === 3) {
        await route.fetch()
        return route.abort()
      }
      await route.continue()
    })
    await send.click()
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toContainText("Wait a minute")
    await send.click()
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toContainText("confirm receipt")
    await send.click()
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toContainText("connection")
    await expect(page.getByLabel("Message", { exact: true })).toHaveValue(message)
    await send.dblclick()
    await expect(page.getByText("Message received.")).toBeVisible()
    expect(new Set(ids).size).toBe(1)
    expect((await db.query("select id from contact_inquiries where email=$1", [email])).rowCount).toBe(1)
    await expect.poll(async () => (await db.query("select state from mail_deliveries where id=$1", ["contact:" + ids[0]])).rows[0]?.state).toBe("disabled")
    expect((await request.post("/api/admin/mail/retry", { data: { id: ids[0], kind: "contact" } })).status()).toBe(401)
    await signIn(page, "/admin/contact")
    await expect(page.getByText(/Complete text\./)).toBeVisible()
    await page.getByRole("button", { name: "Retry notification" }).click()
    await expect(page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })).toContainText("Configure mail")
  } finally {
    await db.query("delete from contact_inquiries where email=$1", [email])
    await db.end()
  }
})

test("waitlist handles unavailable and rejected requests without losing input", async ({ page, request }) => {
  const db = await fixtureConnection()
  const email = "interest@example.com"
  const set = async (enabled: boolean) => {
    const response = await page.request.patch("/api/admin/features", { data: { key: "waitlist", enabled } })
    expect(response.status()).toBe(200)
  }
  try {
    await signIn(page)
    await set(false)
    expect((await request.get("/waitlist")).status()).toBe(404)
    await set(true)
    await page.goto("/waitlist")
    const join = page.getByRole("button", { name: "Join waitlist" })
    const input = page.getByLabel("Email", { exact: true })
    const alert = page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })
    await input.fill("editor@localhost")
    await join.click()
    await expect(input).toHaveAttribute("aria-invalid", "true")
    await expect(input).toBeFocused()
    await input.fill(email)
    await set(false)
    await join.click()
    await expect(alert).toContainText("unavailable")
    await expect(input).toHaveValue(email)
    await set(true)
    await page.route("**/api/waitlist", route => route.abort(), { times: 1 })
    await join.click()
    await expect(alert).toContainText("connection")
    await expect(input).toHaveValue(email)
    await join.click()
    await expect(page.getByText("You’re on the list.")).toBeVisible()
    const duplicate = await request.post("/api/waitlist", { data: { email } })
    expect(await duplicate.json()).toEqual({ success: true })
    expect((await db.query("select id from waitlist_entries where email=$1", [email])).rowCount).toBe(1)
  } finally {
    await set(false)
    await db.query("delete from waitlist_entries where email=$1", [email])
    await db.end()
  }
})

test("CMS edits survive validation and temporary failures, and pending writes cannot be repeated", async ({ page }) => {
  const db = await fixtureConnection()
  const endpoint = "/api/admin/cms/form-page"
  let release = () => {}
  const waiting = new Promise<void>(resolve => { release = resolve })
  try {
    await db.query(`insert into cms_entries(id,locale_id,entry_type,slug,route_path,title)
      select 'form-page',id,'page','form-page','/form-page','Before' from locales where is_default`)
    await signIn(page, "/admin/content/form-page")
    const title = page.getByLabel("Title", { exact: true })
    const save = page.getByRole("button", { name: "Save draft", exact: true })
    const alert = page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ })
    await title.fill("  ")
    await save.click()
    await expect(title).toBeFocused()
    await expect(title).toHaveAccessibleDescription("Enter a title.")
    await title.fill("After")
    let attempts = 0
    await page.route("**" + endpoint, async route => {
      if (route.request().method() !== "PATCH") return route.continue()
      attempts++
      if (attempts === 1) return route.abort()
      if (attempts === 2) return route.fulfill({ status: 503, json: { error: "private provider details" } })
      await waiting
      return route.continue()
    })
    await save.click()
    await expect(alert).toContainText("connection")
    await save.click()
    await expect(alert).toContainText("Try again")
    await expect(page.getByRole("main")).not.toContainText("provider details")
    await expect(title).toHaveValue("After")
    const pending = page.waitForRequest(req => req.method() === "PATCH" && req.url().endsWith(endpoint))
    await save.click()
    await pending
    await expect(title).toBeDisabled()
    await expect(save).toBeDisabled()
    await expect(page.getByText("Saving…")).toBeVisible()
    await save.press("Enter")
    release()
    await expect(page.getByText("Saved (draft)")).toBeVisible()
    await expect(title).toHaveValue("After")
    expect(attempts).toBe(3)
    expect((await db.query("select title,version from cms_entries where id='form-page'")).rows).toEqual([{ title: "After", version: 2 }])
  } finally {
    release()
    await db.query("delete from cms_entries where id='form-page'")
    await db.end()
  }
})

test("an article query failure offers a real server retry instead of an empty list", async ({ page }) => {
  const db = await fixtureConnection()
  try {
    await db.query("alter table cms_publications rename to unavailable_for_test")
    try {
      await page.goto("/articles")
      await expect(page.getByRole("heading", { name: "Articles unavailable" })).toBeVisible()
      await expect(page.getByRole("main")).not.toContainText("cms_publications")
      await expect(page.getByText("No published articles yet.")).toHaveCount(0)
    } finally {
      await db.query("alter table unavailable_for_test rename to cms_publications")
    }
    await page.getByRole("button", { name: "Try again" }).click()
    await expect(page.getByRole("heading", { name: "Articles", exact: true })).toBeVisible()
  } finally {
    await db.end()
  }
})
