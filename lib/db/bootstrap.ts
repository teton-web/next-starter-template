import { z } from "zod"
import { isLocalTcpPostgresUrl } from "./connection-pure"

export function bootstrapSettings(env: Record<string, string | undefined>) {
  const url = env.DATABASE_URL || env.NEON_DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is required.")
  const isolated = Boolean(
    isLocalTcpPostgresUrl(url) &&
      !new URL(url).search &&
      !env.VERCEL && !env.VERCEL_ENV &&
      ["development", "test"].includes(env.NODE_ENV ?? "") &&
      (!env.DOPPLER_CONFIG || /^(development|test)$/.test(env.DOPPLER_CONFIG)),
  )
  const email = (env.SEED_ADMIN_EMAIL || (isolated ? "admin@example.com" : "")).trim().toLowerCase()
  const password = env.SEED_ADMIN_PASSWORD || (isolated ? "changeme-admin-password" : "")
  if (!z.email().safeParse(email).success || password.trim().length < 12 ||
      Buffer.byteLength(password) > 72 || (!isolated && (email === "admin@example.com" || password === "changeme-admin-password"))) {
    throw new Error("Set SEED_ADMIN_EMAIL and a unique SEED_ADMIN_PASSWORD (12 or more characters, up to 72 bytes).")
  }
  const skip = env.SEED_ADMIN_MUST_CHANGE_PASSWORD?.trim().toLowerCase() === "false"
  if (skip && !isolated) throw new Error("First-login password change is required outside local tests.")
  return { email, password, name: env.SEED_ADMIN_NAME?.trim() || "Admin", mustChangePassword: !skip }
}
