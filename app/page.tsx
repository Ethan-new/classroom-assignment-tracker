import type { Metadata } from "next"
import { Tracker } from "@/components/tracker"

export const metadata: Metadata = { alternates: { canonical: "/" } }

export default function Home() {
  return <Tracker />
}
