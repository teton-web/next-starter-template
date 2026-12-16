import { spawnSync } from "node:child_process"
import { expect } from "@playwright/test"

export function smoke(article: string, environment: "preview" | "production" | "development") {
  const origin = process.env.NEXT_PUBLIC_SITE_URL!
  const args = [
    "scripts/smoke.mjs", "--origin", origin, "--host", new URL(origin).host,
    "--canonical", process.env.CANONICAL_SITE_URL || origin,
    "--environment", environment, "--indexing", environment === "production" ? "on" : "off",
    "--gate", environment === "preview" ? "on" : "off", "--article", article,
    "--disabled", "/pay,/waitlist,/gallery", "--commit",
  ]
  const run = (sha: string) => spawnSync(process.execPath, [...args, sha], { encoding: "utf8" })
  const stale = run("cd".repeat(20))
  expect(stale.status).toBe(1)
  expect(stale.stderr).toContain("stale build revision")
  const release = run(process.env.VERCEL_GIT_COMMIT_SHA!)
  expect(release.status, release.stdout + release.stderr).toBe(0)
  expect(release.stdout).toContain("Smoke checks passed.")
}
