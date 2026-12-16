"use client"

import type React from "react"
import { useState } from "react"
import useSWR from "swr"
import { formFailure, requestJson } from "@/lib/api/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatDashboardDate } from "@/lib/admin/dashboard-pure"
import type { Capability } from "@/lib/auth/capabilities-pure"

type AdminUser = {
  id: string
  email: string
  name: string
  capabilities: Capability[]
  disabled: boolean
  pendingSetup: boolean
  createdAt: string | Date
}

function toggleCapability(current: Capability[], cap: Capability, checked: boolean): Capability[] {
  const next = new Set(current)
  if (checked) next.add(cap)
  else next.delete(cap)
  return Array.from(next)
}

export default function AdminUsersPage() {
  const { data, mutate, error: loadError } = useSWR<{ users: AdminUser[] }>("/api/admin/users", requestJson, { shouldRetryOnError: false })
  const users: AdminUser[] = data?.users ?? []
  const forbidden = loadError?.status === 403
  const adminCount = users.filter((user) => !user.disabled && user.capabilities.includes("admin")).length

  const [email, setEmail] = useState("")
  const [name, setName] = useState("")
  const [inviteCaps, setInviteCaps] = useState<Capability[]>(["moderate"])
  const [error, setError] = useState("")
  const [setPasswordUrl, setSetPasswordUrl] = useState("")
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState("")

  async function inviteUser(event: React.FormEvent, replacePendingId?: string) {
    event.preventDefault()
    if (pending) return
    const prior = users.find((user) => user.id === replacePendingId)
    setError("")
    setSetPasswordUrl("")
    setNotice("")
    setPending(true)
    try {
      const body = await requestJson<{ setPasswordUrl?: string }>("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          prior
            ? { email: prior.email, name: prior.name, capabilities: prior.capabilities, replacePendingId }
            : { email, name, capabilities: inviteCaps },
        ),
      })
      if (typeof body.setPasswordUrl === "string") {
        setSetPasswordUrl(body.setPasswordUrl)
      } else setNotice("Invitation submitted for delivery.")
      setEmail("")
      setName("")
      setInviteCaps(["moderate"])
      await mutate()
    } catch (failure) {
      const reason = formFailure(failure)
      setError(reason.status >= 400 && reason.status < 500 ? reason.message : "Could not confirm the invitation. Refresh before trying again.")
    } finally {
      setPending(false)
    }
  }

  async function patchUser(id: string, payload: { capabilities?: string[]; deletedAt?: true }) {
    if (pending) return
    if (payload.deletedAt && !window.confirm("Disable this account and sign out every active session?")) return
    setPending(true)
    setError("")
    setNotice("")
    setSetPasswordUrl("")
    try {
      await requestJson(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      setNotice(payload.deletedAt ? "Account disabled." : "Capabilities saved.")
      await mutate()
    } catch (failure) {
      setError(formFailure(failure).message)
    } finally {
      setPending(false)
    }
  }

  if (forbidden) {
    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold">Users</h1>
        <p className="mt-2 text-sm text-muted-foreground">You need admin access to manage users.</p>
      </div>
    )
  }

  if (!data) return loadError ? (
    <div role="alert" className="p-6">Couldn’t load users. <Button onClick={() => void mutate()}>Retry</Button></div>
  ) : <p role="status" className="p-6">Loading users…</p>

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <h1 className="text-2xl font-bold">Users</h1>

      {loadError && <p role="alert">Refresh failed. <Button onClick={() => void mutate()}>Retry</Button></p>}
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={inviteUser} className="max-w-xl space-y-4 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Invite</h2>
        <div className="space-y-2">
          <Label htmlFor="invite-email">Email</Label>
          <Input
            id="invite-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={pending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-name">Name</Label>
          <Input
            id="invite-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            disabled={pending}
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Capabilities</legend>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={inviteCaps.includes("admin")}
              onChange={(e) => setInviteCaps(toggleCapability(inviteCaps, "admin", e.target.checked))}
              disabled={pending}
            />
            admin
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={inviteCaps.includes("moderate")}
              onChange={(e) => setInviteCaps(toggleCapability(inviteCaps, "moderate", e.target.checked))}
              disabled={pending}
            />
            moderate
          </label>
        </fieldset>
        {error ? (
          <div role="alert" className="text-sm text-red-800 dark:text-red-200">
            {error}
          </div>
        ) : null}
        {setPasswordUrl ? (
          <div role="status" className="space-y-2">
            <Label htmlFor="invite-set-password-url">Set-password link (email was not sent)</Label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input id="invite-set-password-url" readOnly value={setPasswordUrl} />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard.writeText(setPasswordUrl).then(() => setNotice("Link copied.")).catch(() => setError("Select and copy the link manually."))
                }}
              >
                Copy
              </Button>
            </div>
          </div>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? "Inviting…" : "Invite"}
        </Button>
      </form>

      <fieldset className="min-w-0" disabled={pending || !!loadError}>
      <legend className="sr-only">Account controls</legend>
      <ul className="divide-y rounded-lg border">
        {users.length === 0 ? (
          <li className="px-4 py-3 text-sm text-muted-foreground">No users yet.</li>
        ) : (
          users.map((user) => {
            const isLastAdmin = !user.disabled && user.capabilities.includes("admin") && adminCount <= 1
            return (
              <li key={user.id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                <div>
                  <p className="font-medium">{user.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {user.email} · {formatDashboardDate(user.createdAt)}
                  </p>
                  {user.disabled ? (
                    <p className="text-sm">Disabled</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-3 text-sm">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={user.capabilities.includes("admin")}
                          disabled={isLastAdmin}
                          title={isLastAdmin ? "Cannot remove the last remaining admin." : undefined}
                          onChange={(e) =>
                            patchUser(user.id, {
                              capabilities: toggleCapability(user.capabilities, "admin", e.target.checked),
                            })
                          }
                        />
                        admin
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={user.capabilities.includes("moderate")}
                          onChange={(e) =>
                            patchUser(user.id, {
                              capabilities: toggleCapability(user.capabilities, "moderate", e.target.checked),
                            })
                          }
                        />
                        moderate
                      </label>
                    </div>
                  )}
                </div>
                {user.disabled ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      setEmail(user.email)
                      setName(user.name)
                      setInviteCaps(user.capabilities)
                      setSetPasswordUrl("")
                      document.getElementById("invite-name")?.focus()
                    }}
                  >
                    Prepare new invitation
                  </Button>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {user.pendingSetup && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={(event) => inviteUser(event, user.id)}
                      >
                        Replace setup link
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isLastAdmin}
                      onClick={() => patchUser(user.id, { deletedAt: true })}
                    >
                      Disable
                    </Button>
                  </div>
                )}
              </li>
            )
          })
        )}
      </ul>
      </fieldset>
    </div>
  )
}
