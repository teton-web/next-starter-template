import { runtimeConnection, migrationConnection } from "./db/connection-pure"
import { preview, mailSettings, blobToken, previewRestriction } from "./deployment"
import type { FlagStatus } from "./flags/status"

type Environment = Record<string, string | undefined>
type Check = { name: string; state: "ready" | "required" | "disabled" | "incomplete"; keys: string[]; next: string }

function validOrigin(value: string | undefined, hosted: boolean) {
  try {
    const url = new URL(value ?? "")
    return (url.protocol === "https:" || (!hosted && url.protocol === "http:")) &&
      url.origin === value?.replace(/\/$/, "")
  } catch {
    return false
  }
}

export function readiness(env: Environment, flags: FlagStatus[] = [], operator = false) {
  const checks: Check[] = []
  const sandbox = preview(env)
  const hosted = sandbox || env.VERCEL_ENV === "production" || env.DOPPLER_CONFIG === "production"
  function add(name: string, state: Check["state"], keys: string[], next: string) {
    checks.push({ name, state, keys, next: state === "ready" ? "" : next })
  }
  const databaseKeys = ["DATABASE_URL", ...(sandbox ? ["PREVIEW_DATABASE_HOST"] : [])]
  let database = false
  let migrations = false
  try {
    const connection = new URL(runtimeConnection(env) ?? "")
    database = Boolean(env.DATABASE_URL && /^postgres(ql)?:$/.test(connection.protocol) && connection.hostname)
    migrations = Boolean(migrationConnection(env))
  } catch {
    // Never include a URL or a parsing error in a configuration report.
  }
  add("Database", database ? "ready" : "required", databaseKeys, "Select a database for this environment.")
  if (operator) add("Migration connection", migrations ? "ready" : "required", ["DATABASE_URL_UNPOOLED"],
    "Give the migration operator the direct URL for the same branch.")
  add("Authentication", (env.AUTH_SECRET?.trim().length ?? 0) >= 32 ? "ready" : "required", ["AUTH_SECRET"],
    "Generate a distinct secret of at least 32 characters.")
  add("Public origin", validOrigin(env.NEXT_PUBLIC_SITE_URL, hosted) ? "ready" : hosted ? "required" : "disabled",
    ["NEXT_PUBLIC_SITE_URL"], "Set the origin for this environment without a path.")
  const origin = env.AUTH_URL || env.NEXT_PUBLIC_BASE_URL || env.NEXT_PUBLIC_SITE_URL
  add("Auth callbacks", validOrigin(origin, hosted) && (!hosted || origin?.replace(/\/$/, "") === env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, ""))
    ? "ready" : hosted ? "required" : "disabled", ["AUTH_URL", "NEXT_PUBLIC_SITE_URL"],
    "Use this deployment's public origin for sign-in callbacks.")
  const mailKey = sandbox ? "PREVIEW_RESEND_API_KEY" : "RESEND_API_KEY"
  const mail = mailSettings(env)
  add("Resend", mail ? "ready" : env[mailKey] || env.EMAIL_FROM ? "incomplete" : "disabled",
    [mailKey, "EMAIL_FROM"], "Configure a verified sender and matching key together or leave both unset.")
  add("Delivery events", sandbox || env.FEATURE_EMAIL_EVENTS === "0" || !env.RESEND_WEBHOOK_SECRET ? "disabled" : mail ? "ready" : "incomplete",
    ["RESEND_WEBHOOK_SECRET"], "Set up a signed endpoint only when using mail.")
  add("Object storage", blobToken(env) ? "ready" : "disabled", [sandbox ? "PREVIEW_BLOB_READ_WRITE_TOKEN" : "BLOB_READ_WRITE_TOKEN"],
    "Connect an environment-specific store before enabling hosted uploads.")
  for (const [key, name, keys] of [
    ["stripe", "Checkout", ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]],
    ["oauth", "Google sign-in", ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]],
    ["cron", "Scheduled jobs", ["CRON_SECRET"]],
  ] as const) {
    const missing = keys.filter((name) => !env[name]?.trim())
    const restriction = previewRestriction(key, env)
    add(name, restriction || missing.length === keys.length ? "disabled" : missing.length ? "incomplete" : "ready",
      [...keys], restriction || "Configure all required keys and review the feature switch.")
  }
  for (const flag of flags.filter((f) => !f.platform && f.storedEnabled && !f.enabled)) {
    add(flag.label, flag.lockedOff ? "disabled" : "incomplete", flag.missingEnv, flag.reasons.join(" "))
  }
  const blocked = checks.some((item) => item.state === "required" || item.state === "incomplete")
  return { ok: !blocked, checks }
}
