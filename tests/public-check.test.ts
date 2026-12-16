import { test, expect, describe } from "bun:test"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"

const script = join(import.meta.dir, "..", "scripts", "check-public.mjs")
const label = "private" + "-sample"
const id = ["TEST", "803"].join("-")

async function fixture(fn: (tools: {
  git: (...args: string[]) => void
  write: (name: string, content: string | Buffer) => void
  check: (...args: string[]) => number | null
}) => Promise<void> | void) {
  const cwd = mkdtempSync(join(tmpdir(), "publication-"))
  try {
    const env = {
      PATH: process.env.PATH, HOME: cwd, PUBLIC_CHECK_FILE: join(cwd, ".git", "rules.json"),
      GIT_CONFIG_NOSYSTEM: "1",
    }
    const git = (...args: string[]) => {
      execFileSync("git", ["-c", "user.name=Example", "-c", "user.email=sample@example.test", ...args], { cwd, env })
    }
    git("init", "-q")
    const write = (name: string, content: string | Buffer) => writeFileSync(join(cwd, name), content)
    write("package.json", JSON.stringify({ name: "synthetic" }))
    write(".git/rules.json", JSON.stringify([label]))
    write("LICENSE", "MIT © Example LLC. Uses Vercel, Neon, Resend and Better Auth.")
    git("add", ".")
    const check = (...args: string[]) => {
      const result = spawnSync("node", [script, ...args], { cwd, env, encoding: "utf8" })
      const output = result.stdout + result.stderr
      expect(output).not.toContain(label)
      expect(output).not.toContain(id)
      expect(output).not.toContain(cwd)
      return result.status
    }
    await fn({ git, write: (name, content) => {
      mkdirSync(join(cwd, name, ".."), { recursive: true })
      write(name, content)
    }, check })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

describe("publication checks", () => {
  test("checks the real index separately from the working copy and resolves explicit mode", () => fixture(({ git, write, check }) => {
    expect(check("--template")).toBe(0)
    write("notes.md", id)
    git("add", ".")
    write("notes.md", "safe")
    expect(check()).toBe(0)
    expect(check("--template")).toBe(1)
    git("add", ".")
    write("notes.md", ["/", "Users", "/", "example", "/", "src"].join(""))
    expect(check("--worktree")).toBe(1)
    expect(check("--template")).toBe(0)
    write("notes.md", "https:" + "//linear." + "app/team/issue/1")
    expect(check("--worktree")).toBe(1)
    write("notes.md", "safe")
    write("screenshots/demo.txt", "synthetic")
    expect(check("--worktree")).toBe(1)
  }))
  test("walks earlier trees and commit messages even if the tip is clean", () => fixture(({ git, write, check }) => {
    git("commit", "-qm", "Initial commit")
    expect(check("--ref", "HEAD")).toBe(0)
    git("commit", "--allow-empty", "-qm", label)
    expect(check("--ref", "HEAD")).toBe(1)
    write(label + ".txt", "ok")
    git("add", ".")
    expect(check()).toBe(1)
    git("commit", "-qm", "Add")
    git("rm", "-q", label + ".txt")
    git("commit", "-qm", "Remove")
    expect(check("--ref", "HEAD")).toBe(1)
    expect(check("--ref", "absent")).toBe(1)
  }))
  test("keeps asset metadata and rule values out of reports", () => fixture(async ({ git, write, check }) => {
    const data = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } })
      .withExif({ IFD0: { Artist: label } }).jpeg().toBuffer()
    write("photo.jpg", data)
    git("add", ".")
    expect(check()).toBe(1)
    write(".git/rules.json", "invalid")
    expect(check()).toBe(1)
  }))
})
