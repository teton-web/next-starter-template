"use client"

import type React from "react"
import { useState } from "react"
import useSWR from "swr"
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

const fetcher = (url: string) => fetch(url).then((r) => r.json())

function toggleCapability(current: Capability[], cap: Capability, checked: boolean): Capability[] {
  const next = new Set(current)
  if (checked) next.add(cap)
  else next.delete(cap)
  return Array.from(next)
}

export default function AdminUsersPage() {
  const { data, mutate } = useSWR("/api/admin/users", fetcher)
  const users: AdminUser[] = data?.users ?? []
  const forbidden = Boolean(data?.error) && !data?.users
  const adminCount = users.filter((user) => !user.disabled && user.capabilities.includes("admin")).length

  const [email, setEmail] = useState("")
  const [name, setName] = useState("")
  const [inviteCaps, setInviteCaps] = useState<Capability[]>(["moderate"])
  const [error, setError] = useState("")
  const [setPasswordUrl, setSetPasswordUrl] = useState("")
  const [pending, setPending] = useState(false)

  async function inviteUser(event: React.FormEvent, replacePendingId?: string) {
    event.preventDefault()
    if (pending) return
    const prior = users.find((user) => user.id === replacePendingId)
    setError("")
    setSetPasswordUrl("")
    setPending(true)
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          prior
            ? { email: prior.email, name: prior.name, capabilities: prior.capabilities, replacePendingId }
            : { email, name, capabilities: inviteCaps },
        ),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(typeof body.error === "string" ? body.error : "Unable to complete this invite.")
        return
      }
      if (typeof body.setPasswordUrl === "string") {
        setSetPasswordUrl(body.setPasswordUrl)
      }
      setEmail("")
      setName("")
      setInviteCaps(["moderate"])
      await mutate()
    } catch {
      setError("Could not confirm the invitation. Refresh before trying again.")
    } finally {
      setPending(false)
    }
  }

  async function patchUser(id: string, payload: { capabilities?: string[]; deletedAt?: true }) {
    setError("")
    const response = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
      setError(typeof body.error === "string" ? body.error : "Unable to update user.")
      return
    }
    await mutate()
  }

  if (forbidden) {
    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold">Users</h1>
        <p className="mt-2 text-sm text-muted-foreground">You need admin access to manage users.</p>
      </div>
    )
  }

  return (
    <div className="container mx-auto space-y-8 px-4 py-8">
      <h1 className="text-2xl font-bold">Users</h1>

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
          <div role="alert" className="text-sm text-red-500">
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
                  void navigator.clipboard.writeText(setPasswordUrl).catch(() => {})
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
    </div>
  )
}
