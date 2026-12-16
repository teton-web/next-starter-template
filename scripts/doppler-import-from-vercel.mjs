import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseArgs, parseEnv } from "node:util"
import { cli, dopplerKeys, readBinding, vercelLink } from "./provider-binding.mjs"

function migrate() {
  const { values } = parseArgs({ options: {
    "team-id": { type: "string" }, "project-id": { type: "string" }, environment: { type: "string" },
    apply: { type: "boolean" }, "dry-run": { type: "boolean" }, keys: { type: "string" },
  } })
  if (values.apply && values["dry-run"]) throw new Error()
  const binding = readBinding(undefined, values.environment)
  const { config, project } = binding
  const link = vercelLink(project, values["project-id"], values["team-id"])
  const existing = dopplerKeys(binding)
  const allowed = new Set(Array.from(readFileSync(".env.example", "utf8").matchAll(/^(?:# )?([A-Z][A-Z_0-9]*)=/gm), (m) => m[1]))
  const requested = values.keys?.split(",")
  // Pin the verified team/project in an isolated directory, outside the checkout.
  const cwd = mkdtempSync(join(tmpdir(), "env-import-"))
  try {
    mkdirSync(join(cwd, ".vercel"))
    writeFileSync(join(cwd, ".vercel/project.json"), JSON.stringify(link), { mode: 0o600 })
    const { envs } = JSON.parse(cli("vercel", ["env", "ls", config, "--format", "json", "--non-interactive"], { cwd }))
    const eligible = new Set()
    const reserved = new Set()
    for (const entry of envs) {
      const { key, target, type, gitBranch, configurationId } = entry
      if (!allowed.has(key) || /^(VERCEL_|DOPPLER_|SEED_|TURBO_|NX_|NODE_)/.test(key)) continue
      if (!Array.isArray(target) || !target.includes(config)) continue
      if (existing.has(key) || gitBranch || configurationId || !["plain", "encrypted"].includes(type)
          || eligible.has(key)) reserved.add(key)
      eligible.add(key)
    }
    for (const key of reserved) eligible.delete(key)
    if (requested?.some((key) => !eligible.has(key))) throw new Error()
    const names = requested ?? [...eligible].sort()
    console.log(`Vercel ${config} → Doppler ${config}. Eligible names:`, names.join(", ") || "(none)")
    if (!values.apply) return
    if (!requested?.length) throw new Error()
    const path = join(cwd, "source.env")
    cli("vercel", ["env", "pull", path, "--environment=" + config, "--yes", "--non-interactive"], { cwd })
    const source = parseEnv(readFileSync(path, "utf8"))
    const data = Object.fromEntries(names.map((name) => {
      if (!source[name]?.trim()) throw new Error()
      return [name, source[name]]
    }))
    const file = join(cwd, "import.json")
    writeFileSync(file, JSON.stringify(data), { mode: 0o600, flag: "wx" })
    const recheck = dopplerKeys(binding)
    if (names.some((name) => recheck.has(name))) throw new Error()
    cli("doppler", ["secrets", "upload", file, "-p", project, "-c", config])
    const after = dopplerKeys(binding)
    if (names.some((name) => !after.has(name))) throw new Error()
    console.log("Verified imported names:", names.length)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

try {
  migrate()
} catch {
  console.error("Import stopped. Check both provider bindings, environment, eligible keys and CLI access. See docs/DOPPLER_ENV_SETUP.md.")
  process.exitCode = 1
}
