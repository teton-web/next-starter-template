import { AccountLink } from "@/components/account-link"
import Link from "next/link"
import { SiteBrand } from "@/components/site-brand"

const primaryNav = [
  { href: "/", label: "Home" },
  { href: "/articles", label: "Articles" },
  { href: "/gallery", label: "Gallery", flag: "galleries" },
  { href: "/waitlist", label: "Waitlist", flag: "waitlist" },
  { href: "/contact", label: "Contact" },
] as const

export function SiteHeader({
  signedIn = false,
  waitlistEnabled = false,
  galleriesEnabled = false,
}: {
  signedIn?: boolean
  waitlistEnabled?: boolean
  galleriesEnabled?: boolean
}) {
  const nav = primaryNav.filter((item) => {
    if (!("flag" in item)) return true
    if (item.flag === "waitlist") return waitlistEnabled
    if (item.flag === "galleries") return galleriesEnabled
    return false
  })

  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <Link
          href="/"
          className="mr-auto inline-flex min-h-10 min-w-0 items-center text-lg font-semibold tracking-tight"
        >
          <SiteBrand />
        </Link>
        <nav
          aria-label="Primary"
          className="order-last flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:order-none sm:w-auto"
        >
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={
                item.href === "/"
                  ? "hidden h-9 items-center text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
                  : "inline-flex h-9 items-center text-muted-foreground transition-colors hover:text-foreground"
              }
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <AccountLink
          href={signedIn ? "/admin" : "/login"}
          className="inline-flex min-h-9 shrink-0 items-center rounded-md border border-input px-3 text-sm font-medium transition-colors hover:bg-accent"
        >
          {signedIn ? "Admin" : "Sign in"}
        </AccountLink>
      </div>
    </header>
  )
}
