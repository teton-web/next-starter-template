import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { resolve, relative, sep } from "node:path"
import { parseArgs } from "node:util"
import { stringify } from "yaml"
import { z } from "zod"

const line = z.string().trim().min(1).max(500).regex(/^[^\r\n<>]+$/)
const brief = z.object({
  name: line,
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  job: line,
  audience: line.optional(),
  outcomes: z.array(line).min(3).max(8),
  later: z.array(line).min(1),
  access: line,
  auth: line,
  brand: line.default("Calm, professional and accessible."),
  tracking: line.default("No external tracker required."),
  domain: z.hostname().optional(),
}).strict()

const starter = "next-starter-template"
const source = "https://github.com/teton-web/" + starter
const read = (file) => readFileSync(file, "utf8")
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()

function prepare() {
  const { values } = parseArgs({ options: { brief: { type: "string" }, "dry-run": { type: "boolean" } } })
  const agents = read("AGENTS.md")
  const pkg = JSON.parse(read("package.json"))
  if (!agents.includes("<!-- first-run: starter-onboard -->")) {
    if (!existsSync("VISION.md") || pkg.name === starter) throw new Error()
    console.log("Onboarding already completed. Existing product files were preserved.")
    return
  }

  if (!values.brief || !relative(process.cwd(), resolve(values.brief)).startsWith(".." + sep)) throw new Error()
  const input = brief.safeParse(JSON.parse(read(values.brief)))
  if (!input.success) {
    const fields = input.error.issues.map((i) => i.path[0] || "brief")
    console.error("Check these onboarding fields:", [...new Set(fields)].join(", "))
    throw new Error()
  }
  const b = input.data
  const remote = git("remote", "get-url", "origin").replace(/\.git$/, "")
  const url = remote.replace(/^git@github\.com:/, "https://github.com/")
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(url) || url === source ||
      !url.endsWith("/" + b.slug) || b.slug === starter || pkg.name !== starter) throw new Error()
  if (Number(git("rev-list", "--all", "--count")) > 1 ||
      [".vercel", ".wcp/issues", "VISION.md", ".env.local"].some((f) => existsSync(f))) throw new Error()
  if (git("diff", "--name-only").length || git("diff", "--cached", "--name-only").length) throw new Error()

  const templates = Array.from(agents.matchAll(/```markdown\n([\s\S]*?)\n```/g), (m) => m[1])
  if (templates.length !== 2) throw new Error()
  const slots = {
    "Product name": b.name,
    "product name": b.name,
    "one paragraph from Job": b.job,
    "from Job": b.audience ?? b.job,
    "or none": "None specified",
    outcome: b.outcomes.join("\n- "),
    "from Later / non-goals": b.later.join("\n- "),
    "rest of the backlog they named": b.later.join("\n- "),
    "one line or “match a calm professional marketing site”": b.brand,
    "tracking preference or “No external tracker required.”": b.tracking,
    "routes or jobs a user can complete when V1 is real": b.outcomes.join("\n- "),
    slug: b.slug,
    "one sentence": b.job,
    "public vs gated; auth extras; other product rules": b.access,
    "auth extras from onboard, or omit this bullet": b.auth,
  }
  const [vision, instructions] = templates.map((t) => t.replace("\n- …", "")
    .replace(/<([^<>\n]+)>/g, (match, key) => Object.hasOwn(slots, key) ? slots[key] : match) + "\n")
  const readme = read("README.md")
  const clone = readme.indexOf("### Clone path")
  const install = readme.indexOf("```bash", clone)
  const end = readme.indexOf("### This template", install)
  const auth = readme.indexOf("## Authentication", end)
  if (!(clone > 0 && install > clone && end > install && auth > end)) throw new Error()

  Object.assign(pkg, {
    name: b.slug, description: b.job, repository: { type: "git", url: "git+" + url + ".git" },
    bugs: { url: url + "/issues" }, homepage: b.domain ? "https://" + b.domain : url + "#readme",
  })
  delete pkg.author
  pkg.scripts["doppler:setup"] = pkg.scripts["doppler:setup"].replace(starter, b.slug)
  const files = {
    "package.json": JSON.stringify(pkg, null, 2) + "\n",
    "bun.lock": read("bun.lock").replace('"name": "' + starter + '"', '"name": "' + b.slug + '"'),
    "doppler.yaml": stringify({ setup: { project: b.slug, config: "development" } }),
    ".env.example": read(".env.example").replace("--project <slug>", "--project " + b.slug),
    "SECURITY.md": read("SECURITY.md").replaceAll(source, url),
    "VISION.md": vision,
    "README.md": "# " + b.name + "\n\n" + b.job + "\n\n" +
      "Based on [next-starter-template](" + source + ") (MIT © Teton Web Ventures LLC).\n\n" +
      readme.slice(readme.indexOf("## Features"), readme.indexOf("## Getting started")) +
      "## Getting started\n\n" + readme.slice(readme.indexOf("### Prerequisites"), clone) +
      readme.slice(install, end).replaceAll("<slug>", b.slug).replace("<product-repository-url>", url + ".git") +
      readme.slice(auth),
    "AGENTS.md": instructions,
  }
  if (values["dry-run"]) {
    console.log("Ready to write:", Object.keys(files).join(", "))
    return
  }
  // Write the completion marker last. Never edit Git history or configure a remote service.
  for (const [file, body] of Object.entries(files)) {
    writeFileSync(file, body, { flag: file === "VISION.md" ? "wx" : "w" })
  }
  console.log("Onboarding complete. Review product files before committing.")
}

try {
  prepare()
} catch {
  console.error("Onboarding stopped. Check the brief, fresh product origin, repository state and docs/ONBOARDING.md.")
  process.exitCode = 1
}
