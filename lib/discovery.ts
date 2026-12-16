import "server-only"
import { cache } from "react"
import { headers } from "next/headers"
import { isSearchIndexingAllowed } from "./site-visibility"
import { siteIdentity } from "./site-identity"
import { isSiteGateEnabled, shouldEnforceSiteGate } from "./site-gate"
import { isEnabled, readFlagRow } from "./flags/resolve"
import { hasStoredSiteGateHash } from "./flags/site-gate-password"

// Metadata routes may be accessed independently of the page layout or an unlock cookie.
export const discoveryAllowed = cache(async () => {
  const host = (await headers()).get("host")
  if (!host || !isSearchIndexingAllowed(process.env, host) ||
      !isSearchIndexingAllowed(process.env, new URL(siteIdentity().origin).host)) return false
  if (!isSiteGateEnabled()) return true
  try {
    const row = await readFlagRow("site_gate")
    const flagEnabled = await isEnabled("site_gate", { dbEnabled: row?.enabled ?? null, config: row?.config ?? {} })
    return !shouldEnforceSiteGate({ flagEnabled, hashPresent: hasStoredSiteGateHash(row?.config) })
  } catch {
    return false
  }
})
