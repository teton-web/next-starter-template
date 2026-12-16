import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { fixtureConnection } from "./fixture"

async function main() {
  const db = await fixtureConnection()
  try {
    const run = () => {
      const result = execFileSync("bun", ["scripts/retention.ts"], { encoding: "utf8" })
      assert.doesNotMatch(result, /fixture-history|example\.com|private/)
      const report = JSON.parse(result)
      assert.ok(report.readOnly)
      return Object.fromEntries(report.review.map((r: { category: string; candidates: number }) => [r.category, r.candidates]))
    }
    const before = run()
    await db.query(`
      insert into audit_logs(id,action,metadata,created_at) values('fixture-history','update','{"body":"private"}',now() - interval '91 days');
      insert into verifications(id,identifier,value,expires_at) values('retention-1','private','private',now() - interval '8 days'),
        ('retention-2','private','private',now() - interval '6 days');
      insert into sessions(id,token,user_id,expires_at) select 'retention-1','private',id,now()-interval '9 days' from users limit 1;
      insert into rate_limit_buckets(key,reset_at) values('retention-1',now() - interval '25 hours');
      insert into mail_deliveries(id,kind,state,updated_at,provider_id)
        values ('retention-1','contact','delivered',now()-interval '31 days','retention-1'),
          ('retention-2','contact','pending',now()-interval '31 days','retention-2');
      insert into mail_events(id,provider_id,type,received_at)
        values ('retention-1','retention-1','delivered',now()-interval '31 days'),
          ('retention-2','retention-2','delivered',now()-interval '31 days'),
          ('retention-3','retention-3','bounced',now()-interval '31 days');
    `)
    const after = run()
    assert.equal(Object.keys(after).length, 6)
    for (const category of Object.keys(after)) assert.equal(after[category], before[category] + 1)
    assert.deepEqual(run(), after)
    assert.throws(() => execFileSync("bun", ["scripts/retention.ts", "--apply"], { stdio: "ignore" }))
    assert.equal((await db.query("select count(*)::int as n from mail_events where id like 'retention-%'")).rows[0].n, 3)
    console.log("Verified six retention thresholds, repeatable counts and a read-only CLI.")
  } finally {
    await db.query(`
      delete from audit_logs where id = 'fixture-history';
      delete from verifications where id like 'retention-%';
      delete from sessions where id like 'retention-%';
      delete from rate_limit_buckets where key like 'retention-%';
      delete from mail_events where id like 'retention-%';
      delete from mail_deliveries where id like 'retention-%'
    `)
    await db.end()
  }
}

main().catch(() => {
  console.error("Retention report verification failed.")
  process.exitCode = 1
})
