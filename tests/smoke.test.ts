import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"

const valid = {
  origin: "https://example.com", host: "example.com", environment: "production",
  indexing: "off", gate: "off", article: "/articles/example", disabled: "/gallery,/pay",
}

test("release checks reject ambiguous expectations and unsafe origins before sending requests", () => {
  for (const override of [
    { host: "other.example.com" },
    { origin: "https://example.com/anything?key=private-value" },
    { origin: "https://user:private-value@example.com" },
    { origin: "http://example.com" },
    { environment: "preview", indexing: "on" },
    { gate: "on", indexing: "on" },
    { indexing: "maybe" },
    { disabled: "/api/cron/health" },
    { article: "/articles/../../login" },
    { commit: "abcdef" },
  ]) {
    const args = Object.entries({ ...valid, ...override }).flatMap(([k, v]) => ["--" + k, v])
    const result = spawnSync("node", ["scripts/smoke.mjs", ...args], { encoding: "utf8" })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("failed at arguments")
    expect(result.stderr).not.toContain("private-value")
  }
})
