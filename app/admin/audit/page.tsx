import Link from "next/link"
import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { checkCapability } from "@/lib/auth/capabilities"
import { AUDIT_ACTIONS, AUDIT_OUTCOMES, AUDIT_SUBJECTS, auditFilters, listAuditLogs } from "@/lib/admin/audit"
import { formatDashboardDate } from "@/lib/admin/dashboard-pure"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const filters = [
  ["resource", "Resource", AUDIT_SUBJECTS], ["action", "Action", AUDIT_ACTIONS], ["outcome", "Outcome", AUDIT_OUTCOMES],
] as const

export default async function AdminAuditPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const session = await getSession()
  if (!session?.user?.id) redirect("/login?callbackUrl=/admin/audit")
  if (!await checkCapability(session.user.id, "admin")) redirect("/admin")

  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string" && value) query.set(key, value)
  }
  const parsed = auditFilters(query)
  if (!parsed.success) return (
    <div className="space-y-4 p-6">
      <h1 className="text-2xl font-bold">Audit history</h1>
      <p role="alert">Check the filters and date range. Use record IDs for lookups.</p>
      <Link className="underline" href="/admin/audit">Clear filters</Link>
    </div>
  )
  const current = parsed.data
  const { logs, total, limit, offset } = await listAuditLogs(query)
  function url(changes: Record<string, string | number>) {
    const params = new URLSearchParams({ ...current, limit: String(limit), offset: "0" })
    for (const [name, value] of Object.entries(changes)) params.set(name, String(value))
    return `/admin/audit?${params}`
  }

  return (
    <div className="container mx-auto space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Audit history</h1>
          <p className="text-sm text-muted-foreground">Newest first. Dates include the whole day in UTC.</p>
        </div>
        <Button asChild variant="outline"><Link href="/admin">Dashboard</Link></Button>
      </header>
      <form method="get" action="/admin/audit" aria-label="Filter audit history"
        className="grid grid-cols-1 gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="limit" value={limit} />
        {filters.map(([name, label, options]) => (
          <label key={name} className="grid min-w-0 gap-2">{label}
            <select name={name} className="h-10 rounded-md border bg-background px-3" defaultValue={current[name] ?? ""}>
              <option value="">All</option>
              {options.map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
            </select>
          </label>
        ))}
        <label className="grid min-w-0 gap-2">Resource ID<Input name="id" maxLength={200} defaultValue={current.id} /></label>
        <label className="grid min-w-0 gap-2">Actor ID<Input name="actor" maxLength={200} defaultValue={current.actor} /></label>
        <label className="grid min-w-0 gap-2">From<Input name="from" type="date" defaultValue={current.from} /></label>
        <label className="grid min-w-0 gap-2">Through<Input name="through" type="date" defaultValue={current.through} /></label>
        <div className="flex flex-wrap items-end gap-2">
          <Button type="submit">Apply filters</Button>
          <Button asChild variant="outline"><Link href="/admin/audit">Clear</Link></Button>
        </div>
      </form>
      {logs.length ? (
        <>
          <p role="status" className="text-sm">Showing {offset + 1}–{offset + logs.length} of {total} events</p>
          <ol aria-label="Audit events" className="divide-y rounded-lg border text-sm">
            {logs.map(log => (
              <li key={log.id} className="grid items-center gap-2 p-4 [overflow-wrap:anywhere] sm:grid-cols-2 lg:grid-cols-[1.1fr_1fr_1.3fr_.6fr]">
                <div>
                  <time className="text-xs text-muted-foreground" dateTime={log.createdAt.toISOString()}>{formatDashboardDate(log.createdAt)}</time>
                  <p>{log.actorUserId ? (
                    <Link className="underline" href={url({ actor: log.actorUserId })}>{log.actor}</Link>
                  ) : log.actor}</p>
                </div>
                <div>
                  <span className="font-medium capitalize">{log.action}</span>
                  {log.operation && log.operation !== log.action && ` · ${log.operation.replaceAll("_", " ")}`}
                </div>
                <div>
                  <p>{log.entityType?.replaceAll("_", " ") ?? "Unknown record"}
                    {log.href && <Link className="ml-2 underline" href={log.href}>Open entry</Link>}
                  </p>
                  {log.entityId && <Link className="text-xs text-muted-foreground underline" href={url({ id: log.entityId })}>{log.entityId}</Link>}
                </div>
                <span className="capitalize">{log.outcome}</span>
              </li>
            ))}
          </ol>
        </>
      ) : <p role="status">{total ? "No more results on this page." : "No events match these filters."}</p>}
      <nav className="flex flex-wrap gap-2" aria-label="Audit pages">
        {offset > 0 && <Button asChild variant="outline"><Link href={url({ offset: Math.max(0, offset - limit) })}>Previous</Link></Button>}
        {offset + limit < total && <Button asChild variant="outline"><Link href={url({ offset: offset + limit })}>Next</Link></Button>}
      </nav>
    </div>
  )
}
