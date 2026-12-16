import { organizationJsonLd, websiteJsonLd, noindexMetadata } from "@/lib/seo"
import { stringifyForInlineScriptJson } from "@/lib/script-json"
import { discoveryAllowed } from "@/lib/discovery"
import { PublicAnalytics } from "@/components/public-analytics"
import { analyticsEnabled } from "@/lib/deployment"
import type React from "react"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { getSession } from "@/lib/auth"
import { isEnabled } from "@/lib/flags/resolve"

export async function generateMetadata() {
  return await discoveryAllowed() ? { robots: { index: true, follow: true } } : noindexMetadata()
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [session, waitlistEnabled, galleriesEnabled] = await Promise.all([
    getSession().catch(() => null),
    isEnabled("waitlist"),
    isEnabled("galleries"),
  ])

  return (
    <div className="flex min-h-screen flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: stringifyForInlineScriptJson(organizationJsonLd()) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: stringifyForInlineScriptJson(websiteJsonLd()) }} />
      <SiteHeader
        signedIn={Boolean(session?.user)}
        waitlistEnabled={waitlistEnabled}
        galleriesEnabled={galleriesEnabled}
      />
      <div className="flex-1">{children}</div>
      <SiteFooter />
      {analyticsEnabled() ? <PublicAnalytics /> : null}
    </div>
  )
}
