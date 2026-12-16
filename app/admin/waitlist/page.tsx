import { pageNumber, PageLinks, PAGE_SIZE, type PageQuery } from "@/components/page-links"
import { readForPage } from "@/lib/db/read"
import { DeliveryStatus } from "@/components/admin/delivery-status"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { checkCapability } from "@/lib/auth/capabilities"
import { listWaitlistEntries } from "@/lib/admin/dashboard"
import { formatDashboardDate } from "@/lib/admin/dashboard-pure"
import { Button } from "@/components/ui/button"

export default async function AdminWaitlistPage(query: PageQuery) {
  const session = await getSession()

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/waitlist")
  }

  const isAdmin = await checkCapability(session.user.id, "admin")
  if (!isAdmin) {
    redirect("/admin")
  }

  const page = await pageNumber(query)
  const rows = await readForPage(listWaitlistEntries(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE))
  const entries = rows.slice(0, PAGE_SIZE)

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Waitlist</h1>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">Back to dashboard</Link>
        </Button>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{page === 1 ? "No waitlist entries yet." : "No entries on this page."}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {entries.map((entry) => (
            <li key={entry.id} className="space-y-1 px-4 py-3">
              <p className="font-medium">
                {entry.name ? (
                  <>
                    {entry.name}{" "}
                    <span className="font-normal text-muted-foreground">&lt;{entry.email}&gt;</span>
                  </>
                ) : (
                  entry.email
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDashboardDate(entry.createdAt)}
                {entry.source ? ` · ${entry.source}` : ""}
              </p>
              <DeliveryStatus id={entry.id} kind="waitlist" initial={entry.deliveryState} />
            </li>
          ))}
        </ul>
      )}
      <PageLinks path="/admin/waitlist" page={page} more={rows.length > PAGE_SIZE} />
    </div>
  )
}
