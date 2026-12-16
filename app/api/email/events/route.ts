import { handleDeliveryEvent } from "@/lib/mail/webhook"

export async function POST(request: Request) {
  return handleDeliveryEvent(request)
}
