import Link from "next/link"
import { siteIdentity } from "@/lib/site-identity"

export function SiteFooter() {
  const { name, supportEmail } = siteIdentity()
  const year = new Date().getFullYear()

  return (
    <footer className="border-t bg-background">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p className="[overflow-wrap:anywhere]">
          © {year} {name}
        </p>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-4">
          <Link href="/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms
          </Link>
          {supportEmail && <a href={"mailto:" + supportEmail} className="hover:underline [overflow-wrap:anywhere]">{supportEmail}</a>}
          <Link href="/contact" className="hover:text-foreground">
            Contact
          </Link>
        </nav>
      </div>
    </footer>
  )
}
