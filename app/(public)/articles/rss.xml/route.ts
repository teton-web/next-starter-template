import { articleFeed } from "@/lib/cms/feed"
import { listPublishedEntries } from "@/lib/cms/queries"
import { discoveryAllowed } from "@/lib/discovery"

export async function GET() {
  const headers = { "Cache-Control": "private, no-store", "Content-Type": "application/rss+xml; charset=utf-8" }
  if (!(await discoveryAllowed())) return new Response(null, { status: 404, headers })
  return new Response(articleFeed(await listPublishedEntries("article", 30)), { headers })
}
