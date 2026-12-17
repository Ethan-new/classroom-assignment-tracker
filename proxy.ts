import { type NextRequest, NextResponse } from "next/server"
import { NONCE_HEADER } from "@/lib/utils"

/** Sends the Content-Security-Policy. The nonce is new for each request, and vinext adds it to its own scripts. */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const turnstile = "https://challenges.cloudflare.com"
  // React's dev build needs eval
  const devOnly = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${turnstile}${devOnly}`,
    "style-src 'self' 'unsafe-inline'", // style attributes and the font CSS are inline
    "img-src 'self' data:",
    `connect-src 'self' ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin}`,
    `frame-src ${turnstile}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ")

  const headers = new Headers(request.headers)
  headers.set(NONCE_HEADER, nonce)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set("Content-Security-Policy", csp)
  return response
}
