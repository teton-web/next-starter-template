"use client"

import useSWR from "swr"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { CmsRevisionList, type CmsRevisionListItem } from "@/components/admin/cms-revision-list"
import { useUnsavedChanges } from "@/components/admin/use-unsaved-changes"
import { formFailure, requestJson, type RequestFailure } from "@/lib/api/client"
import { cmsPreviewPath } from "@/lib/cms/preview-pure"
import { routeForEntry } from "@/lib/cms/slugs"
import { HeroPicker } from "@/components/admin/hero-picker"
import type { HeroMediaOption } from "@/lib/cms/hero-media-pure"
import { dailyPublishWindow, localTimeChoices, utcToDatetimeLocalValue } from "@/lib/cms/scheduled-publish-pure"

type Entry = {
  id: string
  entryType: "page" | "article"
  title: string
  slug: string
  excerpt: string | null
  body: string
  status: "draft" | "in_review" | "published"
  heroMediaId: string | null
  routePath: string
  publishAt: string | null
  version: number
  redirectPrevious: boolean
}

type EditorData = {
  entry: Entry
  publication: { routePath: string; version: number; withdrawnAt: string | null } | null
  scheduledPublishEnabled: boolean
  revisions: CmsRevisionListItem[]
  heroMedia: HeroMediaOption | null
}

type Action = "draft" | "in_review" | "published" | "withdraw" | "schedule" | "delete"

export default function EditCmsEntryPage() {
  const params = useParams<{ id: string }>()
  return <Editor key={params.id} id={params.id} />
}

