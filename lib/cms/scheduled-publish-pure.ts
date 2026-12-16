import { scheduledPublishAt } from "@/lib/cms/live-pure"

export const SCHEDULED_PUBLISH_DISABLED_MESSAGE = "Scheduled publish is disabled"
export const INVALID_PUBLISH_AT_MESSAGE = "Invalid publishAt"

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/
const DATETIME_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

function asDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date
}

/** `undefined` = omit; `null` = clear; Date = UTC instant. Throws on invalid non-empty strings. */
export function parsePublishAtInput(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined
  if (value === null || value === "") return null
  if (!ISO_WITH_OFFSET.test(value) || Number.isNaN(Date.parse(value)) ||
      new Date(value.slice(0, 19) + "Z").toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new Error(INVALID_PUBLISH_AT_MESSAGE)
  }
  return new Date(value)
}

export function isDueScheduledPublish(
  entry: { publishedAt?: Date | string | null } | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!entry) return false
  if (asDate(entry.publishedAt) != null) return false
  const scheduled = asDate(scheduledPublishAt(entry))
  if (!scheduled || scheduled.getTime() > now.getTime()) return false
  return true
}

function pad2(value: number) {
  return String(value).padStart(2, "0")
}

/** Display UTC instants as `datetime-local` in the viewer's local timezone. */
export function utcToDatetimeLocalValue(value: Date | string | null | undefined): string {
  const date = asDate(value)
  if (!date) return ""
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/** All UTC instants matching a local minute. A gap yields none, a fold yields two. */
export function localTimeChoices(value: string, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string[] {
  if (!DATETIME_LOCAL.test(value)) return []
  const nominal = Date.parse(value + ":00Z")
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 16) !== value) return []
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  })
  function clock(instant: number) {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]))
    return Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`)
  }
  // Sample both sides of a transition, including half-hour DST changes.
  const offsets = new Set([-36, -12, 0, 12, 36].map((hour) => {
    const instant = nominal + hour * 3_600_000
    return clock(instant) - instant
  }))
  return [...offsets].map(offset => nominal - offset).filter(t => clock(t) === nominal)
    .map(t => new Date(t).toISOString()).sort()
}

export function dailyPublishWindow(iso: string) {
  const instant = new Date(iso)
  const firstMidnight = new Date(instant)
  firstMidnight.setUTCHours(0, 0, 0, 0)
  if (firstMidnight < instant) firstMidnight.setUTCDate(firstMidnight.getUTCDate() + 1)
  return firstMidnight.toISOString().slice(0, 10) + " 00:00–00:59 UTC"
}
