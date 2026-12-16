import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { copyFileSync, appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "pg"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { drizzle } from "drizzle-orm/node-postgres"
import { sampleImages } from "./performance-fixtures.mjs"
import { sandbox, step, syntheticEnv, buildEnv } from "./verification.mjs"

const host = "127.0.0.1"
const random = () => randomBytes(24).toString("hex")

async function unusedPort() {
  const server = createServer()
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, host, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function rehearse(client, cwd, env, temporary) {
  const journal = JSON.parse(readFileSync(join(cwd, "drizzle/meta/_journal.json"), "utf8"))
  const apply = () => step("Apply versioned migrations", "bunx", ["--no-install", "drizzle-kit", "migrate"], env, cwd)
  const seed = () => step("Seed locally", "bun", ["scripts/seed-admin.ts"], { ...env, NODE_ENV: "test" }, cwd)
  const migrations = async () => (await client.query("select hash, created_at from drizzle.__drizzle_migrations order by id")).rows
  const account = async () => (await client.query(
    "select row_to_json(u) as member, row_to_json(a) as credential from users u join accounts a on a.user_id=u.id",
  )).rows
  // Upgrade a populated pre-snapshot database as well as exercising the blank chain.
  const legacy = join(temporary, "legacy")
  const prefix = journal.entries.filter(entry => entry.idx < 13)
  mkdirSync(join(legacy, "meta"), { recursive: true })
  writeFileSync(join(legacy, "meta/_journal.json"), JSON.stringify({ ...journal, entries: prefix }))
  for (const row of prefix) copyFileSync(join(cwd, "drizzle", row.tag + ".sql"), join(legacy, row.tag + ".sql"))
  await migrate(drizzle(client), { migrationsFolder: legacy })
  await client.query(`insert into cms_entries(id,locale_id,entry_type,title,slug,route_path,status,publish_at)
    select 'legacy-' || v.slug, locales.id, 'page', v.slug, v.slug, '/' || v.slug, v.state::cms_entry_status, v.at
    from locales cross join (values ('visible','published',null::timestamptz),('private','draft',null),
    ('future','published',now()+interval '3 days')) v(slug,state,at) where locales.is_default`)
  apply()
  assert.deepEqual((await client.query("select slug from cms_publications")).rows, [{ slug: "visible" }])
  assert.equal((await client.query("select count(*)::int as n from cms_entries where status='draft'")).rows[0].n, 2)
  await client.query("delete from cms_entries where id like 'legacy-%'")
  const first = await migrations()
  assert.equal(first.length, journal.entries.length, "Every migration must apply")
  seed()
  const inserted = await account()
  assert.equal(inserted.length, 1)
  assert.equal(inserted[0].member.must_change_password, false)
  // Verify rollback of a deliberately failed migration without editing any released SQL.
  const probe = join(temporary, "probe")
  mkdirSync(join(probe, "meta"), { recursive: true })
  const entry = { ...journal.entries.at(-1), idx: 0, tag: "probe", when: journal.entries.at(-1).when + 1 }
  writeFileSync(join(probe, "meta/_journal.json"), JSON.stringify({ ...journal, entries: [entry] }))
  writeFileSync(join(probe, "probe.sql"), "CREATE TABLE rollback_probe (id int);\n--> statement-breakpoint\nSELECT 1/0;")
  await assert.rejects(migrate(drizzle(client), { migrationsFolder: probe }), (err) => err.cause?.code === "22012")
  assert.equal((await client.query("select to_regclass('public.rollback_probe') as rel")).rows[0].rel, null)
  apply()
  assert.deepEqual(await migrations(), first)
  await client.query("update users set deleted_at=now(), capabilities='[]', email_verified=false, must_change_password=true")
  const disabled = await account()
  seed()
  assert.ok(JSON.stringify(await account()) === JSON.stringify(disabled), "Re-running seed changed an existing account")
  await client.query("update users set deleted_at=null, capabilities='[\"admin\"]', email_verified=true, must_change_password=false")
  console.log(`Verified ${first.length} migrations, rollback, repeat run and bootstrap preservation.`)
}

async function main() {
  const inherited = Object.keys(process.env).filter((key) =>
    /^(?:DATABASE_URL.*|NEON_DATABASE_URL.*|PGHOST.*|PGDATABASE|PGPORT|PGSERVICE.*|PLAYWRIGHT_BASE_URL|BASE_URL|PORT|AUTH_URL|NEXT_PUBLIC_SITE_URL)$/.test(key) && process.env[key])
  if (inherited.length || process.argv.length !== 2) {
    throw new Error("Remove database and browser overrides before running this disposable check. No arguments accepted.")
  }
  const env = syntheticEnv()
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "site-pg-")))
  const data = join(temporary, "pgdata")
  const pw = join(temporary, "password")
  const password = random()
  let running = false
  let copy, client
  try {
    const port = await unusedPort()
    writeFileSync(pw, password + "\n", { mode: 0o600 })
    step("Initialize private PostgreSQL", "initdb", [
      "--no-locale", "-E", "UTF8", "--auth-local=trust", "--auth-host=scram-sha-256",
      "-D", data, "-U", "tester", "--pwfile=" + pw,
    ], env)
    rmSync(pw)
    appendFileSync(join(data, "postgresql.conf"), `\nlisten_addresses='${host}'\nunix_socket_directories=''\nport=${port}\n`)
    step("Start private PostgreSQL", "pg_ctl", ["-D", data, "-l", join(temporary, "server.log"), "-w", "start"], env)
    running = true
    env.DATABASE_URL = env.DATABASE_URL_UNPOOLED = `postgresql://tester:${password}@${host}:${port}/postgres`
    client = new Client({ connectionString: env.DATABASE_URL })
    await client.connect()
    const { rows: [identity] } = await client.query(
      "select current_setting('data_directory') as path, current_database() as name, inet_server_port() as port",
    )
    assert.deepEqual(identity, { path: data, name: "postgres", port })
    env.PORT = String(await unusedPort())
    env.VERCEL_GIT_COMMIT_SHA = "ab".repeat(20)
    env.NEXT_PUBLIC_SITE_URL = env.AUTH_URL = `http://${host}:${env.PORT}`
    env.SEED_ADMIN_EMAIL = "editor@example.com"
    env.SEED_ADMIN_PASSWORD = random()
    env.SEED_ADMIN_MUST_CHANGE_PASSWORD = "false"
    env.DISPOSABLE_TEST_DIR = data
    copy = sandbox(env)
    await rehearse(client, copy.root, env, temporary)
    await client.end()
    client = undefined
    step("Mail lifecycle with fake transport", "bun", ["integration/mail.ts"], env, copy.root)
    step("Account lifecycle and rollback", "bun", ["integration/accounts.ts"], env, copy.root)
    step("Media transactions and reconciliation", "bun", ["integration/media.ts"], env, copy.root)
    step("Read-only retention thresholds", "bun", ["integration/retention.ts"], env, copy.root)
    if (process.env.E2E_CAPTURE === "1") {
      env.E2E_SCREENSHOTS = mkdtempSync(join(tmpdir(), "site-screens-"))
      console.log("Local screenshots", env.E2E_SCREENSHOTS)
    }
    const suites = {
      core: { CRON_SECRET: random() },
      indexed: {
        VERCEL_ENV: "production", CANONICAL_SITE_URL: "https://example.test", SEARCH_INDEXING_ENABLED: "true",
        INDEXABLE_HOSTS: "127.0.0.1,localhost,example.test", NEXT_PUBLIC_SITE_NAME: "Example Press",
        SITE_DESCRIPTION: "Notes on design & technology.", SITE_LOCALE: "en-GB",
        SITE_LOGO_PATH: "/icon.svg", SITE_ICON_PATH: "/icon-light-32x32.png",
        SITE_APPLE_ICON_PATH: "/icon-192.png", SITE_SOCIAL_IMAGE_PATH: "/icon-512.png",
        SITE_SUPPORT_EMAIL: "support@example.com", FEATURE_ANALYTICS: "0", BLOB_READ_WRITE_TOKEN: "synthetic",
      },
      preview: {
        VERCEL_ENV: "preview", PREVIEW_DATABASE_HOST: host, SITE_GATE_PASSWORD: random(),
        CANONICAL_SITE_URL: "https://example.test", SEARCH_INDEXING_ENABLED: "true",
        RESEND_API_KEY: "synthetic", EMAIL_FROM: "notifications@example.com",
      },
    }
    const selection = process.env.E2E_SUITE
    if (selection && !Object.hasOwn(suites, selection)) throw new Error("Unknown test suite.")
    for (const [profile, overrides] of Object.entries(suites)) {
      if (selection && profile !== selection) continue
      const settings = { ...env, ...overrides, E2E_PROFILE: profile }
      const spec = process.env.E2E_SPEC
      if (profile === "core" && (!spec || spec === "performance")) await sampleImages(copy.root)
      step("Build for disposable " + profile + " checks", "bun", ["run", "build"], buildEnv(settings), copy.root)
      if (spec && !/^[a-z-]+$/.test(spec)) throw new Error("Supply one spec name without its extension.")
      step("Run Playwright " + profile, "bunx", ["--no-install", "playwright", "test",
        ...(spec ? ["e2e/" + spec + ".spec.ts"] : [])], settings, copy.root)
    }
  } finally {
    if (client) await client.end().catch(() => {})
    copy?.cleanup()
    const stopped = spawnSync("pg_ctl", ["-D", data, "-w", "-m", "fast", "stop"], { env })
    if (running && stopped.status !== 0) throw new Error(`Could not stop private database at ${data}. Stop it before removal.`)
    rmSync(temporary, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[database]"))
  process.exitCode = 1
})
