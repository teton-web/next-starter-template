type Environment = Record<string, string | undefined>

export function preview(env: Environment = process.env) {
  return env.VERCEL_ENV?.trim().toLowerCase() === "preview" || env.DOPPLER_CONFIG === "preview"
}

/** Preview must opt in independently, even if ordinary provider variables are present. */
export function previewRestriction(key: string, env: Environment): string | null {
  if (!preview(env)) return null
  switch (key) {
    case "analytics": return "Analytics is disabled in preview."
    case "stripe":
      return env.PREVIEW_ALLOW_TEST_PAYMENTS === "true" && /^sk_test_/.test(env.STRIPE_SECRET_KEY ?? "")
        ? null : "Preview checkout requires PREVIEW_ALLOW_TEST_PAYMENTS and a test key."
    case "cron":
    case "scheduled_publish":
      return env.PREVIEW_ALLOW_CRON === "true" ? null : "Preview jobs require PREVIEW_ALLOW_CRON."
    case "oauth":
      return env.PREVIEW_ALLOW_OAUTH === "true" ? null : "Preview sign-in requires PREVIEW_ALLOW_OAUTH."
    default: return null
  }
}

export function blobToken(env: Environment = process.env) {
  return (preview(env) ? env.PREVIEW_BLOB_READ_WRITE_TOKEN : env.BLOB_READ_WRITE_TOKEN)?.trim()
}

export function mailSettings(env: Environment = process.env) {
  const sandbox = preview(env)
  const apiKey = (sandbox ? env.PREVIEW_RESEND_API_KEY : env.RESEND_API_KEY)?.trim()
  const from = env.EMAIL_FROM?.trim()
  if (!apiKey || !from) return null
  return { apiKey, from, sandbox, redirect: sandbox ? "delivered@resend.dev" : undefined }
}

export function analyticsEnabled(env: Environment = process.env) {
  return !preview(env) && env.FEATURE_ANALYTICS !== "0"
}
