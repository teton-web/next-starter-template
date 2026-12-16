import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"
import { signIn, submitSignIn } from "./sign-in"

test("invitation, forced first change and recovery all lead back to the intended page", async ({ page, browser, baseURL }) => {
  const db = await fixtureConnection()
  const visitor = await browser.newPage({ baseURL })
  const second = await browser.newPage({ baseURL })
  const email = "setup@example.com"
  const password = randomUUID()
  const replacement = randomUUID()
  const destination = "/admin/content"
  try {
    await db.query("delete from rate_limit_buckets")
    await signIn(page, "/admin/users")
    const invite = await page.request.post("/api/admin/users", { data: { email, name: "Example", capabilities: ["moderate"] } })
    expect(invite.status()).toBe(201)
    const { id, setPasswordUrl } = await invite.json()
    const setup = new URL(setPasswordUrl)
    expect(setup.origin).toBe(baseURL)
    setup.searchParams.set("callbackUrl", destination)
    await visitor.goto(setup.href)
    await visitor.getByLabel("New password").fill(password)
    await visitor.getByLabel("Confirm password").fill(password)
    await visitor.getByRole("button", { name: "Reset password" }).click()
    await expect(visitor.getByText(/Password updated/)).toBeVisible()
    await expect(visitor).toHaveURL(/\/login\?passwordChanged=1/)
    expect((await visitor.request.post("/api/auth/reset-password", {
      data: { token: setup.searchParams.get("token"), newPassword: replacement },
    })).status()).toBe(400)
    await db.query("update users set must_change_password=true where id=$1", [id])
    await signIn(visitor, destination, email, password)
    await expect(visitor).toHaveURL(/\/admin\/account\?callbackUrl=/)
    await signIn(second, destination, email, password)
    await expect(second).toHaveURL(/\/admin\/account/)
    expect((await second.request.get("/api/admin/cms")).status()).toBe(403)
    await visitor.getByLabel("Current password").fill(password)
    await visitor.getByLabel("New password").fill(replacement)
    await visitor.getByRole("button", { name: "Change password" }).click()
    await expect(visitor).toHaveURL(/\/login\?passwordChanged=1/)
    expect((await visitor.request.get("/api/admin/cms")).status()).toBe(401)
    expect((await second.request.get("/api/admin/cms")).status()).toBe(401)
    await submitSignIn(visitor, email, replacement)
    await expect(visitor).toHaveURL(/\/admin\/content$/)
    expect((await visitor.request.get("/api/admin/cms")).status()).toBe(200)
    const token = randomUUID()
    await db.query("insert into verifications(id,identifier,value,expires_at) values($1,$2,$3,now()+interval '1 hour')",
      [randomUUID(), "reset-password:" + token, id])
    expect((await second.request.post("/api/auth/reset-password", { data: { token, newPassword: randomUUID() } })).status()).toBe(200)
    expect((await visitor.request.get("/api/admin/cms")).status()).toBe(401)
    const disable = await page.request.patch("/api/admin/users/" + id, { data: { deletedAt: true } })
    expect(disable.status()).toBe(200)
    const reinvite = await page.request.post("/api/admin/users", { data: { email, name: "Example editor", capabilities: [] } })
    expect((await reinvite.json()).capabilities).toEqual([])
  } finally {
    await second.close()
    await visitor.close()
    await db.query("delete from users where email=$1", [email])
    await db.query("delete from rate_limit_buckets")
    await db.end()
  }
})
