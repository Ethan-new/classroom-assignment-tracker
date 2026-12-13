"use client"

import { useEffect, useState } from "react"
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, List, LogOut, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ItemDialog, type DialogTarget } from "@/components/item-dialog"
import { CoursesView } from "@/components/courses-view"
import { MonthCalendar } from "@/components/month-calendar"
import { UpcomingList } from "@/components/upcoming-list"
import { NewPassword, Welcome } from "@/components/welcome"
import * as db from "@/lib/db"
import { type Assignment, type Note, formatDay, todayET } from "@/lib/tracker"

type Me = { id: string; label: string }
type Data = Awaited<ReturnType<typeof db.loadAll>>
const EMPTY: Data = { courses: [], assignments: [], notes: [], resources: [], done: new Set(), isCreator: false }
const STALE_MS = 30 * 60_000 // must stay under the signed file links' lifetime in lib/db.ts
type Result = { error: { message: string; code?: string } | null }

const dropCourse = (d: Data, id: string): Data => ({
  ...d,
  courses: d.courses.filter((c) => c.id !== id),
  assignments: d.assignments.filter((a) => a.courseId !== id),
  resources: d.resources.filter((r) => r.courseId !== id),
  notes: d.notes.filter((n) => n.courseId !== id),
})

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]

export function Tracker() {
  const today = todayET()
  const [me, setMe] = useState<Me | null>() // undefined while the session is being read
  const [data, setData] = useState<Data>(EMPTY)
  const [recovering, setRecovering] = useState(false) // signed in with an emailed code, but still has to choose a password
  const [loadedAt, setLoadedAt] = useState(0) // 0 until this user's first load succeeds
  const [reloads, setReloads] = useState(0)
  const [error, setError] = useState("")
  const [view, setView] = useState<"calendar" | "upcoming" | "courses">("calendar")
  const [cursor, setCursor] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 })
  const [target, setTarget] = useState<DialogTarget | null>(null)

  useEffect(() => {
    // Fires once on subscribe (INITIAL_SESSION) and again on sign-in/out.
    const { data } = db.supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true)
      if (event === "USER_UPDATED" || event === "SIGNED_OUT") setRecovering(false)
      const u = session?.user
      setMe(u ? { id: u.id, label: u.email ?? "" } : null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = me?.id
  // Keyed on the user id, not the `me` object, so token refreshes don't reload.
  useEffect(() => {
    if (!userId) {
      setData(EMPTY)
      setLoadedAt(0)
      setError("")
      return
    }
    let stale = false // a slower load for a previous user must not overwrite this one
    db.loadAll(userId)
      .then((d) => {
        if (stale) return
        setData(d)
        setLoadedAt(Date.now())
      })
      .catch((e: Error) => !stale && setError(e.message))
    return () => {
      stale = true
    }
  }, [userId, reloads])

  // Coming back to an old tab: fetch fresh data, and new file links before the old ones expire.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible" || !loadedAt || Date.now() - loadedAt < STALE_MS) return
      setError("") // a previous refresh may have failed while offline
      setReloads((n) => n + 1)
    }
    document.addEventListener("visibilitychange", refresh)
    return () => document.removeEventListener("visibilitychange", refresh)
  }, [loadedAt])

  // Apply a local change only once the database accepted it. Returns the error message, "" on success.
  async function save<R extends Result>(op: PromiseLike<R>, apply: (res: R) => void) {
    const res = await op
    if (res.error?.code === "23503" || res.error?.code === "42501") {
      // FK or RLS violation: the course or assignment was deleted, or the user lost creator access, after this page loaded
      setReloads((n) => n + 1)
      return "That was just deleted, or you no longer have access to it. Your view has been refreshed."
    }
    if (res.error) return res.error.message
    apply(res)
    return ""
  }
  // Same, for changes made outside the dialog: the error shows above the page.
  async function run<R extends Result>(op: PromiseLike<R>, apply: (res: R) => void) {
    setError(await save(op, apply))
  }

  function toggleDone(id: string) {
    const on = !data.done.has(id)
    return save(db.setDone(id, on), () =>
      setData((d) => {
        const done = new Set(d.done)
        if (on) done.add(id)
        else done.delete(id)
        return { ...d, done }
      }),
    )
  }

  if (me === undefined) return null
  if (me === null) return <Welcome onPasswordNotSaved={() => setRecovering(true)} />
  if (recovering) return <NewPassword />

  const canCreate = data.isCreator // only accounts the owner added to `creators`

  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month + n, 1))
    setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() })
  }
  const monthLabel = formatDay(`${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-01`, { month: "long", year: "numeric" })
  const courseName = (id: string) => data.courses.find((c) => c.id === id)?.name ?? "Unknown course"
  const editAssignment = (item: Assignment) => setTarget({ kind: "assignment", item })
  const editNote = (item: Note) => setTarget({ kind: "note", item })
  // Owning a course isn't enough: a creator removed from `creators` loses write access, so they get read-only views.
  const owned = canCreate ? data.courses.filter((c) => c.ownerId === me.id) : []
  // Users see every course they enrolled in, but change only the ones they own.
  const readOnly = target !== null && target.kind !== "new" && !owned.some((c) => c.id === target.item.courseId)

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 px-3 py-6 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold">Cohort Assignments</h1>
          <p className="text-xs text-muted-foreground">All times Eastern (ET)</p>
        </div>
        <div className="flex rounded-lg bg-muted p-1">
          <Button size="sm" variant={view === "calendar" ? "outline" : "ghost"} onClick={() => setView("calendar")}>
            <CalendarDays /> Calendar
          </Button>
          <Button size="sm" variant={view === "upcoming" ? "outline" : "ghost"} onClick={() => setView("upcoming")}>
            <List /> Upcoming
          </Button>
          <Button size="sm" variant={view === "courses" ? "outline" : "ghost"} onClick={() => setView("courses")}>
            <BookOpen /> Courses
          </Button>
        </div>
        {canCreate && (
          <Button onClick={() => setTarget({ kind: "new", date: today })}>
            <Plus /> New
          </Button>
        )}
        <span className="text-sm text-muted-foreground">{me.label}</span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => db.supabase.auth.signOut()}
        >
          <LogOut /> Sign out
        </Button>
      </header>
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {!loadedAt ? (
        !error && <p className="py-12 text-center text-muted-foreground">Loading…</p>
      ) : view === "courses" ? (
        <CoursesView
          courses={data.courses}
          resources={data.resources}
          assignments={data.assignments}
          done={data.done}
          userId={me.id}
          canCreate={canCreate}
          // The database trigger enrolls the creator in their new course.
          onAddCourse={(c) => save(db.addCourse(c), () => setData((d) => ({ ...d, courses: [...d.courses, c] })))}
          onDeleteCourse={(id) =>
            run(db.deleteCourse(id, data.resources.filter((r) => r.courseId === id)), () => setData((d) => dropCourse(d, id)))
          }
          onEnroll={(id) => save(db.enroll(id), () => setReloads((n) => n + 1))}
          onUnenroll={(id) => run(db.unenroll(id), () => setData((d) => dropCourse(d, id)))}
          onEditAssignment={editAssignment}
          onAddResource={(r, file) =>
            save(db.addResource(me.id, r, file), ({ resource }) => setData((d) => ({ ...d, resources: [...d.resources, resource] })))
          }
          onDeleteResource={(r) => run(db.deleteResource(r), () => setData((d) => ({ ...d, resources: d.resources.filter((x) => x.id !== r.id) })))}
        />
      ) : view === "calendar" ? (
        <>
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
              <ChevronLeft />
            </Button>
            <Button size="icon" variant="outline" aria-label="Next month" onClick={() => shiftMonth(1)}>
              <ChevronRight />
            </Button>
            <h2 className="text-lg font-medium">{monthLabel}</h2>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={() => setCursor({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 })}
            >
              Today
            </Button>
          </div>
          <MonthCalendar
            {...cursor}
            today={today}
            assignments={data.assignments}
            notes={data.notes}
            done={data.done}
            courseName={courseName}
            onAdd={canCreate ? (date) => setTarget({ kind: "new", date }) : undefined}
            onEditAssignment={editAssignment}
            onEditNote={editNote}
          />
        </>
      ) : (
        <UpcomingList
          today={today}
          now={new Date().toISOString()}
          assignments={data.assignments}
          notes={data.notes}
          done={data.done}
          courseName={courseName}
          onEditAssignment={editAssignment}
          onEditNote={editNote}
        />
      )}

      <ItemDialog
        target={target}
        courses={readOnly ? data.courses : owned}
        readOnly={readOnly}
        done={data.done}
        onToggleDone={toggleDone}
        onClose={() => setTarget(null)}
        onSaveAssignment={(a) => save(db.saveAssignment(a), () => setData((d) => ({ ...d, assignments: upsert(d.assignments, a) })))}
        onSaveNote={(n) => save(db.saveNote(n), () => setData((d) => ({ ...d, notes: upsert(d.notes, n) })))}
        onDelete={(kind, id) =>
          save(db.deleteItem(kind, id), () =>
            setData((d) => ({ ...d, assignments: d.assignments.filter((a) => a.id !== id), notes: d.notes.filter((n) => n.id !== id) })),
          )
        }
      />
    </main>
  )
}
