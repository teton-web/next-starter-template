"use client"

import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { usePathname } from "next/navigation"
import { telemetryUrl } from "@/lib/browser-telemetry"

function publicEvent<T extends { url: string }>(event: T): T | null {
  const url = telemetryUrl(event.url)
  return url && telemetryUrl(location.href) ? { ...event, url } : null
}

export function PublicAnalytics() {
  const path = usePathname()
  if (!path || !telemetryUrl(new URL(path, "https://example.test").href)) return null
  return (
    <>
      <Analytics beforeSend={publicEvent} />
      <SpeedInsights beforeSend={publicEvent} />
    </>
  )
}
