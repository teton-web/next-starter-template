import { z } from "zod"
import { completeRecovery, newPasswordSchema } from "@/lib/auth/password-lifecycle"
import { resetPasswordTokenFromCtx } from "@/lib/auth/reset-password-token-pure"
import { operation } from "@/lib/operations"

const schema = z.object({ token: z.string().max(256).optional(), newPassword: newPasswordSchema })

export async function POST(request: Request) {
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success) {
    return Response.json({ code: "INVALID_REQUEST", error: "Use a password of 8 or more characters, up to 72 bytes.",
      message: "Use a password of 8 or more characters, up to 72 bytes." }, { status: 422 })
  }
  const token = resetPasswordTokenFromCtx({ body: input.data, query: { token: new URL(request.url).searchParams.get("token") } })
  const log = operation("database")
  try {
    if (token && token.length <= 256 && await completeRecovery(token, input.data.newPassword)) {
      return Response.json({ status: true })
    }
    const message = "This link is no longer valid. Request a new one."
    return Response.json({ code: "INVALID_TOKEN", error: message, message }, { status: 400 })
  } catch {
    const message = "Could not finish recovery. Please try again."
    return Response.json({ code: "UNAVAILABLE", error: message, message,
      correlationId: log.finish("failed", "unavailable") }, { status: 503 })
  }
}
