import { previewRestriction } from "../deployment"
import {
  FLAG_CATALOG,
  FLAG_KEYS,
  isFlagKey,
  isOptionalFlagKey,
  type FlagKey,
  type OptionalFlagKey,
} from "./catalog"
import { featureEnvName, isFeatureHardOff, missingRequiredEnv, type EnvMap } from "./env"
import { resolveEnabled } from "./resolve-pure"
import { hasStoredSiteGateHash } from "./site-gate-password"

export type FlagStatus = {
  key: FlagKey
  label: string
  platform: boolean
  defaultEnabled: boolean
  storedEnabled: boolean | null
  enabled: boolean
  toggleable: boolean
  lockedOff: boolean
  dependsOn: readonly FlagKey[]
  missingEnv: string[]
  hasPassword: boolean
  reasons: string[]
}

export type FlagRowInput = {
  key: string
  enabled: boolean
  config?: Record<string, unknown> | null
}

export function killSwitchReason(key: FlagKey): string {
  return `Locked off by Doppler kill switch (${featureEnvName(key)}=0).`
}

export function platformLockedReason(): string {
  return "Managed by the deployment. This switch is read-only."
}

export function siteGatePasswordReason(): string {
  return "Site gate requires a stored password hash"
}

export function dependsOnReason(deps: readonly FlagKey[]): string | null {
  if (deps.length === 0) return null
  return `Requires ${deps.join(", ")}`
}

export function missingEnvReason(key: FlagKey, missing: string[]): string | null {
  if (missing.length === 0) return null
  if (key === "stripe") return "Stripe keys missing in Doppler"
  if (key === "oauth") return "Google client id/secret missing in Doppler"
  if (key === "cron" || key === "scheduled_publish") return "CRON_SECRET missing in Doppler"
  if (key === "galleries") return "Blob token missing in Doppler"
  return `Missing Doppler keys: ${missing.join(", ")}`
}

export function optionalDbOverlay(
  key: FlagKey,
  row: { enabled: boolean; config?: Record<string, unknown> | null } | null | undefined,
): boolean | null {
  if (!row) return null
  if (key === "site_gate" && !hasStoredSiteGateHash(row.config)) return false
  return row.enabled
}

export function resolvedFlagEnabled(
  key: FlagKey,
  options: {
    env?: EnvMap
    dbEnabled?: boolean | null
    config?: Record<string, unknown> | null
    dependencyDbEnabled?: Partial<Record<FlagKey, boolean | null>>
  } = {},
): boolean {
  if (
    !resolveEnabled(key, {
      env: options.env,
      dbEnabled: options.dbEnabled,
      dependencyDbEnabled: options.dependencyDbEnabled,
    })
  ) {
    return false
  }
  if (key === "site_gate" && !hasStoredSiteGateHash(options.config)) return false
  return true
}

function overlayFromRow(
  key: FlagKey,
  row: FlagRowInput | undefined,
): boolean | null {
  if (!row) return null
  if (isOptionalFlagKey(key)) {
    return optionalDbOverlay(key, { enabled: row.enabled, config: row.config ?? {} })
  }
  return row.enabled
}

export function describeFlagStatus(
  key: FlagKey,
  row: { enabled: boolean; config?: Record<string, unknown> | null } | null,
  env: EnvMap = process.env,
  dependencyDbEnabled: Partial<Record<FlagKey, boolean | null>> = {},
): FlagStatus {
  const definition = FLAG_CATALOG[key]
  const storedEnabled = row?.enabled ?? null
  const config = row?.config ?? {}
  const lockedOff = isFeatureHardOff(key, env)
  const missingEnv = missingRequiredEnv(key, env)
  const hasPassword = key === "site_gate" && hasStoredSiteGateHash(config)
  const enabled = resolvedFlagEnabled(key, {
    env,
    dbEnabled: storedEnabled,
    config,
    dependencyDbEnabled,
  })

  const reasons: string[] = []
  if (definition.platform) reasons.push(platformLockedReason())
  const restriction = previewRestriction(key, env)
  if (restriction) reasons.push(restriction)
  if (lockedOff) reasons.push(killSwitchReason(key))
  const envReason = missingEnvReason(key, missingEnv)
  if (envReason) reasons.push(envReason)
  if (key === "site_gate" && !hasPassword) reasons.push(siteGatePasswordReason())
  const unmetDeps = definition.dependsOn.filter(
    (dep) => !resolveEnabled(dep, { env, dbEnabled: dependencyDbEnabled[dep] ?? null, dependencyDbEnabled }),
  )
  const depReason = dependsOnReason(unmetDeps)
  if (depReason) reasons.push(depReason)
  if (storedEnabled === true && !enabled && !lockedOff && !definition.platform) {
    reasons.push("Saved as enabled. Resolve the requirements above to activate it.")
  }

  return {
    key,
    label: definition.label,
    platform: definition.platform,
    defaultEnabled: definition.defaultEnabled,
    storedEnabled,
    enabled,
    toggleable: !definition.platform && !lockedOff,
    lockedOff,
    dependsOn: definition.dependsOn,
    missingEnv,
    hasPassword,
    reasons,
  }
}

export function listFlagStatuses(rows: FlagRowInput[], env: EnvMap = process.env): FlagStatus[] {
  const byKey = new Map<FlagKey, FlagRowInput>()
  for (const row of rows) {
    if (!isFlagKey(row.key)) continue
    byKey.set(row.key, row)
  }
  const dependencyDbEnabled: Partial<Record<FlagKey, boolean | null>> = {}
  for (const key of FLAG_KEYS) {
    dependencyDbEnabled[key] = overlayFromRow(key, byKey.get(key))
  }
  return FLAG_KEYS.map((key) => {
    const row = byKey.get(key)
    return describeFlagStatus(
      key,
      row ? { enabled: row.enabled, config: row.config ?? {} } : null,
      env,
      dependencyDbEnabled,
    )
  })
}

/** DB overlay for every optional flag that has a row. Missing keys stay omitted (catalog default). */
export function optionalOverlaysFromRows(
  rows: FlagRowInput[],
): Partial<Record<OptionalFlagKey, boolean | null>> {
  const overrides: Partial<Record<OptionalFlagKey, boolean | null>> = {}
  for (const row of rows) {
    if (!isOptionalFlagKey(row.key)) continue
    overrides[row.key] = optionalDbOverlay(row.key, {
      enabled: row.enabled,
      config: row.config ?? {},
    })
  }
  return overrides
}

export function siteGateHashPresentFromRows(rows: FlagRowInput[]): boolean {
  for (const row of rows) {
    if (row.key !== "site_gate") continue
    return hasStoredSiteGateHash(row.config)
  }
  return false
}
