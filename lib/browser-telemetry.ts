export function telemetryUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (!/^https?:$/.test(url.protocol) ||
        /^\/(?:admin|api|login|reset-password|forgot-password|site-gate|preview|pay|_next)(?:\/|$)/i.test(decodeURIComponent(url.pathname))) return null
    url.hash = ""
    url.search = ""
    return url.href
  } catch {
    return null
  }
}
