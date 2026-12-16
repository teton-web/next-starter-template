import { noindexMetadata } from "@/lib/seo"
import type React from "react"
import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { getUserCapabilities, hasCapability } from "@/lib/auth/capabilities"
import { isEnabled } from "@/lib/flags/resolve"
import { AdminShell } from "./admin-shell"

export const metadata = noindexMetadata()

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()
  if (!session?.user) redirect("/login?callbackUrl=/admin")
  const [caps, galleriesEnabled, waitlistEnabled] = await Promise.all([
    getUserCapabilities(session.user.id), isEnabled("galleries"), isEnabled("waitlist"),
  ])
  const changingPassword = session.user.mustChangePassword === true
  return (
    <AdminShell
      email={session.user.email}
      canAdmin={!changingPassword && hasCapability(caps, "admin")}
      canModerate={!changingPassword && hasCapability(caps, "moderate")}
      galleriesEnabled={galleriesEnabled}
      waitlistEnabled={waitlistEnabled}
    >
      {children}
    </AdminShell>
  )
}
