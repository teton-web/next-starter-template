import { expect, test } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"

test("contact handles field errors, offline retries, duplicate clicks and disabled mail", async ({ page, request }) => {
  const db = await fixtureConnection()
  const email = "contact@example.com"
  const message = "A detailed synthetic inquiry. ".repeat(25) + "Complete text."
  try {
    await page.goto("/contact")
    const send = page.getByRole("button", { name: "Send", exact: true })
    await send.click()
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toBeVisible()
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
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("Wait a minute")
    await send.click()
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("confirm receipt")
    await send.click()
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("connection")
    await expect(page.getByLabel("Message", { exact: true })).toHaveValue(message)
    await send.dblclick()
    await expect(page.getByText("Message received.")).toBeVisible()
    expect(new Set(ids).size).toBe(1)
    expect((await db.query("select id from contact_inquiries where email=$1", [email])).rowCount).toBe(1)
    await expect.poll(async () => (await db.query("select state from mail_deliveries where id=$1", ["contact:" + ids[0]])).rows[0]?.state).toBe("disabled")
    expect((await request.post("/api/admin/mail/retry", { data: { id: ids[0], kind: "contact" } })).status()).toBe(401)
    await page.goto("/login?callbackUrl=/admin/contact")
    await page.getByLabel("Email").fill(process.env.SEED_ADMIN_EMAIL!)
    await page.getByLabel("Password").fill(process.env.SEED_ADMIN_PASSWORD!)
    await page.getByRole("button", { name: "Sign In" }).click()
    await expect(page.getByText(/Complete text\./)).toBeVisible()
    await page.getByRole("button", { name: "Retry notification" }).click()
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText("Configure mail")
  } finally {
    await db.query("delete from contact_inquiries where email=$1", [email])
    await db.end()
  }
})
