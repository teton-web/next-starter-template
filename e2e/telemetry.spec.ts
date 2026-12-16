import { expect, test } from "@playwright/test"

const scripts = 'script[src*="/insights/script"],script[src*="/speed-insights/script"]'

test("public analytics stays off private documents even after public navigation", async ({ page }) => {
  await page.route("**/*insights/**", (route) => route.abort())
  expect(await (await page.request.get("/sitemap.xml")).text()).not.toContain("<loc>")
  expect((await page.request.get("/llms.txt")).status()).toBe(404)
  expect((await page.request.get("/articles/rss.xml")).status()).toBe(404)
  await page.goto("/")
  await expect(page.locator(scripts)).toHaveCount(2)
  await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/login/)
  await expect(page.locator(scripts)).toHaveCount(0)
  for (const path of ["/forgot-password", "/reset-password", "/admin", "/admin/preview/example", "/site-gate"]) {
    await page.goto(path)
    await expect(page.locator(scripts)).toHaveCount(0)
  }
})
