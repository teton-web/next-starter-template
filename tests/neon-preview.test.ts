import { test, expect } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { preview } from "../scripts/neon-preview.mjs"

test("database previews require explicit apply, expire and clean up by recorded identity", () => {
  const root = mkdtempSync(join(tmpdir(), "preview-test-"))
  const path = join(root, "receipt")
  const base = ["--project", "example", "--parent", "br-empty"]
  const args = [...base, "--apply"]
  const calls: string[][] = []
  const parent = { project_id: "example", id: "br-empty", name: "preview-empty", default: false }
  let live = {}
  const run = (command: string[]) => {
    calls.push(command)
    if (command[1] === "get") return command[2] === parent.id ? parent : live
    if (command[1] === "create") {
      expect(command).toContain("--schema-only")
      live = { ...parent, id: "br-child", parent_id: parent.id, name: command[command.indexOf("--name")+1],
        expires_at: command[command.indexOf("--expires-at")+1] }
      return { branch: live, connection_uris: ["synthetic"] }
    }
    return {}
  }
  try {
    expect(preview(base, run, path)).toContain("Dry run")
    expect(calls).toHaveLength(0)
    expect(preview(args, run, path)).not.toContain("synthetic")
    expect(readFileSync(path, "utf8")).not.toContain("synthetic")
    expect(() => preview(args, run, path)).toThrow()
    const saved = live
    for (const change of [{ default: true }, { protected: true }, { project_id: "different" },
      { name: "different" }, { parent_id: "br-other" }, { expires_at: null }]) {
      live = { ...saved, ...change }
      expect(() => preview([...args, "--cleanup"], run, path)).toThrow()
    }
    expect(calls.flat()).not.toContain("delete")
    live = saved
    expect(preview([...args, "--cleanup"], run, path)).toContain("Removed")
    expect(calls.at(-1)?.slice(0,3)).toEqual(["branches", "delete", "br-child"])
    expect(existsSync(path)).toBe(false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
