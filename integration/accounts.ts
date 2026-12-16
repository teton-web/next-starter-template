import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { fixtureConnection } from "./fixture"
import { completeRecovery, changeCredential } from "@/lib/auth/password-lifecycle"
import { issueInvitation } from "@/lib/auth/invitation"
import { db } from "@/lib/db"

async function main() {
  const client = await fixtureConnection()
  const actor = (await client.query("select id from users where email=$1", [process.env.SEED_ADMIN_EMAIL])).rows[0].id
  const input = { name: "Sample editor", email: "editor-two@example.com", capabilities: ["moderate"] }
  const request = new Request("https://example.test/api/admin/users", { method: "POST" })
  const fail = async () => { throw new Error("Simulated delivery rejection") }
  const password = randomUUID()
  try {
    await assert.rejects(issueInvitation(input, actor, request, fail))
    assert.equal((await client.query("select id from users where email=$1", [input.email])).rowCount, 0)
    const invitation = await issueInvitation(input, actor, request)
    const id = invitation.id
    const token = new URL(invitation.setPasswordUrl!).searchParams.get("token")!
    const replace = { ...input, capabilities: ["admin"], replacePendingId: id }
    await assert.rejects(issueInvitation(replace, actor, request, fail))
    const linkCount = async () => (await client.query("select id from verifications where value=$1", [id])).rowCount
    assert.equal(await linkCount(), 1)
    // Roll back a completed nested transaction and verify the original link still works.
    await assert.rejects(db.transaction(async (tx) => {
      assert.equal(await completeRecovery(token, password, tx), true)
      throw new Error("Simulated commit failure")
    }), /Simulated commit failure/)
    assert.equal(await linkCount(), 1)
    await client.query("insert into verifications(id,identifier,value,expires_at) values($1,$2,$3,now()+interval '5 minutes')",
      [randomUUID(), "magic-link:" + randomUUID(), JSON.stringify({ type: "magic-link", email: input.email })])
    const results = await Promise.all([completeRecovery(token, password), completeRecovery(token, password)])
    assert.equal(results.filter(Boolean).length, 1)
    assert.equal(await completeRecovery(token, password), false)
    assert.equal(await linkCount(), 0)
    assert.equal((await client.query("select id from verifications where identifier like 'magic-link:%'")).rowCount, 0)
    await assert.rejects(issueInvitation(replace, actor, request))
    const another = randomUUID()
    const recovery = "reset-password:" + another
    await client.query("insert into verifications(id,identifier,value,expires_at) values($1,$2,$3,now()-interval '1 second')",
      [randomUUID(), recovery, id])
    assert.equal(await completeRecovery(another, password), false)
    await client.query("update verifications set expires_at=now()+interval '1 hour' where value=$1", [id])
    assert.equal(await changeCredential(id, password, randomUUID()), true)
    assert.equal(await linkCount(), 0)
    await client.query("update users set deleted_at=now(), capabilities='[]' where id=$1", [id])
    await assert.rejects(issueInvitation(input, actor, request, fail))
    assert.equal((await client.query("select id from users where id=$1 and deleted_at is not null", [id])).rowCount, 1)
    const reinstated = await issueInvitation(input, actor, request)
    const renewed = await issueInvitation(replace, actor, request)
    assert.equal(renewed.id, id)
    assert.deepEqual(renewed.capabilities, input.capabilities)
    assert.equal(await completeRecovery(new URL(reinstated.setPasswordUrl!).searchParams.get("token")!, password), false)
    assert.equal(await completeRecovery(new URL(renewed.setPasswordUrl!).searchParams.get("token")!, password), true)
    const log = await client.query("select metadata from audit_logs where entity_id=$1 and action='invite'", [id])
    assert.equal(log.rowCount, 3)
    assert.doesNotMatch(JSON.stringify(log.rows), /example.com|password|token|https:/i)
    console.log("Invite failure, role preservation, recovery rollback, expiry and concurrent completion passed.")
  } finally {
    await client.query("delete from users where email=$1", [input.email])
    await client.end()
  }
}

void main()
