import { expect, test } from "bun:test"
import { step, syntheticEnv } from "../scripts/verification.mjs"
import { dbInsertValues } from "./helpers/mock-db"

test("verification keeps machine credentials and shared targets out of child processes", () => {
  process.env.RESEND_API_KEY = "synthetic"
  process.env.DATABASE_URL = "postgresql://example.test/shared"
  process.env.DOPPLER_TOKEN = "synthetic"
  const env = syntheticEnv()
  expect(env.DATABASE_URL).toStartWith("postgresql://test:test@127.0.0.1:")
  expect(env.AUTH_SECRET).not.toBe(syntheticEnv().AUTH_SECRET)
  expect("RESEND_API_KEY" in env).toBe(false)
  expect("DOPPLER_TOKEN" in env).toBe(false)
  expect(() => step("example step", "node", ["-e", "process.exit(1)"], env)).toThrow("Failed: example step")
})

test("a queued result can be scoped to one test", async () => {
  dbInsertValues.mockRejectedValueOnce(new Error("scripted failure"))
  await expect(dbInsertValues()).rejects.toThrow("scripted failure")
  dbInsertValues.mockRejectedValueOnce(new Error("unused result"))
})

test("default database behavior is restored independently of execution order", async () => {
  expect(dbInsertValues).not.toHaveBeenCalled()
  await expect(dbInsertValues()).resolves.toBeUndefined()
})
