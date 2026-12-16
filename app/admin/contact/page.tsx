import { pageNumber, PageLinks, PAGE_SIZE, type PageQuery } from "@/components/page-links"
import { readForPage } from "@/lib/db/read"
import { DeliveryStatus } from "@/components/admin/delivery-status"
import Link from "next/link"
import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { checkCapability } from "@/lib/auth/capabilities"
import { listContactInquiries } from "@/lib/admin/dashboard"
import { formatDashboardDate } from "@/lib/admin/dashboard-pure"
import { Button } from "@/components/ui/button"

export default async function AdminContactPage(query: PageQuery) {
  const session = await getSession()

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/contact")
  }

  const isAdmin = await checkCapability(session.user.id, "admin")
  if (!isAdmin) {
    redirect("/admin")
  }

  const page = await pageNumber(query)
  const rows = await readForPage(listContactInquiries(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE))
  const inquiries = rows.slice(0, PAGE_SIZE)

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Contact</h1>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">Back to dashboard</Link>
        </Button>
      </div>
      {inquiries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{page === 1 ? "No contact inquiries yet." : "No entries on this page."}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {inquiries.map((inquiry) => (
            <li key={inquiry.id} className="space-y-1 px-4 py-3">
              <p className="font-medium">
                {inquiry.name}{" "}
                <span className="font-normal text-muted-foreground">&lt;{inquiry.email}&gt;</span>
              </p>
              <p className="text-xs text-muted-foreground">{formatDashboardDate(inquiry.createdAt)}</p>
              <p className="whitespace-pre-wrap break-words text-sm">{inquiry.message}</p>
              <DeliveryStatus id={inquiry.id} kind="contact" initial={inquiry.deliveryState} />
            </li>
          ))}
        </ul>
      )}
      <PageLinks path="/admin/contact" page={page} more={rows.length > PAGE_SIZE} />
    </div>
  )
}
