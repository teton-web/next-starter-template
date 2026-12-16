import { smoke } from "./smoke-helper"
import { expect, test, type Page } from "@playwright/test"
import { fixtureConnection } from "../integration/fixture"
import { signIn } from "./sign-in"

const origin = "https://example.test"
const feed = "/articles/rss.xml"

async function checkPage(page: Page, path: string, title: string, image = "/icon-512.png") {
  const res = await page.goto(path)
  expect(res?.status(), path).toBe(200)
  await expect(page).toHaveTitle(title + (path === "/" ? "" : " · Example Press"))
  await expect(page.locator("html")).toHaveAttribute("lang", "en-GB")
  for (const [selector, attr] of [['link[rel="canonical"]', "href"], ['meta[property="og:url"]', "content"]]) {
    expect(new URL((await page.locator(selector).getAttribute(attr))!).href, selector).toBe(origin + path)
  }
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", /.+/)
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", origin + image)
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", origin + image)
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image")
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^index, follow/)
  await expect(page.locator('script[src*="insights"]')).toHaveCount(0)
}

test("canonical pages, actual RSS XML, metadata, structured data and discovery update together", async ({ page, browser, request, baseURL }) => {
  const db = await fixtureConnection()
  const editor = await browser.newPage({ baseURL })
  const title = 'The "A & B" <guide>'
  const excerpt = "An editor’s guide to <markup> & text."
  async function readFeed() {
    const response = await request.get(feed)
    expect(response.status()).toBe(200)
    expect(response.headers()["content-type"]).toContain("application/rss+xml")
    return page.evaluate((text) => {
      const xml = new DOMParser().parseFromString(text, "application/xml")
      if (xml.querySelector("parsererror") || !xml.querySelector("rss > channel")) throw new Error("Invalid RSS")
      return Array.from(xml.querySelectorAll("item")).map(item => ({
        guid: item.querySelector("guid")?.textContent,
        title: item.querySelector("title")?.textContent,
        link: item.querySelector("link")?.textContent,
        description: item.querySelector("description")?.textContent,
        date: item.querySelector("pubDate")?.textContent,
      }))
    }, await response.text())
  }
  async function discovery(present: string[], absent: string[]) {
    const [map, text] = await Promise.all(["/sitemap.xml", "/llms.txt"].map(async path => {
      const response = await request.get(path)
      expect(response.status(), path).toBe(200)
      return response.text()
    }))
    const links = Array.from(map.matchAll(/<loc>(.*?)<\/loc>/g), m => m[1]).sort()
    expect(Array.from(text.matchAll(/\]\((.*?)\)/g), m => m[1]).sort()).toEqual(links)
    for (const path of present) expect(links).toContain(origin + path)
    for (const path of absent) expect(links).not.toContain(origin + path)
    return map
  }
  try {
    await checkPage(page, "/", "Example Press")
    await expect(page.getByRole("heading", { name: "Example Press" })).toBeVisible()
    await expect(page.locator("header img")).toHaveAttribute("src", "/icon.svg")
    await expect(page.getByRole("link", { name: "support@example.com" })).toBeVisible()
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Notes on design & technology.")
    expect(await page.content()).not.toContain("My App")
    const manifest = await (await request.get("/manifest.webmanifest")).json()
    expect(manifest).toMatchObject({ name: "Example Press", lang: "en-GB", description: "Notes on design & technology." })
    expect(manifest.icons.map((icon: { src: string }) => icon.src)).toEqual(["/icon-light-32x32.png", "/icon-192.png"])
    await checkPage(page, "/contact", "Contact")
    await checkPage(page, "/articles", "Articles")
    await expect(page.locator('link[type="application/rss+xml"]')).toHaveAttribute("href", origin + feed)
    expect(await readFeed()).toEqual([])
    expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: " + origin + "/sitemap.xml")
    await discovery(["/", "/articles"], ["/login", "/gallery", "/waitlist", "/pay"])
    expect((await request.get("/gallery")).status()).toBe(404)
    expect((await request.get("/missing-page")).status()).toBe(404)
    await editor.goto("/login")
    await expect(editor.getByRole("link", { name: "Example Press" })).toBeVisible()
    await expect(editor.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/)
    await signIn(editor, "/admin")
    await db.query("insert into media_assets(id, storage_url, storage_key, filename, width, height, alt_text) values('art','/icon-192.png','poster.png','poster.png',192,192,'Cover')")
    await db.query("insert into gallery_albums(id,slug,title,status,cover_media_asset_id) values('album','public-album','Public album','published','art'),('draft-album','draft-album','Hidden','draft',null)")
    await db.query("insert into gallery_album_items(album_id,media_asset_id) values('album','art')")
    const create = async (entryType: string, slug: string) => {
      const result = await editor.request.post("/api/admin/cms", { data: { title, excerpt, entryType, slug, heroMediaId: "art" } })
      expect(result.status()).toBe(201)
      return "/api/admin/cms/" + (await result.json()).id
    }
    const article = await create("article", "original")
    const content = await create("page", "about")
    await discovery(["/contact"], ["/about", "/articles/original", "/gallery/public-album"])
    expect(await readFeed()).toEqual([])
    for (const endpoint of [article, content]) {
      expect((await editor.request.patch(endpoint, { data: { version: 1, status: "published" } })).status()).toBe(200)
    }
    smoke("/articles/original", "production")
    await checkPage(page, "/about", title, "/icon-192.png")
    await checkPage(page, "/articles/original", title, "/icon-192.png")
    const schemas = await page.locator('script[type="application/ld+json"]').evaluateAll(nodes => nodes.map(node => JSON.parse(node.textContent!)))
    expect(schemas.map(schema => schema["@type"]).sort()).toEqual(["Article", "Organization", "WebSite"])
    expect(schemas.find(schema => schema["@type"] === "Article")).toMatchObject({ headline: title, description: excerpt, url: origin + "/articles/original" })
    const items = await readFeed()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ title, description: excerpt, link: origin + "/articles/original" })
    expect(Number.isFinite(Date.parse(items[0].date!))).toBeTruthy()
    const paths = ["/about", "/articles/original"]
    const first = await discovery(paths, ["/gallery", "/gallery/public-album"])
    expect((await editor.request.patch(article, { data: { version: 2, title: "Unreleased", slug: "updated", status: "in_review" } })).status()).toBe(200)
    expect(await discovery(paths, ["/articles/updated"])).toBe(first)
    expect(await readFeed()).toEqual(items)
    expect((await editor.request.patch(article, { data: { version: 3, status: "published", redirectPrevious: true } })).status()).toBe(200)
    expect((await readFeed())[0]).toMatchObject({ guid: items[0].guid, link: origin + "/articles/updated" })
    await discovery(["/articles/updated"], ["/articles/original"])
    const enabled = await editor.request.patch("/api/admin/features", { data: { key: "galleries", enabled: true } })
    expect(enabled.status()).toBe(200)
    expect((await enabled.json()).flag.enabled).toBe(true)
    await checkPage(page, "/gallery", "Gallery")
    await checkPage(page, "/gallery/public-album", "Public album", "/icon-192.png")
    await discovery(["/gallery", "/gallery/public-album"], ["/gallery/draft-album"])
    expect((await editor.request.patch(article, { data: { version: 4, unpublish: true } })).status()).toBe(200)
    expect(await readFeed()).toEqual([])
    await discovery(["/about"], ["/articles/updated", "/articles/original"])
  } finally {
    await editor.close()
    await db.query("delete from feature_flags where key='galleries'")
    await db.query("delete from media_usages where asset_id='art'")
    await db.query("delete from cms_entries where hero_media_id='art'")
    await db.query("delete from gallery_albums where id in ('album','draft-album')")
    await db.query("delete from media_assets where id='art'")
    await db.end()
  }
})
