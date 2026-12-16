import { MetadataRoute } from "next"
import { discoveryAllowed } from "@/lib/discovery"
import { getCanonicalSiteUrl } from "@/lib/site-visibility"

export const dynamic = "force-dynamic"

export default async function robots(): Promise<MetadataRoute.Robots> {
  const siteUrl = getCanonicalSiteUrl()
  if (!(await discoveryAllowed())) {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    }
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin/", "/api/", "/login", "/forgot-password", "/reset-password", "/site-gate", "/pay/cancel", "/pay/success"],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}
