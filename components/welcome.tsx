"use client"

import { useState } from "react"
import { ArrowRight, BookOpen, CalendarDays, CircleCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { supabase } from "@/lib/db"

type Pending = { type: "recovery"; email: string } | { type: "signup"; email: string; password: string }

/** `onPasswordNotSaved`: the sign-up code was accepted but the user's password wasn't stored, so they must choose one again. */
export function Welcome({ onPasswordNotSaved }: { onPasswordNotSaved: () => void }) {
  const [msg, setMsg] = useState("")
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null) // set once a code was requested

  async function sendCode(e: React.MouseEvent<HTMLButtonElement>) {
    const input = e.currentTarget.form!.elements.namedItem("email") as HTMLInputElement
    if (!input.reportValidity()) return
    const email = input.value.trim()
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email)
    setBusy(false)
    setMsg(error?.message ?? "If that email has an account, we sent it a code.")
    if (!error) setPending({ type: "recovery", email })
  }

  // A code, not a link: school mail scanners open links, which would use up a one-time link or confirm a stranger's sign-up.
  async function verifyCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!pending) return
    const token = String(new FormData(e.currentTarget).get("code")).trim()
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ email: pending.email, token, type: pending.type })
    setBusy(false)
    if (error) return setMsg(error.message)
    // On success Tracker's auth listener takes over: NewPassword after a reset, the app after a sign-up.
    if (pending.type === "recovery") return
    // Supabase keeps the first password ever used to sign up with an unconfirmed email, which may be a stranger's. Replace it.
    const { error: notSaved } = await supabase.auth.updateUser({ password: pending.password })
    if (notSaved && notSaved.code !== "same_password") onPasswordNotSaved()
  }

  async function auth(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const f = new FormData(e.currentTarget)
    const creds = { email: String(f.get("email")).trim(), password: String(f.get("password")) }
    setBusy(true)
    const { data, error } =
      submitter?.value === "signup"
        ? await supabase.auth.signUp(creds)
        : await supabase.auth.signInWithPassword(creds)
    setBusy(false)
    // The sign-up trigger rejects non-YorkU emails, but Supabase Auth only reports a generic database error.
    if (error?.message === "Database error saving new user") setMsg("Sign up with your YorkU email (@yorku.ca or @my.yorku.ca).")
    else if (error?.code === "email_not_confirmed") setMsg("Your email isn't confirmed yet. Press Create account to get a new code.")
    else if (error) setMsg(error.message)
    // A session means we're in; Tracker's auth listener takes over. No session after sign-up means confirm by code first.
    else if (!data.session) {
      setMsg("We sent a code to your email. No email? You may already have an account: go back and sign in, or use Forgot password.")
      setPending({ type: "signup", ...creds })
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
        <span className="flex items-center gap-2 font-semibold tracking-tight">
          <CalendarDays className="size-5" aria-hidden />
          Cohort Assignments
        </span>
        <a href="#start" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
          Sign in
        </a>
      </nav>

      <main>
        <section className="mx-auto max-w-3xl px-6 pt-20 pb-16 text-center md:pt-28">
          <p className="mb-5 inline-block rounded-full border px-3 py-1 text-xs text-muted-foreground">
            Built for our cohort
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">
            Every assignment. One calendar.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground text-balance">
            Deadlines, notes and readings from all your courses, in one place. Know what&apos;s due before it&apos;s due.
          </p>
          <a
            href="#start"
            className="mt-8 inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Get started <ArrowRight className="size-4" aria-hidden />
          </a>
        </section>

        <section className="mx-auto max-w-5xl px-6">
          <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
          {([
            [CalendarDays, "One calendar", "Every course's due dates on a single month view."],
            [BookOpen, "Notes & readings", "Resources sit right next to the work they belong to."],
            [CircleCheck, "Track progress", "Check off what's done and see what's left."],
          ] as const).map(([Icon, title, body]) => (
            <div key={title} className="bg-background p-6">
              <Icon className="size-5 text-muted-foreground" aria-hidden />
              <h2 className="mt-4 font-medium">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            </div>
          ))}
          </div>
        </section>

        <section id="start" className="mx-auto max-w-3xl scroll-mt-8 px-6 py-24">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Get started</h2>
          <p className="mt-2 text-center text-sm text-muted-foreground">For York University students. Sign in with your YorkU email.</p>
          <div className="mx-auto mt-10 grid max-w-md gap-4">
            {pending ? (
              <form onSubmit={verifyCode} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
                <h2 className="font-semibold">{pending.type === "signup" ? "Confirm your email" : "Reset password"}</h2>
                <p role="status" className="text-sm text-muted-foreground">
                  {msg}
                </p>
                <div className="grid gap-1.5">
                  <Label htmlFor="code">Code from the email</Label>
                  <Input id="code" name="code" required inputMode="numeric" autoComplete="one-time-code" autoFocus />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" disabled={busy}>
                    Continue
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setPending(null)
                      setMsg("")
                    }}
                  >
                    Back
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={auth} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
                <h2 className="font-semibold">Account</h2>
                <p className="text-sm text-muted-foreground">Use your @yorku.ca or @my.yorku.ca email. Creating courses needs approval from the site owner.</p>
                <div className="grid gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" name="email" type="email" required autoComplete="email" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input id="password" name="password" type="password" required minLength={6} autoComplete="current-password" />
                </div>
                {msg && (
                  <p role="alert" className="text-sm text-muted-foreground">
                    {msg}
                  </p>
                )}
                <div className="mt-auto flex gap-2">
                  <Button type="submit" value="signin" disabled={busy}>
                    Sign in
                  </Button>
                  <Button type="submit" value="signup" variant="outline" disabled={busy}>
                    Create account
                  </Button>
                  <Button type="button" variant="link" className="ml-auto" disabled={busy} onClick={sendCode}>
                    Forgot password?
                  </Button>
                </div>
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto max-w-5xl px-6 py-6 text-xs text-muted-foreground">
          © {new Date().getFullYear()} Cohort Assignments
        </div>
      </footer>
    </div>
  )
}

/** Shown after a reset code signed the user in, or when a sign-up's password couldn't be saved. Saving fires USER_UPDATED, which makes Tracker move on to the app. */
export function NewPassword() {
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const password = String(new FormData(e.currentTarget).get("password"))
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    setError(error?.message ?? "")
  }

  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <h1 className="font-semibold">Choose a new password</h1>
        <div className="grid gap-1.5">
          <Label htmlFor="new-password">New password</Label>
          <Input id="new-password" name="password" type="password" required minLength={6} autoComplete="new-password" autoFocus />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="self-start" disabled={busy}>
          Save password
        </Button>
      </form>
    </main>
  )
}
