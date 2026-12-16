import { readdirSync } from "node:fs"
import { step, syntheticEnv } from "./verification.mjs"

const args = process.argv.slice(2)
const files = readdirSync("tests")
  .filter((name) => name.endsWith(".test.ts") && (!args.length || args.some((part) => name.includes(part))))
  .sort().reverse()
if (!files.length) throw new Error("No matching test files.")

try {
  const env = syntheticEnv()
  for (const name of files) step(name, "bun", ["test", "tests/" + name], env)
  for (const seed of [37, 6241]) {
    step(`Shuffled suite with seed ${seed}`, "bun", ["test", "tests", "--randomize", "--seed", String(seed)], env)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
