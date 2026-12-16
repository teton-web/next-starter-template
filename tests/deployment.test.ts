import { expect, test } from "bun:test"
import { blobToken, analyticsEnabled, mailSettings, previewRestriction } from "@/lib/deployment"
import { telemetryUrl } from "@/lib/browser-telemetry"
import { migrationConnection, runtimeConnection } from "@/lib/db/connection-pure"
import { resolveEnabled } from "@/lib/flags/resolve-pure"
import { readiness } from "@/lib/readiness"
import { operation } from "@/lib/operations"

const minimal = { DATABASE_URL: "postgresql://db.example.test/app", AUTH_SECRET: "x".repeat(40) }
const configured = {
  ...minimal,
  VERCEL_ENV: "production",
  NEXT_PUBLIC_SITE_URL: "https://example.test",
  RESEND_API_KEY: "synthetic-key",
  EMAIL_FROM: "support@example.com",
  BLOB_READ_WRITE_TOKEN: "synthetic-token",
  STRIPE_SECRET_KEY: "synthetic-payment",
  STRIPE_WEBHOOK_SECRET: "synthetic-endpoint",
  CRON_SECRET: "synthetic-cron",
  GOOGLE_CLIENT_ID: "synthetic-id", GOOGLE_CLIENT_SECRET: "synthetic-secret",
}
const sandbox = { ...configured, VERCEL_ENV: "preview" }

test("preflight works for minimal and full configurations and only reports names", () => {
  expect(readiness(minimal, [], true).ok).toBe(true)
  expect(readiness(minimal).checks.find((c) => c.name === "Resend")?.state).toBe("disabled")
  expect(readiness({ ...minimal, EMAIL_FROM: "support@example.com" }).ok).toBe(false)
  expect(readiness({ ...configured, NEXT_PUBLIC_SITE_URL: "not a url" }).ok).toBe(false)
  expect(readiness(configured, [], true).ok).toBe(true)
  expect(JSON.stringify(readiness(configured))).not.toMatch(/synthetic-|postgresql|example\.test|example\.com|xxxx/)
})

test("preview refuses ordinary credentials and an unconfirmed database before writes", () => {
  expect(() => runtimeConnection(sandbox)).toThrow()
  expect(() => migrationConnection({ ...sandbox, PREVIEW_DATABASE_HOST: "other.example.test" })).toThrow()
  expect(() => runtimeConnection({ ...sandbox, PREVIEW_DATABASE_HOST: "db.example.test", DOPPLER_CONFIG: "production" })).toThrow()
  expect(mailSettings(sandbox)).toBeNull()
  expect(blobToken(sandbox)).toBeUndefined()
  expect(analyticsEnabled(sandbox)).toBe(false)
  for (const key of ["cron", "scheduled_publish", "analytics", "stripe", "galleries", "oauth"]) {
    expect(resolveEnabled(key, { env: sandbox, dbEnabled: true, dependencyDbEnabled: { cron: true } })).toBe(false)
  }
  expect(previewRestriction("stripe", { ...sandbox, PREVIEW_ALLOW_TEST_PAYMENTS: "true" })).toBeTruthy()
})

test("preview can use explicit sandbox bindings", () => {
  const env = { ...sandbox, PREVIEW_DATABASE_HOST: "db.example.test", PREVIEW_RESEND_API_KEY: "test",
    PREVIEW_BLOB_READ_WRITE_TOKEN: "other", PREVIEW_ALLOW_TEST_PAYMENTS: "true", STRIPE_SECRET_KEY: "sk_test_example" }
  expect(runtimeConnection(env)).toBe(env.DATABASE_URL)
  expect(blobToken(env)).toBe("other")
  expect(mailSettings(env)?.redirect).toBe("delivered@resend.dev")
  expect(resolveEnabled("stripe", { env, dbEnabled: true })).toBe(true)
})

test("browser telemetry strips queries and never accepts private destinations", () => {
  expect(telemetryUrl("https://example.test/articles?q=anything#hash")).toBe("https://example.test/articles")
  for (const path of ["/login", "/admin", "/admin/preview/1", "/reset-password", "/forgot-password", "/pay", "/site-gate"]) {
    expect(telemetryUrl("https://example.test" + path)).toBeNull()
  }
})

test("diagnostics use only stable fields and tolerate an unavailable sink", () => {
  const lines: string[] = []
  for (const name of ["database", "storage", "email", "scheduled_publish"] as const) {
    const job = operation(name, (line) => lines.push(line))
    const id = job.finish("failed", "unavailable")
    expect(JSON.parse(lines.at(-1)!)).toEqual({ correlationId: id, operation: name, durationMs: expect.any(Number),
      outcome: "failed", category: "unavailable" })
  }
  expect(() => operation("api", () => { throw new Error() }).finish("failed", "internal")).not.toThrow()
})
