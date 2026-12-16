import { expect, test, type Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { join } from "node:path"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

const devices = [
  { width: 320, height: 700, text: 125 },
  { width: 390, height: 844, text: 100 },
  { width: 768, height: 1024, text: 125 },
  { width: 1440, height: 900, text: 100 },
]

async function check(page: Page, name: string, text: number, dialog = false) {
  await page.evaluate(async size => {
    document.documentElement.style.fontSize = size + "%"
    await document.fonts.ready
  }, text)
  const failures = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const result: string[] = []
    if (document.documentElement.scrollWidth > width + 1) result.push("page " + document.documentElement.scrollWidth)
    const modal = document.querySelector('[role="dialog"]')
    if (modal && modal.scrollWidth > modal.clientWidth + 1) result.push("dialog " + modal.scrollWidth)
    for (const el of (modal ?? document).querySelectorAll('button, a, input, textarea, select')) {
      const { x, right, width: w } = el.getBoundingClientRect()
      if (!w || el.closest('[aria-hidden="true"]')) continue
      if (x < -1 || right > width + 1) result.push(el.outerHTML.slice(0, 100))
    }
    const controls = Array.from((modal ?? document).querySelectorAll("input:not([type=hidden]), select, textarea, button[data-slot=button]"))
      .filter(el => !el.closest('[aria-hidden="true"]') && el.clientWidth > 0)
    controls.forEach((el, index) => {
      const a = el.getBoundingClientRect()
      for (const other of controls.slice(index + 1)) {
        const b = other.getBoundingClientRect()
        if (Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1) {
          result.push(el.outerHTML.slice(0, 60) + " overlaps " + other.outerHTML.slice(0, 60))
        }
      }
    })
    return result
  })
  const output = process.env.E2E_SCREENSHOTS
  if (output) await page.screenshot({ fullPage: true, path: join(output, name + ".png") })
  expect.soft(failures, name + " should fit the viewport").toEqual([])
  if (!dialog) {
    await expect(page.getByRole("main")).toHaveCount(1)
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
  }
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()
  expect.soft(results.violations.map(v => [v.id, v.nodes.map(n => n.target.join(", ")), v.nodes[0]?.failureSummary]), name).toEqual([])
}

async function skip(page: Page) {
  await page.keyboard.press("Tab")
  const link = page.getByRole("link", { name: "Skip to content" })
  await expect(link).toBeFocused()
  await expect(link).toBeInViewport()
  expect(await link.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth))).toBeGreaterThanOrEqual(2)
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main")).toBeFocused()
  await expect(link).not.toBeInViewport()
}

test("public landmarks, skip link, keyboard, error announcements and color contrast", async ({ page }) => {
  for (const { width, height, text } of devices) {
    await page.setViewportSize({ width, height })
    for (const colorScheme of ["light", "dark"] as const) {
      const key = colorScheme + "-" + width
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" })
      await page.goto("/")
      await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme))
      await skip(page)
      await check(page, key + "-home", text)
      const contact = page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Contact" })
      await contact.focus()
      await page.keyboard.press("Enter")
      await expect(page.getByRole("heading", { name: "Contact" })).toBeVisible()
      const send = page.getByRole("button", { name: "Send", exact: true })
      await send.click()
      await expect(page.getByLabel("Email", { exact: true })).toHaveAttribute("aria-invalid", "true")
      await expect(page.getByLabel("Name", { exact: true })).toBeFocused()
      await expect(page.getByRole("alert").filter({ hasText: /highlighted/ })).toBeVisible()
      expect(await send.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThan(0.001)
      await check(page, key + "-contact", text)
      await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click()
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible()
      await check(page, key + "-login", text)
    }
  }
})

test("admin navigation, editor, media and dialog stay usable with a keyboard", async ({ page }) => {
  const db = await fixtureConnection()
  try {
    await db.query(`insert into media_assets(id,storage_key,storage_url,thumbnail_url,filename,kind)
      values('layout-item','layout-item','/icon-192.png','/icon-192.png','sample-image.png','image');
      insert into cms_entries(id,locale_id,entry_type,slug,route_path,title)
      select 'layout-entry',id,'page','layout-entry','/layout-entry','Sample title' from locales where is_default`)
    await signIn(page)
    for (const { width, height, text } of devices) {
      await page.setViewportSize({ width, height })
      for (const colorScheme of ["light", "dark"] as const) {
        const key = colorScheme + "-" + width
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" })
        await page.goto("/admin")
        await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme))
        await skip(page)
        await check(page, key + "-dashboard", text)
        const menu = page.getByRole("button", { name: "Menu" })
        if (await menu.isVisible()) {
          await menu.focus()
          await page.keyboard.press("Space")
          await expect(menu).toHaveAttribute("aria-expanded", "true")
          await check(page, key + "-menu", text)
          await page.keyboard.press("Escape")
          await expect(menu).toBeFocused()
          await page.keyboard.press("Enter")
        }
        await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Content" }).click()
        await expect(page.getByRole("heading", { name: "Content", exact: true })).toBeVisible()
        await page.getByText("Sample title").waitFor()
        await check(page, key + "-content", text)
        await page.getByRole("listitem").filter({ hasText: "Sample title" }).getByRole("link", { name: "Edit" }).click()
        const choose = page.getByRole("button", { name: "Choose image" })
        await expect(choose).toBeEnabled()
        await check(page, key + "-editor", text)
        await choose.focus()
        await page.keyboard.press("Enter")
        const dialog = page.getByRole("dialog")
        await expect(dialog.getByRole("searchbox")).toBeFocused()
        await expect(dialog.getByRole("button", { name: "sample-image.png" })).toBeEnabled()
        await check(page, key + "-picker", text, true)
        await page.keyboard.press("Escape")
        await expect(choose).toBeFocused()
        await page.goto("/admin/media")
        const crop = page.getByRole("button", { name: "Crop", exact: true }).first()
        await expect(crop).toBeEnabled()
        await check(page, key + "-media", text)
        await crop.focus()
        await page.keyboard.press("Enter")
        await expect(dialog).toBeVisible()
        await page.keyboard.press("Escape")
        await expect(crop).toBeFocused()
      }
    }
  } finally {
    await db.query("delete from cms_entries where id='layout-entry'")
    await db.query("delete from media_assets where id='layout-item'")
    await db.end()
  }
})
