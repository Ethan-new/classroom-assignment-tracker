"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MonthCalendar } from "@/components/month-calendar"
import { UpcomingList } from "@/components/upcoming-list"
import { supabase } from "@/lib/db"
import { type Assignment, courseColors, etToISO } from "@/lib/tracker"
import { botCheck, loadTurnstile } from "@/lib/turnstile"

type Pending = { type: "recovery"; email: string } | { type: "signup"; email: string; password: string }

const PASSWORD_HINT = "At least 6 characters."

const Logo = () => <span className="font-semibold tracking-tight">I Hate eClass</span>

function AuthPage({ title, subtitle, logo = <Logo />, children }: { title: string; subtitle?: string; logo?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="animate-in fade-in-0 min-h-screen duration-200 px-6 py-16">
      <div className="mx-auto w-fit">{logo}</div>
      <h1 className="mt-10 text-center text-2xl font-semibold tracking-tight">{title}</h1>
      <p role="status" className="mt-2 text-center text-sm text-muted-foreground">
        {subtitle}
      </p>
      <div className="mx-auto mt-8 max-w-xs">{children}</div>
    </main>
  )
}

const FormError = ({ children }: { children: string }) =>
  children && (
    <p role="alert" className="appear text-sm text-destructive">
      {children}
    </p>
  )

const authError = (e: { code?: string; message: string }) =>
  e.code === "captcha_failed" ? "We couldn't check that you're not a bot. Turn off any ad blocker for this site, then try again." : e.message

/** `onPasswordNotSaved`: the sign-up code was accepted but the user's password wasn't stored, so they must choose one again. */
export function AccountForm({ signup, onPasswordNotSaved }: { signup: boolean; onPasswordNotSaved: () => void }) {
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null) // set once a code was requested
  const checkBox = useRef<HTMLDivElement>(null)
  useEffect(() => void loadTurnstile(), [])

  async function forgotPassword(e: React.MouseEvent<HTMLButtonElement>) {
    const input = e.currentTarget.form!.elements.namedItem("email") as HTMLInputElement
    if (!input.reportValidity()) return
    const email = input.value.trim()
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { captchaToken: await botCheck(checkBox.current!) })
    setBusy(false)
    setError(error ? authError(error) : "")
    if (!error) setPending({ type: "recovery", email })
  }

  async function resendCode({ type, email }: Pending) {
    setBusy(true)
    const options = { captchaToken: await botCheck(checkBox.current!) }
    const { error } = type === "signup" ? await supabase.auth.resend({ type, email, options }) : await supabase.auth.resetPasswordForEmail(email, options)
    setBusy(false)
    setError(error ? authError(error) : "")
    setNotice(error ? "" : "We sent a new code. Use the latest one.")
  }

  // A code, not a link: school mail scanners open links, which would use up a one-time link or confirm a stranger's sign-up.
  async function verifyCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!pending) return
    const token = String(new FormData(e.currentTarget).get("code")).trim()
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ email: pending.email, token, type: pending.type })
    setBusy(false)
    setNotice("")
    if (error) return setError(error.message)
    // On success Tracker's auth listener takes over: NewPassword after a reset, the app after a sign-up.
    if (pending.type === "recovery") return
    // Supabase keeps the first password ever used to sign up with an unconfirmed email, which may be a stranger's. Replace it.
    const { error: notSaved } = await supabase.auth.updateUser({ password: pending.password })
    if (notSaved && notSaved.code !== "same_password") onPasswordNotSaved()
  }

  async function auth(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const creds = { email: String(f.get("email")).trim(), password: String(f.get("password")) }
    if (signup && f.get("confirm") !== creds.password) return setError("Passwords don't match.")
    setBusy(true)
    const request = { ...creds, options: { captchaToken: await botCheck(checkBox.current!) } }
    const { data, error } = signup ? await supabase.auth.signUp(request) : await supabase.auth.signInWithPassword(request)
    setBusy(false)
    // The sign-up trigger rejects non-YorkU emails, but Supabase Auth only reports a generic database error.
    if (error?.message === "Database error saving new user") setError("Sign up with your YorkU email (@yorku.ca or @my.yorku.ca).")
    else if (error?.code === "email_not_confirmed") setError("Your email isn't confirmed yet. Sign up again to get a new code.")
    else if (error?.code === "invalid_credentials") setError("Wrong email or password.")
    else if (error) setError(authError(error))
    // A session means we're in; Tracker's auth listener takes over. No session after sign-up means confirm by code first.
    else if (!data.session) {
      setError("")
      setPending({ type: "signup", ...creds })
    }
  }

  const logo = (
    <Link href="/">
      <Logo />
    </Link>
  )

  // After the form in both views, so React keeps this element when the view changes during a check.
  const check = <div ref={checkBox} className="mt-4" />

  if (pending) {
    const confirming = pending.type === "signup"
    return (
      <AuthPage
        logo={logo}
        title={confirming ? "Confirm your email" : "Reset your password"}
        subtitle={confirming ? `We sent a code to ${pending.email}.` : `If ${pending.email} has an account, we sent it a code.`}
      >
        {/* key: without it React reuses the email field, text included, as the code field */}
        <form key="code" onSubmit={verifyCode} className="flex flex-col gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="code">Code from the email</Label>
            <Input id="code" name="code" required inputMode="numeric" autoComplete="one-time-code" autoFocus />
          </div>
          <FormError>{error}</FormError>
          <p role="status" className="text-sm text-muted-foreground">
            {notice || (confirming && "No email? You may already have an account: go back and sign in, or use Forgot password there.")}
          </p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="link" className="mr-auto px-0" disabled={busy} onClick={() => resendCode(pending)}>
              Send a new code
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPending(null)
                setError("")
                setNotice("")
              }}
            >
              Back
            </Button>
            <Button type="submit" disabled={busy}>
              Continue
            </Button>
          </div>
        </form>
        {check}
      </AuthPage>
    )
  }

  return (
    <AuthPage
      logo={logo}
      title={signup ? "Create your account" : "Sign in"}
      subtitle={signup ? "Use your @yorku.ca or @my.yorku.ca email." : undefined}
    >
      <form key="account" onSubmit={auth} className="flex flex-col gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" required minLength={6} autoComplete={signup ? "new-password" : "current-password"} aria-describedby={signup ? "password-hint" : undefined} />
          {signup && (
            <p id="password-hint" className="text-xs text-muted-foreground">
              {PASSWORD_HINT}
            </p>
          )}
        </div>
        {signup && (
          <div className="grid gap-1.5">
            <Label htmlFor="confirm">Confirm password</Label>
            <Input id="confirm" name="confirm" type="password" required autoComplete="new-password" />
          </div>
        )}
        <FormError>{error}</FormError>
        <Button type="submit" disabled={busy}>
          {busy ? "One moment…" : signup ? "Sign up" : "Sign in"}
        </Button>
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <p>
            {signup ? "Already have an account? " : "No account? "}
            <Link href={signup ? "/login" : "/signup"} className="text-foreground underline underline-offset-4">
              {signup ? "Sign in" : "Sign up"}
            </Link>
          </p>
          {!signup && (
            <Button type="button" variant="link" className="px-0 font-normal text-muted-foreground" disabled={busy} onClick={forgotPassword}>
              Forgot password?
            </Button>
          )}
        </div>
      </form>
      {check}
    </AuthPage>
  )
}

