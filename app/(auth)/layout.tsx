import Link from "next/link"
import type React from "react"
import { SiteBrand } from "@/components/site-brand"
import { noindexMetadata } from "@/lib/seo"

export const metadata = noindexMetadata()

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-muted/40 p-4">
      <Link href="/" className="max-w-full font-semibold"><SiteBrand /></Link>
      {children}
    </main>
  )
}
