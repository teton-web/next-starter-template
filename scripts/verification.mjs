import { randomBytes } from "node:crypto"
import { execFileSync, spawnSync } from "node:child_process"
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

// Use a positive list. In particular, do not forward provider, database or shell overrides.
export function syntheticEnv() {
  const keys = ["PATH", "HOME", "USER", "LANG", "TMPDIR", "TMP", "TEMP", "SystemRoot", "USERPROFILE", "CI"]
  return {
    ...Object.fromEntries(keys.filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
    TZ: "UTC",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SITE_NAME: "Example",
    NEXT_PUBLIC_SITE_URL: "https://example.test",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
    AUTH_SECRET: randomBytes(32).toString("hex"),
  }
}

// Apply after installation only. External font fetching must not be a build dependency.
export function buildEnv(env) {
  const blocked = "http://127.0.0.1:1"
  return {
    ...env, NODE_USE_ENV_PROXY: "1", HTTP_PROXY: blocked, HTTPS_PROXY: blocked, ALL_PROXY: blocked,
    NO_PROXY: "127.0.0.1,localhost,::1",
  }
}

export function step(label, command, args, env, cwd = process.cwd()) {
  console.log(`\n→ ${label}`)
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" })
  if (result.status !== 0) throw new Error(`Failed: ${label}`)
}

// Never reuse a developer's .next output, deployment link or local environment files.
export function sandbox(env) {
  const root = mkdtempSync(join(tmpdir(), "site-check-"))
  const cleanup = () => rmSync(root, { force: true, recursive: true })
  try {
    const source = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { encoding: "utf8" })
    for (const file of new Set(source.split("\0").filter(Boolean))) {
      if (/^(?:\.env(?:\.|$)|\.vercel\/|\.wcp\/|node_modules\/|\.next\/)/.test(file)) continue
      const stat = lstatSync(file, { throwIfNoEntry: false })
      if (!stat) continue
      if (!stat.isFile()) throw new Error("Unsupported source file.")
      const target = join(root, file)
      mkdirSync(dirname(target), { recursive: true })
      copyFileSync(file, target)
    }
    copyFileSync(".env.example", join(root, ".env.example"))
    step("Frozen installation", "bun", ["install", "--frozen-lockfile"], env, root)
    return { root, cleanup }
  } catch (error) {
    cleanup()
    throw error
  }
}
