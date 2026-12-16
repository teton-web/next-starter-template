import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { parse } from "yaml"

export const environments = ["development", "preview", "production"]

export function cli(name, args, options = {}) {
  const result = spawnSync(name, args, {
    stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 60_000, ...options,
  })
  // Never relay provider diagnostics, as even unsuccessful commands can include values.
  if (result.status !== 0) throw new Error("Provider command did not complete.")
  return result.stdout.trim()
}

export function readBinding(project, config) {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"))
  const { setup } = parse(readFileSync("doppler.yaml", "utf8"))
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pkg.name) ||
      typeof setup?.project !== "string" || setup.project !== pkg.name ||
      setup.config !== "development" || !environments.includes(config)) throw new Error()
  const local = cli("doppler", ["configure", "get", "project", "config", "--plain", "--no-check-version"]).split(/\s+/)
  if (local.length !== 2 || local[0] !== pkg.name || local[1] !== setup.config) throw new Error()
  for (const value of [project, process.env.DOPPLER_PROJECT]) {
    if (value !== undefined && value !== pkg.name) throw new Error()
  }
  if (process.env.DOPPLER_CONFIG && process.env.DOPPLER_CONFIG !== config) throw new Error()
  return { project: pkg.name, config }
}

export function dopplerKeys({ project, config }) {
  const payload = JSON.parse(cli("doppler", ["secrets", "--only-names", "--json", "-p", project, "-c", config]))
  const names = Array.isArray(payload) ? payload : Object.keys(payload)
  if (!names.every((k) => typeof k === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))) throw new Error()
  return new Set(names)
}

export function vercelLink(project, expectedId, expectedTeam) {
  const { orgId, projectId, projectName } = JSON.parse(readFileSync(".vercel/project.json", "utf8"))
  if (!/^prj_[a-z0-9]+$/i.test(projectId) || !/^team_[a-z0-9]+$/i.test(orgId) ||
      projectId !== expectedId || orgId !== expectedTeam || (projectName && projectName !== project) ||
      (process.env.VERCEL_PROJECT_ID && process.env.VERCEL_PROJECT_ID !== expectedId) ||
      (process.env.VERCEL_ORG_ID && process.env.VERCEL_ORG_ID !== expectedTeam)) throw new Error()
  const remote = JSON.parse(cli("vercel", ["api", `/v9/projects/${projectId}?teamId=${orgId}`, "--raw"]))
  if (remote.id !== projectId || remote.accountId !== orgId || remote.name !== project) throw new Error()
  return { projectId, orgId, projectName: project }
}
