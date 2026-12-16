import { expect, test } from "bun:test"
import { siteIdentity } from "@/lib/site-identity"
import { articleFeed } from "@/lib/cms/feed"
import { articleJsonLd, organizationJsonLd, pageMetadata, publicImage, websiteJsonLd } from "@/lib/seo"
import { stringifyForInlineScriptJson } from "@/lib/script-json"
import { renderWelcomeEmail } from "@/emails/render"

const env = {
  NEXT_PUBLIC_SITE_NAME: "Example Press", CANONICAL_SITE_URL: "https://example.test/",
  SITE_DESCRIPTION: "News & announcements", SITE_LOCALE: "en-gb", SITE_LOGO_PATH: "/brand/logo.svg",
  SITE_ICON_PATH: "/brand/small.png", SITE_APPLE_ICON_PATH: "/brand/touch.png",
  SITE_SOCIAL_IMAGE_PATH: "/brand/share.jpg", SITE_SUPPORT_EMAIL: "support@example.com",
  CONTACT_TO_EMAIL: "inbox@example.com",
}
const site = siteIdentity(env)
const row = { id: "stable", title: "A & B <notes>", excerpt: "Quotes ‘here’", routePath: "/articles/news",
  publishedAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-02T00:00:00Z") }

test("one identity has explicit public fields and canonical assets", () => {
  expect(site).toEqual({
    name: "Example Press", origin: "https://example.test", locale: "en-GB", description: "News & announcements",
    logo: "/brand/logo.svg", socialImage: "/brand/share.jpg", icon: "/brand/small.png",
    appleIcon: "/brand/touch.png", supportEmail: "support@example.com",
  })
  expect(organizationJsonLd(site).logo).toBe("https://example.test/brand/logo.svg")
  expect(websiteJsonLd(site).publisher["@id"]).toBe(organizationJsonLd(site)["@id"])
  expect(pageMetadata("/contact", {}, site).alternates?.canonical).toBe("https://example.test/contact")
  expect(stringifyForInlineScriptJson(articleJsonLd(row, null, site))).not.toContain("<notes>")
  expect(JSON.stringify(site)).not.toContain("inbox@example.com")
})

test("unknown locale and invalid URLs retain usable defaults without exposing the inbox", () => {
  const result = siteIdentity({ SITE_LOCALE: "invalid!", SITE_LOGO_PATH: "//other.test/image.png",
    SITE_SOCIAL_IMAGE_PATH: "/../logo.png", CANONICAL_SITE_URL: "https://example.test/path",
    NEXT_PUBLIC_SITE_URL: "http://localhost:8080", CONTACT_TO_EMAIL: "inbox@example.com" })
  expect(result.locale).toBe("en-US")
  expect(result.origin).toBe("http://localhost:8080")
  expect(result.logo).toBeNull()
  expect(result.supportEmail).toBeNull()
  expect(result.icon).toBe("/icon-192.png")
  for (const src of ["about:blank", "https://other.test/a.png", "/file.txt", "/photo.png?query", null]) {
    expect(publicImage(src, result)).toBe("http://localhost:8080/opengraph-image")
  }
  const blob = "https://sample.public.blob.vercel-storage.com/hero.jpg"
  expect(publicImage(blob, result)).toBe(blob)
})

test("mail uses the same configured brand, language, logo and public reply address", async () => {
  Object.assign(process.env, env)
  const email = await renderWelcomeEmail({ name: "A", url: "https://example.test/activate" })
  for (const field of ["Example Press", "en-GB", "https://example.test/brand/logo.svg", "support@example.com"]) {
    expect(email).toContain(field)
  }
  expect(email).not.toContain("inbox@example.com")
})

test("RSS escapes XML and preserves its GUID when origin and slug change", () => {
  const before = articleFeed([{ ...row, excerpt: "Text" + String.fromCharCode(2) + " & <more>" }], site)
  const after = articleFeed([{ ...row, routePath: "/articles/again" }], { ...site, origin: "https://example.org" })
  expect(before).toContain("https://example.test/articles/news")
  expect(before).toContain("Text &amp; &lt;more&gt;")
  expect(before).toContain("A &amp; B &lt;notes&gt;")
  expect(after).toContain("https://example.org/articles/again")
  expect(before.match(/<guid.*?<\/guid>/)?.[0]).toBe(after.match(/<guid.*?<\/guid>/)?.[0])
  expect(articleFeed([], site)).not.toContain("<item>")
})
