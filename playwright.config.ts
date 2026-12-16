import { defineConfig, devices } from "@playwright/test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const port = process.env.PORT
const baseURL = `http://127.0.0.1:${port}`
const data = process.env.DISPOSABLE_TEST_DIR
const connection = process.env.DATABASE_URL
if (!data || !connection || !port || !/^\d+$/.test(port) ||
    process.env.PLAYWRIGHT_BASE_URL || baseURL !== process.env.AUTH_URL ||
    baseURL !== process.env.NEXT_PUBLIC_SITE_URL || process.env.DATABASE_URL_UNPOOLED !== connection ||
    !/^postgresql:\/\/tester:[0-9a-f]{48}@127\.0\.0\.1:\d+\/postgres$/.test(connection) ||
    readFileSync(join(data, "postmaster.pid"), "utf8").split("\n")[3] !== new URL(connection).port) {
  throw new Error("Use bun run e2e to create disposable database and browser targets.")
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  testIgnore: process.env.E2E_PROFILE === "preview" ? /^(?!.*preview\.spec\.ts$).*$/ :
    process.env.E2E_PROFILE === "indexed" ? /^(?!.*indexed\.spec\.ts$).*$/ : /(?:preview|indexed)\.spec\.ts$/,
  fullyParallel: false,
  forbidOnly: true,
  workers: 1,
  reporter: "list",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: { baseURL, trace: "off" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `bun run start --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 90_000,
  },
})
