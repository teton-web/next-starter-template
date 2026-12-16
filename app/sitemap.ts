import type { MetadataRoute } from "next"
import { discoveryEntries } from "@/lib/sitemap/entries"

export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return (await discoveryEntries()).map(({ url, lastModified }) => ({ url, lastModified }))
}
