import type { Metadata } from "next"
import { Tracker } from "@/components/tracker"

export const metadata: Metadata = { title: "Sign In", alternates: { canonical: "/login" } }

// Tracker shows the sign-in form on this path, and the app itself once signed in.
export default function LoginPage() {
  return <Tracker />
}
