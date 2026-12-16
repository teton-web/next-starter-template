import type React from "react"
import type { Metadata, Viewport } from "next"
import { GeistSans as geistSans } from "geist/font/sans"
import { GeistMono as geistMono } from "geist/font/mono"
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { Providers } from "@/components/providers"
import { organizationJsonLd, websiteJsonLd, indexingMetadata, buildPageOpenGraph, buildPageAlternates } from "@/lib/seo"
import { stringifyForInlineScriptJson } from "@/lib/script-json"
import { getCanonicalSiteUrl, siteName as resolveSiteName } from "@/lib/site-visibility"
import "./globals.css"

const siteName = resolveSiteName()
const siteUrl = getCanonicalSiteUrl()

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteName,
    template: `%s · ${siteName}`,
  },
  description: "A Next.js starter template with authentication, database, and modern tooling.",
  ...indexingMetadata(),
  ...buildPageOpenGraph("/", siteName, "A Next.js starter template with authentication, database, and modern tooling."),
  ...buildPageAlternates("/"),
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192" },
      { url: "/icon-512.png", sizes: "512x512" },
      { url: "/icon-dark-32x32.png", media: "(prefers-color-scheme: dark)" },
      { url: "/icon-light-32x32.png", media: "(prefers-color-scheme: light)" },
    ],
    apple: "/apple-icon.png",
  },
  manifest: "/manifest",
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  colorScheme: "dark light",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: stringifyForInlineScriptJson(organizationJsonLd()) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: stringifyForInlineScriptJson(websiteJsonLd()) }}
        />
        <Providers>
          {children}
        </Providers>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
