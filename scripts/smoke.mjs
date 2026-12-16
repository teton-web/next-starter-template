import { createHash } from "node:crypto"
import { parseArgs } from "node:util"
import { DomUtils, parseDocument } from "htmlparser2"

const usage = `bun run smoke --origin <origin> --host <host[:port]> --environment development|preview|production
  --indexing on|off --gate on|off --article /articles/<slug> --disabled /gallery,/waitlist,/pay|none
  [--canonical <origin>] [--commit <40-hex-git-sha>]
Anonymous GETs only. Use HTTPS or a local loopback URL. See docs/LAUNCH.md.`

class Mismatch extends Error {}
function check(condition, reason) {
  if (!condition) throw new Mismatch(reason)
}

function origin(value) {
  const url = new URL(value)
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  check(url.protocol === "https:" || (local && url.protocol === "http:"), "Expected HTTPS or local HTTP.")
  check(value === url.origin || value === url.origin + "/", "Use an origin without credentials, paths or queries.")
  return url
}

function expectations() {
  const keys = ["origin", "host", "environment", "indexing", "gate", "article", "disabled", "canonical", "commit"]
  const { values, tokens } = parseArgs({
    options: Object.fromEntries(keys.map(key => [key, { type: "string" }])),
    tokens: true,
  })
  check(tokens.length === Object.keys(values).length, "Specify each expectation once.")
  const target = origin(values.origin)
  check(target.host === values.host, "Expected host differs from the supplied origin.")
  const canonical = origin(values.canonical ?? values.origin).origin
  const { environment, article, commit } = values
  check(["development", "preview", "production"].includes(environment), "Specify the deployment environment.")
  check([values.indexing, values.gate].every(v => ["on", "off"].includes(v)), "Specify both gate and indexing.")
  const indexed = values.indexing === "on"
  const gated = values.gate === "on"
  check(!indexed || (!gated && environment !== "preview"), "A gated or preview site cannot be indexed.")
  check(/^\/articles\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(article), "Supply a published article path.")
  const disabled = values.disabled === "none" ? [] : (values.disabled ?? "").split(",")
  check(disabled.every(path => ["/gallery", "/waitlist", "/pay"].includes(path)), "Specify disabled routes or none.")
  check(commit === undefined || /^[a-f0-9]{40}$/.test(commit), "Supply a full lowercase Git SHA.")
  return { target, canonical, environment, article, commit, indexed, gated, disabled: [...new Set(disabled)] }
}

function elements(doc, name) {
  return DomUtils.getElementsByTagName(name, doc.children)
}

function content(doc, key) {
  const meta = elements(doc, "meta").filter(({ attribs: a }) => a.name === key || a.property === key)
  check(meta.length === 1 && meta[0].attribs.content?.trim(), "Expected one nonempty " + key + " tag.")
  return meta[0].attribs.content
}

function publicPage(doc, path, { indexed, canonical }) {
  check(elements(doc, "title").some(node => DomUtils.textContent(node).trim()), "Missing document title.")
  check(elements(doc, "h1").length > 0, "Missing page heading.")
  const links = elements(doc, "link").filter(node => node.attribs.rel === "canonical")
  const expected = canonical + path
  check(links.length === 1 && new URL(links[0].attribs.href).href === expected, "Unexpected canonical link.")
  check(new URL(content(doc, "og:url")).href === expected, "Unexpected social URL.")
  check(content(doc, "og:type") === (path === "/" ? "website" : "article"), "Unexpected document type.")
  for (const key of ["description", "og:title", "og:description"]) content(doc, key)
  const image = new URL(content(doc, "og:image"))
  check(image.origin === canonical || (image.protocol === "https:" && image.hostname.endsWith(".public.blob.vercel-storage.com")),
    "Unexpected social image origin.")
  const directives = content(doc, "robots").toLowerCase().split(/[\s,]+/)
  check(directives.includes(indexed ? "index" : "noindex") && !directives.includes(indexed ? "noindex" : "index"),
    "Unexpected HTML indexing policy.")
}

