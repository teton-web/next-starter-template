"use client"

import { useRef, useState, type ReactNode } from "react"
import { signOut } from "@/lib/auth-client"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { SkipLink } from "@/components/skip-link"
import { Home, LogOut, Menu, X } from "lucide-react"
import Link from "next/link"

export function AdminShell({
  email, canAdmin, canModerate, galleriesEnabled, waitlistEnabled, children,
}: {
  email: string
  canAdmin: boolean
  canModerate: boolean
  galleriesEnabled: boolean
  waitlistEnabled: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const pathname = usePathname()
  const active = (href: string) => pathname === href ? "page" as const : undefined

  async function handleSignOut() {
    if (pending) return
    setPending(true)
    setFailed(false)
    try {
      const response = await signOut()
      if (response.error) throw new Error()
      window.location.replace("/login")
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return (
    <div className="min-h-screen bg-background [overflow-wrap:anywhere]">
      <SkipLink />
      <header className="border-b bg-card" onKeyDown={event => {
        if (open && event.key === "Escape") {
          setOpen(false)
          trigger.current?.focus()
        }
      }}>
        <div className="container mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/admin" className="font-semibold tracking-tight" onClick={() => setOpen(false)}>Dashboard</Link>
          <Button ref={trigger} className="md:hidden" variant="outline" aria-expanded={open} aria-controls="admin-menu"
            onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />} Menu</Button>
          <div id="admin-menu" className={`${open ? "flex" : "hidden"} w-full flex-wrap items-center justify-between gap-3 md:flex md:w-auto md:flex-1`}>
            <nav aria-label="Admin" onClick={event => {
              if (event.target instanceof Element && event.target.closest("a")) setOpen(false)
            }} className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm text-muted-foreground [&_a]:rounded-md [&_a]:px-2 [&_a]:py-2 [&_a:hover]:bg-muted [&_a:hover]:text-foreground [&_a[aria-current]]:bg-secondary [&_a[aria-current]]:font-medium [&_a[aria-current]]:text-foreground">
              {canModerate && <>
                <Link aria-current={active("/admin/content")} href="/admin/content">Content</Link>
                <Link aria-current={active("/admin/media")} href="/admin/media">Media</Link>
                {galleriesEnabled && <Link aria-current={active("/admin/media/gallery")} href="/admin/media/gallery">Galleries</Link>}
              </>}
              {canAdmin ? (
                <>
                  <Link aria-current={active("/admin/users")} href="/admin/users">Users</Link>
                  <Link aria-current={active("/admin/audit")} href="/admin/audit">Audit</Link>
                  <Link aria-current={active("/admin/features")} href="/admin/features">Features</Link>
                  <Link aria-current={active("/admin/contact")} href="/admin/contact">Contact</Link>
                  {waitlistEnabled && <Link aria-current={active("/admin/waitlist")} href="/admin/waitlist">Waitlist</Link>}
                </>
              ) : null}
              <Link aria-current={active("/admin/account")} href="/admin/account">Account</Link>
            </nav>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">{email}</span>
              <Button asChild variant="outline" size="sm"><Link href="/"><Home /> View site</Link></Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={handleSignOut}>
                <LogOut /> {pending ? "Signing out…" : "Sign out"}
              </Button>
              {failed && <p role="alert" className="text-sm text-destructive">Sign-out failed. Please retry.</p>}
            </div>
          </div>
        </div>
      </header>
      <main tabIndex={-1} id="main-content">{children}</main>
    </div>
  )
}
