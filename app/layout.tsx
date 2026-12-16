import type React from "react"
import type { Metadata, Viewport } from "next"
import { GeistSans as geistSans } from "geist/font/sans"
import { GeistMono as geistMono } from "geist/font/mono"
import { Providers } from "@/components/providers"
import { siteIdentity } from "@/lib/site-identity"
import "./globals.css"

const site = siteIdentity()

export const metadata: Metadata = {
  metadataBase: new URL(site.origin),
  title: { default: site.name, template: `%s · ${site.name}` },
  description: site.description,
  icons: { icon: site.icon, apple: site.appleIcon },
  manifest: "/manifest.webmanifest",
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
    <html lang={site.locale} suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased">
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  )
}
