type Environment = Record<string, string | undefined>

export type SiteIdentity = Readonly<{
  name: string
  description: string
  origin: string
  locale: string
  logo: string | null
  socialImage: string
  icon: string
  appleIcon: string
  supportEmail: string | null
}>

function httpOrigin(input?: string) {
  try {
    const url = new URL(input?.trim() || "")
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) return null
    return url.origin
  } catch {
    return null
  }
}

function locale(input?: string) {
  try {
    return Intl.getCanonicalLocales(input?.trim() || "en-US")[0] || "en-US"
  } catch {
    return "en-US"
  }
}

function localAsset(value?: string) {
  const path = value?.trim()
  if (!path || !/^\/(?:[\w-]+\/)*[\w.-]+\.(png|jpe?g|webp|avif|svg|ico)$/i.test(path)) return null
  return path
}

export function siteIdentity(env: Environment = process.env): SiteIdentity {
  const support = env.SITE_SUPPORT_EMAIL?.trim()
  return {
    name: env.NEXT_PUBLIC_SITE_NAME?.trim() || "My App",
    origin: httpOrigin(env.CANONICAL_SITE_URL) || httpOrigin(env.NEXT_PUBLIC_SITE_URL) || "http://localhost:3000",
    description: env.SITE_DESCRIPTION?.trim() || "A Next.js starter with authentication, a CMS, and a public site ready to customize.",
    locale: locale(env.SITE_LOCALE),
    logo: localAsset(env.SITE_LOGO_PATH),
    socialImage: localAsset(env.SITE_SOCIAL_IMAGE_PATH) || "/opengraph-image",
    icon: localAsset(env.SITE_ICON_PATH) || "/icon-192.png",
    appleIcon: localAsset(env.SITE_APPLE_ICON_PATH) || "/apple-icon.png",
    supportEmail: support && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(support) ? support : null,
  }
}
