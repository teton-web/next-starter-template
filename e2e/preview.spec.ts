import { expect, test } from "@playwright/test"

test("gated preview keeps indexing, ordinary provider settings and telemetry off", async ({ page, request }) => {
  const outgoing: string[] = []
  page.on("request", (req) => {
    if (/\/(?:speed-)?insights\/|resend\.com|stripe\.com/.test(req.url())) outgoing.push(req.url())
  })
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Protected review access" })).toBeVisible()
  await expect(page).toHaveURL(/\/site-gate/)
  await expect(page.locator('script[src*="insights"]')).toHaveCount(0)
  expect((await request.get("/api/health")).status()).toBe(200)
  expect((await request.get("/api/admin/readiness")).status()).toBe(401)
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /")
  await page.getByLabel("Password").fill(process.env.SITE_GATE_PASSWORD!)
  const gate = page.waitForResponse((res) => res.url().endsWith("/api/site-gate"), { timeout: 10_000 })
  await page.getByRole("button", { name: "Continue" }).click()
  expect((await gate).status()).toBe(303)
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https:\/\/example\.test\/?$/)
  await page.goto("/login")
  await expect(page.getByText("Email me a sign-in link")).toHaveCount(0)
  expect((await page.request.post("/api/stripe/checkout", { data: {} })).status()).toBe(404)
  expect((await page.request.get("/api/cron/health")).status()).toBe(404)
  expect(outgoing).toEqual([])
})
