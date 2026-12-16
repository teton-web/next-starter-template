import { SubmissionForm } from "@/components/submission-form"

export function WaitlistForm() {
  return <SubmissionForm endpoint="/api/waitlist" />
}
