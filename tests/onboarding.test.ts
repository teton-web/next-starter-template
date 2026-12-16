import { expect, test } from "bun:test"
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { execFileSync, spawnSync } from "node:child_process"
import { parse } from "yaml"

const root = join(import.meta.dir, "..")
const read = (file: string) => readFileSync(file, "utf8")

test("a fresh product adopts one brief without changing the source or overwriting later edits", () => {
  if (JSON.parse(read(join(root, "package.json"))).name !== "next-starter-template") return
  const folder = mkdtempSync(join(tmpdir(), "onboard-"))
  const cwd = join(folder, "product")
  const url = "https://github.com/example/example"
  const tool = join(root, "scripts/onboard.mjs")
  const env = { HOME: folder, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1" }
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim()
  const run = (...args: string[]) => spawnSync("node", [tool, "--brief", "../brief.json", ...args], { cwd, env, encoding: "utf8" })
  const file = (name: string) => read(join(cwd, name))
  try {
    mkdirSync(cwd)
    for (const f of ["package.json", "AGENTS.md", "README.md", "SECURITY.md", ".env.example", "LICENSE", "doppler.yaml", "bun.lock"]) {
      cpSync(join(root, f), join(cwd, f))
    }
    const source = read(join(root, "docs/ONBOARDING.md"))
    writeFileSync(join(folder, "brief.json"), source.split("```json\n")[1].split("```")[0])
    git("init", "-q", "-b", "main")
    git("remote", "add", "origin", "https://github.com/teton-web/next-starter-template.git")
    expect(run().status).toBe(1)
    git("remote", "set-url", "origin", url + ".git")
    expect(run("--dry-run").status).toBe(0)
    expect(file("AGENTS.md")).toContain("first-run: starter-onboard")
    const result = run()
    expect(result.status, result.stderr).toBe(0)
    const pkg = JSON.parse(file("package.json"))
    expect(pkg.name).toBe("example")
    expect(pkg.repository.url).toBe("git+" + url + ".git")
    expect(pkg.bugs.url).toBe(url + "/issues")
    expect(pkg.scripts["doppler:setup"]).toContain("--project example ")
    expect(file("bun.lock")).toContain('"name": "example"')
    expect(parse(file("doppler.yaml")).setup).toEqual({ project: "example", config: "development" })
    expect(file("LICENSE")).toBe(read(join(root, "LICENSE")))
    expect(file("README.md")).toContain("MIT © Teton Web Ventures LLC")
    expect(file("README.md")).not.toContain("cd next-starter-template")
    expect(file("SECURITY.md")).toContain(url + "/security")
    expect(file("AGENTS.md")).not.toContain("first-run:")
    expect(file("AGENTS.md")).toContain("No external tracker required")
    expect(file("VISION.md")).toContain("Browse events")
    expect(git("rev-list", "--all", "--count")).toBe("0")
    writeFileSync(join(cwd, "README.md"), "Manual edit")
    expect(run().status).toBe(0)
    expect(file("README.md")).toBe("Manual edit")
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
