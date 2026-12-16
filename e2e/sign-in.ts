import { expect, type Page } from "@playwright/test"

export async function signIn(page: Page, path = "/admin", email = process.env.SEED_ADMIN_EMAIL!, password = process.env.SEED_ADMIN_PASSWORD!) {
  await page.goto("/login?callbackUrl=" + encodeURIComponent(path))
  await submitSignIn(page, email, password)
}

export async function submitSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  async function submit() {
    const response = page.waitForResponse((res) => res.url().endsWith("/api/auth/sign-in/email"))
    await page.getByRole("button", { name: "Sign In", exact: true }).click()
    return response
  }
  // All browser contexts share one loopback IP. Honor both server rate limits.
  let response = await submit()
  if (response.status() === 429) {
    await expect(page.getByRole("alert").filter({ hasText: "Too many requests" })).toBeVisible()
    const headers = response.headers()
    const seconds = Number(headers["retry-after"] ?? headers["x-retry-after"])
    expect(seconds).toBeGreaterThanOrEqual(0)
    expect(seconds).toBeLessThanOrEqual(60)
    await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000))
    response = await submit()
  }
  expect(response.status()).toBe(200)
  await expect(page).not.toHaveURL(/\/login/)
}
