"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Menu } from "@base-ui/react/menu"
import { ChevronLeft, ChevronRight, CircleUser } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { FilterMenu, menuItem, menuPopup, NO_FILTER } from "@/components/filter-menu"
import { ItemDialog, type DialogTarget } from "@/components/item-dialog"
import { CourseForm, CourseSearch, CoursesView, NoCourses } from "@/components/courses-view"
import { MonthCalendar } from "@/components/month-calendar"
import { UpcomingList } from "@/components/upcoming-list"
import { AccountForm, NewPassword, Welcome } from "@/components/welcome"
import * as db from "@/lib/db"
import { type Assignment, type Note, courseColors, formatDay, todayET } from "@/lib/tracker"
import { cn } from "@/lib/utils"

type Me = { id: string; label: string }
type Data = Awaited<ReturnType<typeof db.loadAll>>
const EMPTY: Data = { courses: [], assignments: [], notes: [], resources: [], done: new Set(), isCreator: false }
const STALE_MS = 30 * 60_000 // must stay under the signed file links' lifetime in lib/db.ts
type Result = { error: { message: string; code?: string } | null }

const VIEWS = [
  ["calendar", "Calendar"],
  ["upcoming", "Upcoming"],
  ["courses", "Courses"],
] as const
type View = (typeof VIEWS)[number][0]

/** Set while the user still has to choose a password. In localStorage, like the session, so a reload or a new tab can't skip it. */
const RECOVERING = "recovering"
function savedRecovering() {
  try {
    return localStorage.getItem(RECOVERING) !== null
  } catch {
    return false // on the server, or storage is blocked: then a reload signs the user out anyway
  }
}

