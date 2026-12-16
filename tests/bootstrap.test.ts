import { describe, expect, test } from "bun:test"
import { bootstrapSettings } from "@/lib/db/bootstrap"
import { migrationConnection } from "@/lib/db/connection-pure"

const local = { DATABASE_URL: "postgresql://127.0.0.1/app", NODE_ENV: "test" }
const hosted = { DATABASE_URL: "postgresql://db.example.com/app", NODE_ENV: "development" }

describe("bootstrap configuration", () => {
  test("defaults and a test bypass require an isolated target", () => {
    expect(bootstrapSettings(local).mustChangePassword).toBe(true)
    expect(bootstrapSettings({ ...local, SEED_ADMIN_MUST_CHANGE_PASSWORD: "false" }).mustChangePassword).toBe(false)
    for (const env of [hosted, { ...local, NODE_ENV: "production" }, { ...local, VERCEL_ENV: "preview" },
      { ...local, DOPPLER_CONFIG: "production" }, { ...local, DATABASE_URL: local.DATABASE_URL + "?host=remote" }]) {
      expect(() => bootstrapSettings(env)).toThrow()
    }
  })
  test("hosted credentials must be explicit and the password must change", () => {
    const config = { ...hosted, SEED_ADMIN_EMAIL: "Owner@example.com", SEED_ADMIN_PASSWORD: "synthetic-test-credential" }
    expect(bootstrapSettings(config)).toMatchObject({ email: "owner@example.com", mustChangePassword: true })
    expect(() => bootstrapSettings({ ...config, SEED_ADMIN_MUST_CHANGE_PASSWORD: "false" })).toThrow()
    expect(() => bootstrapSettings({ ...config, SEED_ADMIN_PASSWORD: "changeme-admin-password" })).toThrow()
  })
  test("selects the direct URL, refuses poolers and unrelated branches", () => {
    const runtime = "postgresql://ep-dev-pooler.example.com/app"
    const direct = "postgresql://ep-dev.example.com/app"
    expect(migrationConnection({ DATABASE_URL: runtime, DATABASE_URL_UNPOOLED: direct })).toBe(direct)
    expect(migrationConnection(local)).toBe(local.DATABASE_URL)
    expect(migrationConnection({ NEON_DATABASE_URL: direct })).toBe(direct)
    expect(() => migrationConnection({ DATABASE_URL: runtime })).toThrow()
    expect(() => migrationConnection({ DATABASE_URL: runtime, DATABASE_URL_UNPOOLED: hosted.DATABASE_URL })).toThrow()
    expect(() => migrationConnection({ ...local, DATABASE_URL_UNPOOLED: local.DATABASE_URL + "-other" })).toThrow()
  })
})
