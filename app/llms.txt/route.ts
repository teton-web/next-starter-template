import { discoveryEntries } from "@/lib/sitemap/entries"
import { siteIdentity } from "@/lib/site-identity"

function text(value: string) {
  return value.replace(/[\r\n\t]+/g, " ").replace(/[\\[\]<>]/g, " ").trim()
}

export async function GET() {
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" }
  const entries = await discoveryEntries()
  if (!entries.length) return new Response(null, { status: 404, headers })
  const site = siteIdentity()
  const body = [
    `# ${text(site.name)}`, "", `> ${text(site.description)}`, "", "## Public pages", "",
    ...entries.map(({ url, label }) => `- [${text(label)}](${url})`),
  ].join("\n")
  return new Response(body + "\n", { headers })
}
