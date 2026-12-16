import { expect, test, type Browser } from "@playwright/test"
import { join } from "node:path"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

const budget = { js: 200, css: 22, fonts: 96, images: 180, cls: 0.1 }
const gallery = "/gallery/collection"
const article = "/articles/sample-post"

async function measure(browser: Browser, baseURL: string, path: string, width: number, enabled: boolean) {
  const viewport = { width, height: width < 640 ? 844 : 900 }
  const page = await browser.newPage({ baseURL, viewport, deviceScaleFactor: 1 })
  const scripts: Promise<string>[] = []
  const external: string[] = []
  try {
    await page.route("**/*", route => {
      const target = new URL(route.request().url())
      if (target.origin !== baseURL) {
        external.push(target.host)
        return route.abort()
      }
      if (target.pathname.startsWith("/_vercel/")) return route.fulfill({ body: "", contentType: "application/javascript" })
      return route.continue()
    })
    page.on("response", response => {
      if (response.request().resourceType() === "script" && response.url().includes("/_next/static/")) {
        scripts.push(response.text())
      }
    })
    await page.addInitScript(() => {
      const shifts: number[] = []
      Object.assign(window, { shifts })
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number }
          if (!shift.hadRecentInput) shifts.push(shift.value)
        }
      }).observe({ type: "layout-shift", buffered: true })
    })
    expect((await page.goto(path))?.status(), path).toBe(200)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(page.getByRole("navigation", { name: "Primary" }).getByText("Gallery")).toHaveCount(enabled ? 1 : 0)
    const images = page.locator("main img")
    const count = path === gallery ? 12 : path === article ? 1 : 0
    await expect(images).toHaveCount(count)
    if (count) {
      await expect(images.first()).toHaveAttribute("loading", "eager")
      await expect(images.first()).toHaveAttribute("sizes", /vw/)
      await expect(images.first()).toHaveAttribute("srcset", /640w/)
      if (path === article) {
        await expect(images.first()).toHaveAttribute("width", "1600")
        await expect(images.first()).toHaveAttribute("height", "1000")
      } else {
        await expect(images.last()).toHaveAttribute("loading", "lazy")
      }
    }
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(Array.from(document.images).filter(i => i.getBoundingClientRect().top < innerHeight).map(i => i.decode()))
    })
    await page.waitForLoadState("networkidle")
    const sizes = await page.evaluate(() => {
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[]
      const total = (pattern: RegExp) => Math.ceil(resources
        .filter(item => pattern.test(new URL(item.name).pathname))
        .reduce((acc, item) => acc + item.encodedBodySize, 0) / 1024)
      const style = getComputedStyle(document.documentElement)
      const shifts = (window as Window & { shifts?: number[] }).shifts ?? []
      return {
        js: total(/\.js$/), css: total(/\.css$/), fonts: total(/\.woff2$/), images: total(/\/_next\/image$/),
        cls: Number(shifts.reduce((sum, n) => sum + n, 0).toFixed(4)),
        overflow: document.documentElement.scrollWidth > innerWidth,
        localFonts: ["sans", "mono"].every(key => style.getPropertyValue("--font-geist-" + key).trim().length > 0),
      }
    })
    const name = [enabled ? "on" : "off", width, path === "/" ? "home" : path.split("/").at(-1)].join("-")
    console.log("Budget", name, JSON.stringify(sizes))
    if (process.env.E2E_SCREENSHOTS) await page.screenshot({ path: join(process.env.E2E_SCREENSHOTS, name + ".png") })
    expect(await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes("layout-shift"))).toBe(true)
    expect(sizes.overflow).toBe(false)
    expect(sizes.localFonts).toBe(true)
    expect(external).toEqual([])
    expect(scripts.length).toBeGreaterThan(0)
    expect((await Promise.all(scripts)).some(code => /ReactCrop|Choose a hero image|\/api\/admin\/(?:cms|media|users)/.test(code))).toBe(false)
    for (const [key, maximum] of Object.entries(budget)) {
      const actual = sizes[key as keyof typeof budget]
      if (key !== "cls" && (key !== "images" || count)) expect.soft(actual, name + " " + key).toBeGreaterThan(0)
      expect.soft(actual, name + " " + key).toBeLessThanOrEqual(maximum)
    }
    if (count) {
      const selected = new URL(await images.first().evaluate(el => (el as HTMLImageElement).currentSrc))
      expect(selected.pathname).toBe("/_next/image")
      expect(Number(selected.searchParams.get("w"))).toBeLessThanOrEqual(750)
      await images.last().scrollIntoViewIfNeeded()
      await images.last().evaluate(el => (el as HTMLImageElement).decode())
    }
  } finally {
    await page.close()
  }
}

test("cold public routes stay within delivery budgets with optional modules off and on", async ({ browser, page, baseURL, request }) => {
  const db = await fixtureConnection()
  const set = async (key: string, enabled: boolean) => {
    const response = await page.request.patch("/api/admin/features", { data: { key, enabled } })
    expect(response.status(), key).toBe(200)
  }
  try {
    await db.query(`
      insert into media_assets(id,storage_key,storage_url,filename,title,width,height,alt_text)
        select 'perf-'||n,'perf-'||n,'/performance-fixture/'||n||'.jpg',n||'.jpg','Landscape '||n,
          1600,1000,'Sun over layered hills in color study '||n from generate_series(1,12) n;
      insert into cms_entries(id,locale_id,entry_type,title,slug,route_path,status,hero_media_id)
        select 'perf-entry',id,'article','A field guide','sample-post','/articles/sample-post','published','perf-1' from locales where is_default;
      insert into cms_publications(id,version,locale_id,entry_type,title,slug,route_path,body,excerpt,hero_media_id,published_at,updated_at)
        select id,version,locale_id,entry_type,title,slug,route_path,'<p>Notes from a morning outdoors.</p>',
          'A collection of short observations.',hero_media_id,now(),now() from cms_entries where id='perf-entry';
      insert into gallery_albums(id,slug,title,status) values('perf-album','collection','Color studies','published');
      insert into gallery_album_items(album_id,media_asset_id,sort_order)
        select 'perf-album','perf-'||n,n from generate_series(1,12) n
    `)
    await signIn(page)
    for (const enabled of [false, true]) {
      await set("galleries", enabled)
      await set("waitlist", enabled)
      if (!enabled) expect((await request.get(gallery)).status()).toBe(404)
      for (const width of [390, 1440]) {
        for (const path of ["/", "/articles", article, ...(enabled ? [gallery] : [])]) {
          await measure(browser, baseURL!, path, width, enabled)
        }
      }
    }
  } finally {
    await db.query("delete from gallery_albums where id='perf-album'")
    await db.query("delete from cms_entries where id='perf-entry'")
    await db.query("delete from media_assets where id like 'perf-%'")
    await db.end()
    await set("galleries", false)
    await set("waitlist", false)
  }
})