function Editor({ id }: { id: string }) {
  const router = useRouter()
  const endpoint = `/api/admin/cms/${id}`
  const { data, error, mutate } = useSWR<EditorData>(endpoint, requestJson, { shouldRetryOnError: false })
  const [selectedHero, setSelectedHero] = useState<HeroMediaOption | null>(null)
  const [draft, setDraft] = useState<Entry | null>(null)
  const [schedule, setSchedule] = useState<{ local: string; instant: string } | null>(null)
  const [redirect, setRedirect] = useState<boolean | null>(null)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [failure, setFailure] = useState<RequestFailure | null>(null)
  const entry = draft ?? data?.entry
  const dirty = !!draft || !!schedule || redirect !== null
  useUnsavedChanges(dirty)
  const previous = data?.publication
  const live = previous && !previous.withdrawnAt
  const path = entry ? routeForEntry(entry.entryType, entry.slug) : ""
  const renamed = previous && path !== previous.routePath
  const redirectPrevious = redirect ?? (entry?.publishAt ? entry.redirectPrevious : true)
  const local = schedule?.local ?? utcToDatetimeLocalValue(entry?.publishAt)
  const instant = schedule?.instant ?? entry?.publishAt
  const choices = localTimeChoices(local)
  const scheduledPublishEnabled = data?.scheduledPublishEnabled
  const conflict = failure?.conflict || (draft && data && draft.version !== data.entry.version)

  function change(patch: Partial<Entry>) {
    if (!entry) return
    setDraft({ ...entry, ...patch })
    setMessage("")
  }

  async function refresh(text: string) {
    setDraft(null)
    setSchedule(null)
    setRedirect(null)
    setFailure(null)
    setMessage(text)
    await mutate()
  }

  async function save(action: Action) {
    if (!entry || pending) return
    if (action === "delete" && !window.confirm("Permanently delete this draft, its revisions and old addresses?")) return
    if (action === "withdraw" && !window.confirm("Remove the live page and its redirects from public view?")) return
    setPending(true)
    setMessage("")
    setFailure(null)
    try {
      if (action === "delete") {
        await requestJson(endpoint + "?version=" + entry.version, { method: "DELETE" })
        router.push("/admin/content")
        return
      }
      const status = action === "withdraw" ? "draft" : action === "schedule" ? "published" : action
      const saved = await requestJson<{ status: string }>(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: entry.version, title: entry.title, slug: entry.slug, excerpt: entry.excerpt,
          body: entry.body, heroMediaId: entry.heroMediaId, status, redirectPrevious,
          publishAt: action === "schedule" ? instant : null, unpublish: action === "withdraw",
        }),
      })
      await refresh(action === "schedule" ? "Scheduled." : action === "withdraw" ? "Unpublished." : `Saved (${saved.status})`)
    } catch (err) {
      const next = formFailure(err)
      setFailure(next)
      const key = Object.keys(next.fields)[0]
      if (key) requestAnimationFrame(() => document.getElementById("cms-" + key)?.focus())
    } finally {
      setPending(false)
    }
  }

  if (!entry || !data) return error ? (
    <div role="alert" className="p-8">Couldn’t load the entry. <Button onClick={() => void mutate()}>Retry</Button></div>
  ) : <div role="status" className="p-8">Loading…</div>

  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-6 px-4 py-8 [overflow-wrap:anywhere]">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Edit {entry.routePath}</h1>
        <p className="text-sm">
          {live ? <a className="underline" href={previous.routePath} target="_blank" rel="noreferrer">Live at {previous.routePath}</a> : "Offline"}
          {" · "}{entry.status === "published" ? "No pending edits" : entry.status === "in_review" ? "In review" : "Draft"}
          {dirty ? " · Unsaved changes" : ""}
        </p>
        {entry.publishAt && <p className="text-sm">Scheduled for the first run after {new Date(entry.publishAt).toUTCString()}.
          {" "}{scheduledPublishEnabled ? "Saving a draft, restoring or requesting review cancels this schedule." : "Scheduling is paused."}</p>}
      </div>
      {error && <p role="alert">Refresh failed. Showing the last saved copy. <Button onClick={() => void mutate()}>Retry</Button></p>}
      <fieldset aria-busy={pending} disabled={pending} className="min-w-0 space-y-4">
        <legend className="sr-only">Edit working copy</legend>
        <div className="space-y-2">
          <Label htmlFor="cms-title">Title</Label>
          <Input id="cms-title" value={entry.title} required maxLength={200}
            aria-invalid={!!failure?.fields.title} aria-describedby={failure?.fields.title ? "title-error" : undefined}
            onChange={(e) => change({ title: e.target.value })} />
          {failure?.fields.title && <p id="title-error">{failure.fields.title}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="cms-slug">Slug</Label>
          <Input id="cms-slug" value={entry.slug} maxLength={96}
            aria-invalid={!!failure?.fields.slug} aria-describedby={failure?.fields.slug ? "slug-error" : undefined}
            onChange={(e) => change({ slug: e.target.value })} />
          {failure?.fields.slug && <p id="slug-error">{failure.fields.slug}</p>}
          {renamed && <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={redirectPrevious} className="mt-1"
              onChange={(e) => { change({}); setRedirect(e.target.checked) }} />
            Permanently redirect {previous.routePath} to {path} when published
          </label>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="cms-excerpt">Excerpt</Label>
          <Input id="cms-excerpt" aria-invalid={!!failure?.fields.excerpt} aria-describedby={failure?.fields.excerpt ? "excerpt-error" : undefined} maxLength={500} value={entry.excerpt ?? ""} onChange={(e) => change({ excerpt: e.target.value })} />
          {failure?.fields.excerpt && <p id="excerpt-error">{failure.fields.excerpt}</p>}
        </div>
        <HeroPicker value={entry.heroMediaId} known={selectedHero?.id === entry.heroMediaId ? selectedHero : data.heroMedia}
          onSelect={value => { setSelectedHero(value); change({ heroMediaId: value?.id ?? null }) }} />
        <div className="space-y-2">
          <Label htmlFor="cms-body">Body</Label>
          <Textarea id="cms-body" aria-invalid={!!failure?.fields.body} aria-describedby={failure?.fields.body ? "body-error" : undefined} rows={12} value={entry.body} onChange={(e) => change({ body: e.target.value })} />
          {failure?.fields.body && <p id="body-error">{failure.fields.body}</p>}
        </div>
        {scheduledPublishEnabled && (
          <div className="space-y-2 rounded-lg border p-4">
            <Label htmlFor="cms-publish-at">Publish at ({Intl.DateTimeFormat().resolvedOptions().timeZone})</Label>
            <Input id="cms-publish-at" type="datetime-local" value={local} aria-describedby="schedule-help"
              aria-invalid={!!local && !instant}
              onChange={(event) => {
                const local = event.target.value
                const options = localTimeChoices(local)
                change({})
                setSchedule({ local, instant: options.length === 1 ? options[0] : "" })
              }} />
            {choices.length > 1 && <fieldset><legend>This time occurs twice. Choose one.</legend>
              {choices.map((value, index) => <label className="block" key={value}>
                <input name="occurrence" type="radio" checked={value === instant} onChange={() => { change({}); setSchedule({ local, instant: value }) }} />
                {" "}{index ? "Second" : "First"} · {new Date(value).toUTCString()}
              </label>)}
            </fieldset>}
            {local && !choices.length && <p role="alert">This time doesn’t exist in your time zone. Choose another time.</p>}
            <p id="schedule-help" className="text-sm text-muted-foreground">
              {instant ? `Stored as ${new Date(instant).toUTCString()}. Expected by the daily run on ${dailyPublishWindow(instant)}. ` : "The daily run starts between 00:00 and 00:59 UTC. "}
              A late or missed run can delay publication.
            </p>
            <Button variant="outline" disabled={!instant || !!conflict} onClick={() => void save("schedule")}>Schedule</Button>
          </div>
        )}
        {pending && <p role="status">Saving…</p>}
        {message && <p role="status">{message}</p>}
        {(failure || conflict) && <div role="alert" className="space-y-2">
          <p>{failure?.message ?? "A newer version exists. Copy your changes before reloading."}</p>
          {conflict && <Button variant="outline" onClick={() => {
            if (!dirty || window.confirm("Discard unsaved changes and reload?")) void refresh("Reloaded.")
          }}>Reload latest</Button>}
        </div>}
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={cmsPreviewPath(entry.id)} target="_blank" rel="noreferrer">Preview saved</Link>
          </Button>
          <Button disabled={!!conflict} onClick={() => void save("draft")}>Save draft</Button>
          <Button disabled={!!conflict} variant="outline" onClick={() => void save("in_review")}>Submit review</Button>
          <Button disabled={!!conflict} onClick={() => void save("published")}>{entry.publishAt || local ? "Publish now" : "Publish"}</Button>
          {entry.publishAt && <Button variant="outline" disabled={dirty || !!conflict} onClick={() => void save("draft")}>Cancel schedule</Button>}
          {live && <Button variant="outline" disabled={dirty || !!conflict} onClick={() => void save("withdraw")}>Unpublish</Button>}
          {!live && !entry.publishAt && entry.status === "draft" && (
            <Button variant="destructive" disabled={dirty || !!conflict} onClick={() => void save("delete")}>Delete</Button>
          )}
        </div>
      </fieldset>
      <CmsRevisionList entryId={entry.id} version={entry.version} disabled={dirty || pending || !!conflict}
        revisions={data.revisions} onRestored={() => refresh("Restored as draft")} />
    </div>
  )
}