// The landing page's preview: the app's own views with made-up, fixed data, so it can't drift from the real thing.
const SAMPLE_COURSES = [
  { id: "bio", code: "BIOL 1000", name: "Biology I" },
  { id: "psy", code: "PSYC 1010", name: "Introduction to Psychology" },
  { id: "eco", code: "ECON 1000", name: "Microeconomics" },
]
const SAMPLE_COLORS = courseColors(SAMPLE_COURSES)
const sample = (id: string, courseId: string, title: string, date: string, time = "23:59"): Assignment => ({ id, courseId, title, due: etToISO(date, time) })
const noop = () => {}
const SAMPLE = {
  today: "2026-10-14",
  now: etToISO("2026-10-14", "09:00"),
  assignments: [
    sample("1", "bio", "Lab report 2", "2026-10-06"),
    sample("2", "psy", "Reading response", "2026-10-08"),
    sample("3", "eco", "Problem set 3", "2026-10-15"),
    sample("4", "psy", "Research proposal", "2026-10-16", "17:00"),
    sample("5", "bio", "Quiz 4", "2026-10-16", "10:00"),
    sample("6", "eco", "Midterm", "2026-10-20", "14:30"),
  ],
  notes: [{ id: "n", courseId: "bio", date: "2026-10-19", text: "Review session" }],
  done: new Set(["1", "2"]),
  courseOf: (id: string) => ({ ...SAMPLE_COURSES.find((c) => c.id === id)!, color: SAMPLE_COLORS.get(id)! }),
  onEditAssignment: noop,
  onEditNote: noop,
}

export function Welcome() {
  return (
    <div className="animate-in fade-in-0 min-h-screen duration-200 bg-background text-foreground in-data-session:hidden">
      <nav className="mx-auto flex max-w-5xl items-center gap-2 px-6 py-5">
        <div className="mr-auto">
          <Logo />
        </div>
        <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
          Sign in
        </Link>
      </nav>

      <main>
        <section className="mx-auto max-w-3xl px-6 pt-16 pb-12 text-center md:pt-20">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">
            Every assignment. One calendar.
          </h1>
          <p className="mt-5 text-lg text-muted-foreground text-balance">Deadlines, notes and readings from all your York courses.</p>
          <Link href="/signup" className={buttonVariants({ size: "lg", className: "mt-8 px-5" })}>
            Get started
          </Link>
          <p className="mt-3 text-sm text-muted-foreground">Needs a @yorku.ca or @my.yorku.ca email.</p>
        </section>

        {/* decorative: the text around it says the same */}
        <div inert className="mx-auto max-h-112 max-w-5xl overflow-hidden mask-b-from-70% px-6 pb-px">
          <div className="hidden sm:block">
            <MonthCalendar year={2026} month={9} {...SAMPLE} />
          </div>
          <div className="sm:hidden">
            <UpcomingList {...SAMPLE} onToggleDone={noop} />
          </div>
        </div>
      </main>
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

  // The logo isn't a link here: leaving would skip choosing the password.
  return (
    <AuthPage title="Choose a new password" subtitle="You'll use it the next time you sign in.">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="new-password">New password</Label>
          <Input id="new-password" name="password" type="password" required minLength={6} autoComplete="new-password" aria-describedby="password-hint" autoFocus />
          <p id="password-hint" className="text-xs text-muted-foreground">
            {PASSWORD_HINT}
          </p>
        </div>
        <FormError>{error}</FormError>
        <Button type="submit" disabled={busy}>
          Save password
        </Button>
      </form>
    </AuthPage>
  )
}