let stage = "arguments"
async function run(options) {
  const { target, environment, canonical, indexed, gated, article, disabled, commit } = options
  async function get(path, status, accept) {
    stage = path === article ? "published article" : path
    const res = await fetch(new URL(path, target), {
      method: "GET", redirect: "manual", credentials: "omit", cache: "no-store",
      headers: { accept }, signal: AbortSignal.timeout(15_000),
    })
    check(res.status === status, `Expected status ${status}, received ${res.status}.`)
    if (status === 200) check(res.headers.get("content-type")?.includes(accept), "Unexpected content type.")
    return res
  }

  const health = await get("/api/health", 200, "application/json")
  check(health.headers.get("x-app-environment") === environment, "Missing or unexpected deployment environment.")
  if (commit) {
    const revision = createHash("sha256").update(commit).digest("hex").slice(0, 16)
    check(health.headers.get("x-app-revision") === revision, "Missing or stale build revision.")
  }
  const body = await health.json()
  check(body?.ok === true && Object.keys(body).length === 1, "Unexpected health response.")
  console.log("Verified host, environment, database health" + (commit ? " and build revision." : ". Revision not supplied."))

  for (const path of ["/", "/login", article, ...disabled]) {
    const status = gated ? 307 : disabled.includes(path) ? 404 : 200
    const res = await get(path, status, "text/html")
    if (status !== 200) {
      await res.body?.cancel()
      if (gated) {
        const location = new URL(res.headers.get("location") || "/", target)
        check(location.origin === target.origin && location.pathname === "/site-gate" &&
          location.searchParams.get("next") === path, "Unexpected review gate redirect.")
      }
      continue
    }
    const doc = parseDocument(await res.text())
    const header = res.headers.get("x-robots-tag") || ""
    if (path === "/login") {
      check(/noindex/i.test(header) && /noindex/i.test(content(doc, "robots")), "Sign-in must be private.")
      check(elements(doc, "h1").some(h => /sign in/i.test(DomUtils.textContent(h))), "Sign-in heading missing.")
    } else {
      check(!indexed || !/\b(noindex|none)\b/i.test(header), "Indexing blocked by HTTP header.")
      if (environment === "preview") check(/noindex/i.test(header), "Missing preview noindex header.")
      publicPage(doc, path, options)
    }
  }
  if (gated) {
    const gate = await get("/site-gate", 200, "text/html")
    const doc = parseDocument(await gate.text())
    check(/noindex/i.test(content(doc, "robots")) && elements(doc, "form").some(form =>
      form.attribs.action === "/api/site-gate" && elements(form, "input").some(input => input.attribs.type === "password")),
      "Missing private review form.")
  }
  console.log(gated ? "Verified gate redirects and review form. Content behind the gate remains untested." :
    "Verified home, sign-in, article, metadata and requested disabled routes.")

  const robots = await (await get("/robots.txt", 200, "text/plain")).text()
  check(/^User-Agent:\s*\*\s*$/im.test(robots), "Missing default crawler rule.")
  check(/^Disallow:\s*\/\s*$/im.test(robots) === !indexed, "Unexpected robots exclusion.")
  const maps = robots.split(/\r?\n/).filter(line => /^Sitemap:/i.test(line))
  check(indexed ? /^Allow:\s*\/\s*$/im.test(robots) && maps.length === 1 &&
    maps[0].replace(/^Sitemap:\s*/i, "").trim() === canonical + "/sitemap.xml" : maps.length === 0,
    "Unexpected robots sitemap or allow rule.")
  const xml = await (await get("/sitemap.xml", 200, "application/xml")).text()
  const map = parseDocument(xml, { xmlMode: true })
  check(elements(map, "urlset").length === 1, "Expected sitemap XML.")
  const urls = new Set(elements(map, "loc").map(node => DomUtils.textContent(node).trim()))
  if (indexed) {
    check(urls.has(canonical + "/") && urls.has(canonical + article), "Missing canonical home or article.")
    check([...urls].every(url => new URL(url).origin === canonical), "Unexpected sitemap origin.")
    check(["/login", ...disabled].every(path => !urls.has(canonical + path)), "Unexpected sitemap entry.")
  } else check(urls.size === 0, "Expected an empty sitemap.")
  console.log("Verified robots and sitemap. Smoke checks passed.")
}

if (process.argv.length === 3 && process.argv[2] === "--help") console.log(usage)
else {
  try {
    await run(expectations())
  } catch (error) {
    console.error("Smoke check failed at " + stage + ".",
      error instanceof Mismatch ? error.message : "Check arguments, connectivity and the response format.")
    if (stage === "arguments") console.error(usage)
    process.exitCode = 1
  }
}
