"use client"

import type React from "react"

import { useState, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { safeCallbackUrl } from "@/lib/auth/callback-url-pure"
import { resetPassword } from "@/lib/auth-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AuthShell } from "@/components/auth-shell"

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get("token") ?? ""
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState(token ? "" : "Invalid or missing reset token")
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    if (password !== confirmPassword) {
      setError("Passwords do not match")
      return
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long")
      return
    }

    if (!token) {
      setError("Invalid or missing reset token")
      return
    }

    setLoading(true)

    try {
      const result = await resetPassword(token, password)

      if (result.error) {
        setError(result.error.status === 429 ? "Too many requests. Please try again shortly." : "Couldn’t reset the password. Check the link or request a new one.")
      } else {
        setSuccess(true)
        setTimeout(() => {
          const destination = safeCallbackUrl(searchParams.get("callbackUrl"))
          router.replace(`/login?passwordChanged=1&callbackUrl=${encodeURIComponent(destination)}`)
        }, 2000)
      }
    } catch {
      setError("An error occurred. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      heading="Reset password"
      description="Enter your new password"
      footer={
        <Link href="/login" className="text-primary hover:underline">
          Back to login
        </Link>
      }
    >
      {success ? (
        <div role="status" className="text-sm text-green-800 dark:text-green-200 bg-green-50 dark:bg-green-950 p-3 rounded-md">
          Password updated. All devices have been signed out. Sign in with your new password.
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          onInvalid={() => setError("")}
          className="space-y-4"
        >
          <div className="space-y-2">
            <label htmlFor="password" className="text-sm font-medium">
              New password
            </label>
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setError("")
              }}
              required
              disabled={loading || !token}
              minLength={8}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="confirmPassword" className="text-sm font-medium">
              Confirm password
            </label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value)
                setError("")
              }}
              required
              disabled={loading || !token}
              minLength={8}
            />
          </div>
          {error && (
            <div role="alert" className="text-sm text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950 p-3 rounded-md">
              {error}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={loading || !token}>
            {loading ? "Resetting..." : "Reset password"}
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthShell heading="Reset password" description="Loading..."><div className="h-10 animate-pulse rounded bg-muted" /></AuthShell>}>
      <ResetPasswordForm />
    </Suspense>
  )
}
