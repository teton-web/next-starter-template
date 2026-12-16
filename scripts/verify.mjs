import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { sandbox, step, syntheticEnv, buildEnv } from "./verification.mjs"

let checkout
try {
  const env = syntheticEnv()
  const pkg = JSON.parse(readFileSync("package.json", "utf8"))
  const version = execFileSync("bun", ["--version"], { encoding: "utf8" }).trim()
  if (pkg.packageManager !== "bun@" + version || !process.versions.node.startsWith(pkg.engines.node.split(".")[0] + ".")) {
    throw new Error("Toolchain mismatch. See docs/TOOLCHAIN.md.")
  }
  const rules = process.env.PUBLIC_CHECK_FILE
  step("Publication check", "node", ["scripts/check-public.mjs", "--worktree"], {
    ...env, ...(rules ? { PUBLIC_CHECK_FILE: rules } : {}),
  })
  checkout = sandbox(env)
  for (const script of ["env:verify", "lint", "typecheck", "test", "build"]) {
    step(script, "bun", ["run", script], script === "build" ? buildEnv(env) : env, checkout.root)
  }
  console.log("\nVerification passed.")
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  checkout?.cleanup()
}
