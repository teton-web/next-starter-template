import { randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { pathToFileURL } from "node:url"

const branchId = /^br-[a-z0-9-]+$/
const previewName = /^preview-[a-f0-9]{24}$/

export function preview(args, invoke, receipt, now = Date.now()) {
  const { values } = parseArgs({ args, options: {
    project: { type: "string" }, parent: { type: "string" }, cleanup: { type: "boolean" },
    "dry-run": { type: "boolean" }, apply: { type: "boolean" },
  } })
  const { project, parent, apply, cleanup } = values
  if (values["dry-run"] && apply) throw new Error("Choose dry run or apply.")
  if (!/^[a-z][a-z0-9-]+$/.test(project ?? "") || !branchId.test(parent ?? "")) {
    throw new Error("Specify --project and --parent with the empty parent branch ID.")
  }
  const plan = cleanup ? "Remove only the recorded preview after checking its identity." :
    "Create an empty schema-only branch with a 24-hour expiry. No migration or seeding."
  if (!apply) return "Dry run. " + plan
  const call = (...command) => invoke(["branches", ...command, "--project-id", project, "-o", "json", "--no-analytics"])
  const inspect = (id) => {
    const response = call("get", id)
    return response.branch ?? response
  }
  function verify(live, name, id) {
    if (!previewName.test(name) || live.name !== name || live.id !== id || !branchId.test(id) ||
      live.parent_id !== parent || live.project_id !== project || id === parent ||
      live.default !== false || live.protected === true || !Number.isFinite(Date.parse(live.expires_at)) ||
      Date.parse(live.expires_at) > now + 25 * 3600_000) {
      throw new Error("Preview identity or expiry mismatch. Check the Neon console.")
    }
  }
  if (cleanup) {
    const record = JSON.parse(readFileSync(receipt, "utf8"))
    if (record.project !== project || record.parent !== parent || !branchId.test(record.id)) {
      throw new Error("The selected project or parent differs from the saved preview.")
    }
    verify(inspect(record.id), record.name, record.id)
    call("delete", record.id)
    unlinkSync(receipt)
    return "Removed the recorded preview."
  }
  if (existsSync(receipt)) throw new Error("A preview is already recorded. Check it before creating another.")
  const source = inspect(parent)
  if (source.id !== parent || source.project_id !== project || source.name !== "preview-empty" ||
      source.default !== false || source.protected) {
    throw new Error("Select a dedicated non-default preview-empty parent.")
  }
  const name = "preview-" + randomBytes(12).toString("hex")
  const expires = new Date(now + 24 * 3600_000).toISOString()
  const result = call("create", "--name", name, "--parent", parent, "--schema-only", "--expires-at", expires)
  const live = inspect(result.branch?.id ?? result.id ?? name)
  verify(live, name, live.id)
  writeFileSync(receipt, JSON.stringify({ project, parent, id: live.id, name }), { flag: "wx", mode: 0o600 })
  return `Created ${name}. Set the two preview URLs in the preview config and verify the target before migrating.`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const file = execFileSync("git", ["rev-parse", "--git-path", "preview-branch.json"], { encoding: "utf8" }).trim()
    console.log(preview(process.argv.slice(2), (args) => {
      try {
        return JSON.parse(execFileSync("neon", args, { encoding: "utf8", stdio: "pipe" }))
      } catch {
        throw new Error("Neon CLI did not confirm the operation. Inspect the console and expiry before retrying.")
      }
    }, file))
  } catch (error) {
    console.error(error instanceof Error && error.name === "Error" && !("stderr" in error)
      ? error.message : "Unable to complete preview operation. Check options and the local receipt.")
    process.exitCode = 1
  }
}
