import type { Metadata } from "next"
import { Tracker } from "@/components/tracker"

export const metadata: Metadata = { title: "Sign Up", alternates: { canonical: "/signup" } }

// Tracker shows the sign-up form on this path, and the app itself once signed in.
export default function SignupPage() {
  return <Tracker />
}
