import { createHash } from "node:crypto"

function buildHeaders() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA
  const environment = process.env.VERCEL_ENV || "development"
  const result = [{
    key: "X-App-Environment",
    value: ["development", "preview", "production"].includes(environment) ? environment : "unknown",
  }]
  if (/^[a-f0-9]{40}$/.test(sha ?? "")) {
    result.push({ key: "X-App-Revision", value: createHash("sha256").update(sha).digest("hex").slice(0, 16) })
  }
  return result
}

const DOCUMENT_SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com https://*.vercel-scripts.com https://vercel.live",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.vercel.com https://*.vercel-scripts.com https://*.vercel-storage.com https://*.public.blob.vercel-storage.com",
      "font-src 'self' data:",
      "connect-src 'self' https://*.vercel-scripts.com https://vitals.vercel-insights.com https://vercel.live wss://*.vercel.live",
      "media-src 'self' blob: https://*.vercel-storage.com https://*.public.blob.vercel-storage.com",
      "frame-src 'self' https://vercel.live",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.stripe.com",
      "object-src 'none'",
    ].join("; "),
  },
]

const PRIVATE_UTILITY_ROBOT_HEADERS = [
  "/admin/:path*",
  "/api/:path*",
  "/login",
  "/forgot-password",
  "/reset-password",
].map((source) => ({
  source,
  headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
}))

function isPreviewNoindex(env = process.env) {
  return env.VERCEL_ENV?.trim().toLowerCase() === "preview"
    || env.SEARCH_INDEXING_ENABLED?.trim().toLowerCase() !== "true"
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["sharp", "pg"],
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.vercel-storage.com",
      },
    ],
  },
  async headers() {
    const headers = [
      {
        source: "/",
        headers: DOCUMENT_SECURITY_HEADERS,
      },
      {
        source: "/:path*",
        headers: DOCUMENT_SECURITY_HEADERS,
      },
      ...PRIVATE_UTILITY_ROBOT_HEADERS,
      { source: "/api/health", headers: buildHeaders() },
    ]

    if (isPreviewNoindex()) {
      headers.push({
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })
    }

    return headers
  },
}

export default nextConfig
