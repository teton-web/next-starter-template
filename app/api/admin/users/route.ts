import { desc } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import {
  jsonOk,
  parseJson,
  requireCapabilityResponse,
  requireUserId,
} from "@/lib/api/helpers"
import { errorResponse, HttpError } from "@/lib/api/http-error"
import { sanitizeCapabilities } from "@/lib/auth/capabilities"
import { GENERIC_INVITE_ERROR } from "@/lib/auth/admin-users-pure"
import { issueInvitation } from "@/lib/auth/invitation"
import { isResendConfigured, sendWelcomeEmail } from "@/lib/auth"
import {
  checkRateLimit,
  clientKey,
  tooManyRequestsResponse,
} from "@/lib/services/rate-limit"

const createSchema = z.object({
  email: z.string().trim().email().max(320),
  name: z.string().trim().min(1).max(120),
  capabilities: z.array(z.string()),
  replacePendingId: z.string().min(1).optional(),
})

async function requireAdmin() {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId
  const allowed = await requireCapabilityResponse(userId, "admin")
  if (allowed instanceof Response) return allowed
  return userId
}

function listUserRow(row: typeof users.$inferSelect) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    capabilities: sanitizeCapabilities(row.capabilities),
    createdAt: row.createdAt,
    disabled: Boolean(row.deletedAt),
    pendingSetup: row.mustChangePassword,
  }
}

export async function GET() {
  try {
    const auth = await requireAdmin()
    if (auth instanceof Response) return auth

    const rows = await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt))

    return jsonOk({ users: rows.map(listUserRow) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actorUserId = await requireAdmin()
    if (actorUserId instanceof Response) return actorUserId

    const limited = await checkRateLimit({
      key: `admin-users-invite:${actorUserId}:${clientKey(request)}`,
      max: 10,
      windowMs: 60_000,
    })
    if (!limited.allowed) {
      return tooManyRequestsResponse(limited.retryAfterMs)
    }

    const parsed = await parseJson(request, createSchema)
    if (parsed instanceof Response) return parsed

    try {
      const invitation = await issueInvitation(parsed, actorUserId, request,
        isResendConfigured() ? sendWelcomeEmail : undefined)
      return jsonOk(invitation, 201)
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(400, GENERIC_INVITE_ERROR)
    }
  } catch (error) {
    return errorResponse(error)
  }
}
