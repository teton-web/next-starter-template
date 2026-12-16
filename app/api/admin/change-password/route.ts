import { z } from "zod"
import { jsonError, jsonOk, parseJson, requireUserId } from "@/lib/api/helpers"
import { errorResponse } from "@/lib/api/http-error"
import { changeCredential, newPasswordSchema } from "@/lib/auth/password-lifecycle"

const bodySchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: newPasswordSchema,
})

export async function POST(request: Request) {
  try {
    const userId = await requireUserId()
    if (userId instanceof Response) return userId
    const parsed = await parseJson(request, bodySchema)
    if (parsed instanceof Response) return parsed
    if (parsed.newPassword === parsed.currentPassword) {
      return jsonError("New password must be different from the current password", 400)
    }
    if (!await changeCredential(userId, parsed.currentPassword, parsed.newPassword)) {
      return jsonError("Unable to change password. Check your current password and try again.", 400)
    }
    return jsonOk({ success: true, message: "Password changed. Sign in again with your new password." })
  } catch (error) {
    return errorResponse(error)
  }
}
