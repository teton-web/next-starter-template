import Link from "next/link"
import { redirect } from "next/navigation"
import { getSession } from "@/lib/auth"
import { checkCapability } from "@/lib/auth/capabilities"
import { loadFlagStatuses } from "@/lib/flags/list"
import { Button } from "@/components/ui/button"
import { readiness } from "@/lib/readiness"
import { FeaturesForm } from "./features-form"

export default async function AdminFeaturesPage() {
  const session = await getSession()

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/features")
  }

  const isAdmin = await checkCapability(session.user.id, "admin")
  if (!isAdmin) {
    redirect("/admin")
  }

  const flags = await loadFlagStatuses()
  const report = readiness(process.env)

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Features</h1>
          <p className="text-sm text-muted-foreground">
            Optional modules persist to the database. Platform flags stay on unless Doppler sets FEATURE_*=0.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">Back to dashboard</Link>
        </Button>
      </div>
      <section className="space-y-3" aria-labelledby="configuration">
        <h2 id="configuration" className="text-lg font-semibold">Service configuration</h2>
        <p className="text-sm text-muted-foreground">This checks settings only. Test connections before launch.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {report.checks.map((check) => (
            <div key={check.name} className="space-y-1 rounded-md border p-3 text-sm">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{check.name}</span>
                <span className="text-xs capitalize">{check.state}</span>
              </p>
              {check.next && <p className="text-muted-foreground">{check.next}</p>}
              <p className="break-all font-mono text-xs">{check.keys.join(", ")}</p>
            </div>
          ))}
        </div>
      </section>
      <FeaturesForm initialFlags={flags} />
    </div>
  )
}
