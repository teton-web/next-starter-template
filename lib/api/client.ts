export class RequestFailure extends Error {
  constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}, readonly conflict = false) {
    super(message)
  }
}

export async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch {
    throw new RequestFailure("Check your connection and try again.", 0)
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || body === null) {
    const status = response.status
    const message = status === 429 ? "Too many requests. Please wait and try again." :
      status === 401 ? "Sign in again to continue." :
      status === 403 ? "You don’t have permission for this action." :
      status >= 400 && status < 500 && typeof body?.error === "string" ? body.error :
      "We couldn’t complete the request. Try again."
    throw new RequestFailure(message, status, status < 500 ? body?.fields : undefined, body?.conflict === true)
  }
  return body
}

export function formFailure(error: unknown): RequestFailure {
  return error instanceof RequestFailure ? error : new RequestFailure("Please try again.", 0)
}