/** The tab named in the URL hash, so a reload keeps it. Otherwise the calendar, or the list on phones, where it reads better. */
function initialView(): View {
  if (typeof window === "undefined") return "calendar"
  const fromUrl = VIEWS.find(([v]) => `#${v}` === window.location.hash)?.[0]
  return fromUrl ?? (window.matchMedia("(max-width: 639px)").matches ? "upcoming" : "calendar")
}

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
  const thisMonth = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }
  const pathname = usePathname()
  const [me, setMe] = useState<Me | null>() // undefined while the session is being read
  const [data, setData] = useState<Data>(EMPTY)
  const [recovering, setRecovering] = useState(savedRecovering) // signed in with an emailed code, but still has to choose a password
  const [loadedAt, setLoadedAt] = useState(0) // 0 until this user's first load succeeds
  const [reloads, setReloads] = useState(0)
  const [error, setError] = useState("")
  const [view, setView] = useState(initialView)
  const [cursor, setCursor] = useState(thisMonth)
  const [filter, setFilter] = useState(NO_FILTER) // shared by the calendar and upcoming views
  const [target, setTarget] = useState<DialogTarget | null>(null)
  const [itemOpen, setItemOpen] = useState(false)
  const [courseId, setCourseId] = useState<string>() // selected in the Courses tab
  const [picking, setPicking] = useState(false) // the add-course dialog
  const [creating, setCreating] = useState(false) // the create-course dialog, opened from that one
  const [creatingBusy, setCreatingBusy] = useState(false)

  const markRecovering = (on: boolean) => {
    setRecovering(on)
    try {
      if (on) localStorage.setItem(RECOVERING, "1")
      else localStorage.removeItem(RECOVERING)
    } catch {} // see savedRecovering
  }

  useEffect(() => {
    // Fires once on subscribe (INITIAL_SESSION) and again on sign-in/out.
    const { data } = db.supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") markRecovering(true)
      // Not on every missing session: offline, an expired one is reported missing but comes back later.
      else if (event === "USER_UPDATED" || event === "SIGNED_OUT") markRecovering(false)
      const u = session?.user
      setMe(u ? { id: u.id, label: u.email ?? "" } : null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // The session is known now, so the landing page may show again: after signing out, or if the saved session had expired.
  useEffect(() => {
    if (me !== undefined) delete document.documentElement.dataset.session
  }, [me])

  const userId = me?.id
  // Not a router redirect: that would remount Tracker and lose `recovering`.
  useEffect(() => {
    if (!userId || pathname === "/") return
    window.history.replaceState(null, "", "/")
    document.title = "I Hate eClass" // replaceState keeps the sign-in page's title
  }, [userId, pathname])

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

  // Coming back to an old tab: fetch fresh data, and new file links before the old ones expire. Also retries a failed first load, but not one still running.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible" || (loadedAt ? Date.now() - loadedAt < STALE_MS : !error)) return
      setError("") // a previous refresh may have failed while offline
      setReloads((n) => n + 1)
    }
    document.addEventListener("visibilitychange", refresh)
    return () => document.removeEventListener("visibilitychange", refresh)
  }, [loadedAt, error])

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

  if (!me && pathname === "/") return <Welcome /> // also while the session is being read, so the server sends it
  if (me === undefined) return null // not the form: submitted before this script loads, it would put the password in the URL
  if (me === null) return <AccountForm signup={pathname === "/signup"} onPasswordNotSaved={() => markRecovering(true)} />
  if (recovering) return <NewPassword />

  const canCreate = data.isCreator // only accounts the owner added to `creators`

  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month + n, 1))
    setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() })
  }
  const monthLabel = formatDay(`${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-01`, { month: "long", year: "numeric" })
  const now = new Date().toISOString()
  const colors = courseColors(data.courses)
  const courseOf = (id: string) => {
    const c = data.courses.find((c) => c.id === id)
    return { code: c?.code ?? "?", name: c?.name ?? "Unknown course", color: colors.get(id) ?? "" }
  }
  // Ignore a picked course the user has since left, or the filter would match nothing.
  const courseIds = filter.courseIds.filter((id) => data.courses.some((c) => c.id === id))
  const inFilter = (x: { courseId: string }) => !courseIds.length || courseIds.includes(x.courseId)
  const shown = data.assignments.filter(inFilter)
  const filterMenu = <FilterMenu courses={data.courses} courseOf={courseOf} filter={{ ...filter, courseIds }} onChange={setFilter} />
  const showView = (v: View) => {
    setView(v)
    window.history.replaceState(null, "", `#${v}`)
  }
  const openItem = (t: DialogTarget) => {
    setTarget(t)
    setItemOpen(true)
  }
  const editAssignment = (item: Assignment) => openItem({ kind: "assignment", item })
  const editNote = (item: Note) => openItem({ kind: "note", item })
  // Owning a course isn't enough: a creator removed from `creators` loses write access, so they get read-only views.
  const owned = canCreate ? data.courses.filter((c) => c.ownerId === me.id) : []
  // Users see every course they enrolled in, but change only the ones they own.
  const readOnly = target !== null && target.kind !== "new" && !owned.some((c) => c.id === target.item.courseId)

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 px-3 py-6 sm:px-6">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto font-semibold tracking-tight">I Hate eClass</h1>
        {/* phones: the tabs drop to a full-width second row */}
        <nav aria-label="Views" className="order-last flex w-full sm:order-none sm:w-auto">
          {VIEWS.map(([v, label]) => (
            <Button
              key={v}
              size="sm"
              variant="ghost"
              aria-current={view === v ? "page" : undefined}
              className={cn("flex-1 sm:flex-none", view !== v && "text-muted-foreground")}
              onClick={() => showView(v)}
            >
              {label}
            </Button>
          ))}
        </nav>
        <Menu.Root>
          <Menu.Trigger render={<Button size="icon" variant="ghost" aria-label="Account" />}>
            <CircleUser className="size-5" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50">
              <Menu.Popup className={menuPopup}>
                <Menu.Group>
                  <Menu.GroupLabel className="px-2 py-1.5 text-xs text-muted-foreground">{me.label}</Menu.GroupLabel>
                  <Menu.Item
                    // "local": this device only, and it works offline; the default needs the network and signs out every device
                    onClick={() => db.supabase.auth.signOut({ scope: "local" })}
                    className={menuItem}
                  >
                    Sign out
                  </Menu.Item>
                </Menu.Group>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </header>
      {error && (
        <p role="alert" className="appear text-sm text-destructive">
          {error}
        </p>
      )}

      {!loadedAt ? (
        !error && <p className="py-12 text-center text-muted-foreground">Loading…</p>
      ) : view === "courses" ? (
        <CoursesView
          courses={data.courses}
          selectedId={courseId}
          courseOf={courseOf}
          onSelect={setCourseId}
          onFindCourse={() => setPicking(true)}
          resources={data.resources}
          assignments={data.assignments}
          done={data.done}
          userId={me.id}
          canCreate={canCreate}
          onUpdateCourse={(c) => save(db.updateCourse(c), () => setData((d) => ({ ...d, courses: upsert(d.courses, c) })))}
          onDeleteCourse={(id) =>
            run(db.deleteCourse(id, data.resources.filter((r) => r.courseId === id)), () => setData((d) => dropCourse(d, id)))
          }
          onUnenroll={(id) => run(db.unenroll(id), () => setData((d) => dropCourse(d, id)))}
          onAddAssignment={(courseId) => openItem({ kind: "new", date: today, courseId })}
          onEditAssignment={editAssignment}
          onAddResource={(r, file) =>
            save(db.addResource(me.id, r, file), ({ resource }) => setData((d) => ({ ...d, resources: [...d.resources, resource] })))
          }
          onDeleteResource={(r) => run(db.deleteResource(r), () => setData((d) => ({ ...d, resources: d.resources.filter((x) => x.id !== r.id) })))}
        />
      ) : data.courses.length === 0 ? (
        <NoCourses onFindCourse={() => setPicking(true)} />
      ) : view === "calendar" ? (
        <>
          <div className="flex items-center gap-1">
            <h2 className="mr-auto text-lg font-medium">{monthLabel}</h2>
            {filterMenu}
            {(cursor.year !== thisMonth.year || cursor.month !== thisMonth.month) && (
              <Button size="sm" variant="ghost" onClick={() => setCursor(thisMonth)}>
                Today
              </Button>
            )}
            <Button size="icon" variant="ghost" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
              <ChevronLeft />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Next month" onClick={() => shiftMonth(1)}>
              <ChevronRight />
            </Button>
          </div>
          <MonthCalendar
            key={monthLabel} // a new month eases in
            {...cursor}
            today={today}
            now={now}
            assignments={filter.hideDone ? shown.filter((a) => !data.done.has(a.id)) : shown}
            notes={data.notes.filter(inFilter)}
            done={data.done}
            courseOf={courseOf}
            onAdd={owned.length > 0 ? (date) => openItem({ kind: "new", date }) : undefined}
            onEditAssignment={editAssignment}
            onEditNote={editNote}
          />
        </>
      ) : (
        <>
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between pl-3">
            <h2 className="text-lg font-medium">Assignments</h2>
            {filterMenu}
          </div>
          <UpcomingList
            key={String(filter.hideDone)} // forget what was just ticked, so turning the filter on hides it
            today={today}
            now={now}
            assignments={shown}
            hideDone={filter.hideDone}
            done={data.done}
            courseOf={courseOf}
            onToggleDone={async (id) => setError(await toggleDone(id))}
            onEditAssignment={editAssignment}
          />
        </>
      )}

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="sm:max-w-md">
          <CourseSearch
            enrolled={new Set(data.courses.map((c) => c.id))}
            onEnroll={async (id) => {
              const err = await save(db.enroll(id), () => setReloads((n) => n + 1))
              setError(err) // also above the page: the dialog may have been closed by now
              if (!err) setCourseId(id)
              return err
            }}
          />
          {canCreate && (
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2.5 justify-self-start text-muted-foreground"
              onClick={() => {
                setPicking(false)
                setCreating(true)
              }}
            >
              Create course
            </Button>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={creating} onOpenChange={(o) => !creatingBusy && setCreating(o)}>
        <DialogContent>
          <CourseForm
            userId={me.id}
            busy={creatingBusy}
            setBusy={setCreatingBusy}
            // The database trigger enrolls the creator in their new course.
            onSave={(c) => save(db.addCourse(c), () => setData((d) => ({ ...d, courses: [...d.courses, c] })))}
            onSaved={(id) => {
              setCourseId(id)
              setCreating(false)
            }}
          />
        </DialogContent>
      </Dialog>

      <ItemDialog
        open={itemOpen}
        target={target}
        courses={readOnly ? data.courses : owned}
        readOnly={readOnly}
        done={data.done}
        onToggleDone={toggleDone}
        onClose={() => setItemOpen(false)}
        onSaveAssignment={(a, file, old) =>
          save(db.saveAssignment(me.id, a, file, old), ({ assignment }) => setData((d) => ({ ...d, assignments: upsert(d.assignments, assignment) })))
        }
        onSaveNote={(n, isNew) => save(db.saveNote(n, isNew), () => setData((d) => ({ ...d, notes: upsert(d.notes, n) })))}
        onDelete={(kind, item) =>
          save(db.deleteItem(kind, item), () =>
            setData((d) => ({ ...d, assignments: d.assignments.filter((a) => a.id !== item.id), notes: d.notes.filter((n) => n.id !== item.id) })),
          )
        }
      />
    </main>
  )
}
