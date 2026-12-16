import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawnSync } from "node:child_process"

const fixture = "opaque-synthetic-value"
const projectId = "prj_sample"
const orgId = "team_sample"
const cli = `#!/usr/bin/env node
const fs = require("node:fs")
const a = process.argv.slice(2)
const root = process.env.HOME
const project = process.env.SAMPLE_NAME
fs.appendFileSync(root + "/calls", a.slice(0, 2).join(" ") + "\\n")
function json(data) { console.log(JSON.stringify(data)) }
if(a[0]==="configure") console.log(project+"\\ndevelopment")
else if(a[0]==="api") json({id:"prj_sample",accountId:"team_sample",name:process.env.WRONG_REMOTE?"unrelated":project})
else if(a[1]==="ls") json({envs:[
  {key:"AUTH_SECRET", target:["preview"], type:"encrypted"},
  {key:"EMAIL_FROM", target:["preview"], type:"sensitive"},
  {key:"DATABASE_URL", target:["preview"], type:"encrypted"},
  {key:"CONTACT_TO_EMAIL", target:["production"], type:"encrypted"},
  {key:"SEED_ADMIN_EMAIL", target:["preview"], type:"plain"},
]})
else if(a[1]==="--only-names") {
  json(fs.existsSync(root+"/uploaded") ? {DATABASE_URL:{},AUTH_SECRET:{}} : {DATABASE_URL:{}})
}
else if(a[1]==="pull") fs.writeFileSync(a[2], 'AUTH_SECRET="${fixture}"\\nDATABASE_URL=ignored\\n')
else if(a[1]==="upload") {
  const data=JSON.parse(fs.readFileSync(a[2],"utf8"))
  if(data.AUTH_SECRET!=="${fixture}"||Object.keys(data).length!==1||a.at(-1)!=="preview") process.exit(2)
  if(process.env.FAIL_UPLOAD) { console.error("${fixture}");process.exit(3) }
  fs.writeFileSync(root+"/uploaded","yes")
}
else process.exit(4)`

function run(yaml: string, args: string[] = [], env: Record<string, string> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "provider-"))
  try {
    const temp = join(cwd, "tmp")
    mkdirSync(temp)
    const name = env.SAMPLE_NAME ?? "synthetic"
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ name }))
    writeFileSync(join(cwd, ".env.example"), "DATABASE_URL=\nAUTH_SECRET=\nEMAIL_FROM=\nCONTACT_TO_EMAIL=\nSEED_ADMIN_EMAIL=\n")
    writeFileSync(join(cwd, "doppler.yaml"), yaml)
    writeFileSync(join(cwd, "calls"), "")
    mkdirSync(join(cwd, ".vercel"))
    writeFileSync(join(cwd, ".vercel/project.json"), JSON.stringify({ orgId, projectId, projectName: name }))
    for (const tool of ["doppler", "vercel"]) writeFileSync(join(cwd, tool), cli, { mode: 0o700 })
    const result = spawnSync("node", [
      join(import.meta.dir, "..", "scripts/doppler-import-from-vercel.mjs"),
      "--environment", "preview", "--team-id", orgId, "--project-id", projectId, ...args,
    ], { cwd, env: { PATH: cwd + ":" + process.env.PATH, TMPDIR: temp, HOME: cwd, SAMPLE_NAME: name, ...env }, encoding: "utf8" })
    expect(readdirSync(temp)).toEqual([])
    const output = result.stdout + result.stderr
    expect(output).not.toContain(fixture)
    return { status: result.status, output, calls: readFileSync(join(cwd, "calls"), "utf8") }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

const valid = 'setup: {project: "synthetic", config: development}'
const apply = ["--apply", "--keys", "AUTH_SECRET"]
describe("provider binding", () => {
  test("dry run lists only eligible keys and never pulls values", () => {
    for (const name of ["synthetic", "next-starter-template"]) {
      const out = run(`setup:\n  config: development\n  project: '${name}'\n`, ["--dry-run"], { SAMPLE_NAME: name })
      expect(out.status).toBe(0)
      expect(out.output).toContain("AUTH_SECRET")
      expect(out.output).not.toMatch(/DATABASE_URL|EMAIL_FROM|CONTACT_TO_EMAIL|SEED_ADMIN_EMAIL/)
      expect(out.calls).not.toMatch(/pull|upload/)
    }
  }, 20_000)
  test("binding checks stop before an import on conflict or ambiguity", () => {
    for (const out of [
      run("setup: {project: other, config: development}", apply),
      run("setup:\n  project: synthetic\n  project: other\n  config: development", apply),
      run(valid, apply, { DOPPLER_PROJECT: "other" }),
      run(valid, apply, { VERCEL_ORG_ID: "team_wrong" }),
      run(valid, apply, { WRONG_REMOTE: "1" }),
      run(valid, ["--apply", "--keys", "DATABASE_URL"]),
      run(valid, ["--apply"]),
    ]) {
      expect(out.status).toBe(1)
      expect(out.calls).not.toMatch(/pull|upload/)
    }
  }, 20_000)
  test("explicit import verifies names, handles errors and cleans temporary files", () => {
    const ok = run(valid, apply)
    expect(ok.status).toBe(0)
    expect(ok.calls).toContain("secrets upload")
    expect(ok.output).toContain("Verified imported names: 1")
    const failed = run(valid, apply, { FAIL_UPLOAD: "1" })
    expect(failed.status).toBe(1)
    expect(failed.calls).toContain("secrets upload")
  }, 20_000)
})
