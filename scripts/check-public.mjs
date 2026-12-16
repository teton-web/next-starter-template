import { execFileSync } from "node:child_process"
import { existsSync, lstatSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const artifact = /(^|\/)(?:\.DS_Store|\.env(?!\.example$)(?:\..*)?|\.vercel|\.wcp|\.idea|\.vscode|\.next|\.public-check\.local\.json|node_modules|screenshots|test-results|playwright-report|blob-report|public\/(?:media|uploads))(?:\/|$)/i
const privateLocation = /(?:^|[\s"'=(])(?:\/(?:Users|home)\/[^/\s]+\/|[A-Z]:[\\/]Users[\\/][^\\/\s]+[\\/]|https?:\/\/(?:[^/\s]+\.)?(?:linear\.app|notion\.(?:so|site|com))\/[^\s"']+)/i
const ticket = /\b(?!(?:SHA|UTF|ISO|RFC|HTTP|HMAC|WCAG)-)[A-Z]{2,8}-\d+\b/
const normalize = (s) => s.normalize("NFKC").toLowerCase()
const image = /\.(?:jpe?g|png|avif|webp|gif|tiff?)$/i

function git(args, input) {
  return execFileSync("git", args, { input, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 128 * 1024 ** 2 })
}

function records(args) {
  return git(args).toString().split("\0").filter(Boolean)
}

function readRules() {
  const file = process.env.PUBLIC_CHECK_FILE || ".public-check.local.json"
  if (!process.env.PUBLIC_CHECK_FILE && !existsSync(file)) return []
  const rules = JSON.parse(readFileSync(file, "utf8"))
  if (!Array.isArray(rules) || rules.some((s) => typeof s !== "string" || s.trim().length < 3)) {
    throw new Error("Invalid local rules")
  }
  return rules.map((s) => normalize(s.trim()))
}

function readObjects(ids, inspect) {
  if (!ids.length) return
  const data = git(["cat-file", "--batch"], ids.join("\n") + "\n")
  let offset = 0
  for (const id of ids) {
    const end = data.indexOf(10, offset)
    const [oid, type, length] = data.toString("ascii", offset, end).split(" ")
    if (oid !== id || type !== "blob" || !/^\d+$/.test(length)) throw new Error("Unreadable object")
    inspect(id, data.subarray(end + 1, end + 1 + Number(length)))
    offset = end + 2 + Number(length)
  }
}

export async function checkPublic(options) {
  const rules = readRules()
  const template = options.template || JSON.parse(readFileSync("package.json", "utf8")).name === "next-starter-template"
  const reasons = new Set()
  const assets = []
  const seen = new Set()

  function check(value, where) {
    const plain = value.replaceAll("\0", "")
    if (privateLocation.test(plain) || (template && ticket.test(plain))) reasons.add(where)
    if (rules.length) {
      const normalized = normalize(plain)
      if (rules.some((term) => normalized.includes(term))) reasons.add(where)
    }
  }

  function inspect(path, data) {
    if (image.test(path)) {
      assets.push(data)
    } else {
      check(data.toString("utf8"), "content")
    }
  }

  function pathCheck(path) {
    if (artifact.test(path)) reasons.add("workspace artifact")
    check(path, "file name")
  }

  function snapshot(ref) {
    const files = ref ? records(["ls-tree", "-rz", ref]) : records(["ls-files", "--stage", "-z"])
    const queue = new Map()
    for (const record of files) {
      const split = record.indexOf("\t")
      const [mode, field, last] = record.slice(0, split).split(" ")
      const path = record.slice(split + 1)
      pathCheck(path)
      if (!mode.startsWith("100") || (!ref && last !== "0")) {
        reasons.add("link, submodule or conflict")
        continue
      }
      const id = ref ? last : field
      const key = id + (image.test(path) ? ":image" : "")
      if (!seen.has(key)) {
        seen.add(key)
        queue.set(id, path)
      }
    }
    readObjects([...queue.keys()], (id, data) => inspect(queue.get(id), data))
  }

  if (options.ref) {
    const commit = git(["rev-parse", "--verify", "--end-of-options", options.ref + "^{commit}"]).toString().trim()
    const history = git(["rev-list", commit]).toString().trim().split("\n")
    const trees = new Set()
    for (const id of history) {
      const meta = git(["show", "-s", "--format=%T%x00%an%n%ae%n%cn%n%ce%n%B", id]).toString()
      const [tree, message] = meta.split("\0")
      check(message, "commit metadata")
      if (!trees.has(tree)) snapshot(tree)
      trees.add(tree)
    }
  } else {
    snapshot()
    if (options.worktree) {
      for (const path of records(["ls-files", "-c", "-o", "--exclude-standard", "-z"])) {
        if (!existsSync(path)) continue
        pathCheck(path)
        if (!lstatSync(path).isFile()) reasons.add("unsupported file")
        else inspect(path, readFileSync(path))
      }
    }
  }
  if (assets.length) {
    const { default: sharp } = await import("sharp")
    for (const data of assets) {
      const metadata = await sharp(data).metadata()
      for (const key of ["exif", "xmp", "iptc", "icc"]) {
        if (metadata[key]) check(metadata[key].toString(), "image metadata")
      }
      check(JSON.stringify(metadata.comments ?? []), "image metadata")
      // Encoders also put comments in uncompressed text chunks.
      check(data.toString("latin1"), "image metadata")
    }
  }
  return reasons
}

if (resolve(process.argv[1] || ".") === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: {
      ref: { type: "string" }, template: { type: "boolean" }, worktree: { type: "boolean" },
    } })
    if (values.ref === "" || (values.ref && values.worktree)) throw new Error("Choose a single mode")
    const reasons = await checkPublic(values)
    if (reasons.size) {
      console.error("Publication blocked. Review " + [...reasons].join(", ") + " locally.")
      process.exitCode = 1
    } else {
      console.log("Publication checks passed. Review visible content in images and attachments manually.")
    }
  } catch {
    console.error("Publication check could not complete. Check the Git target, file formats and local rules.")
    process.exitCode = 1
  }
}
