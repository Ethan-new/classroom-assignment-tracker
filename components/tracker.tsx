"use client"

import { useState } from "react"
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, List, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ItemDialog, type DialogTarget } from "@/components/item-dialog"
import { CoursesView } from "@/components/courses-view"
import { MonthCalendar } from "@/components/month-calendar"
import { UpcomingList } from "@/components/upcoming-list"
import { type Assignment, type Note, type Resource, formatDay, sampleData, todayET } from "@/lib/tracker"

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]

// Free the in-memory copy of an uploaded file.
const revoke = (r: Resource) => r.url.startsWith("blob:") && URL.revokeObjectURL(r.url)

export function Tracker() {
  const today = todayET()
  // shortcut: in-memory sample data, resets on reload; replace with Supabase queries.
  const [data, setData] = useState(() => sampleData(today))
  const [view, setView] = useState<"calendar" | "upcoming" | "courses">("calendar")
  const [cursor, setCursor] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 })
  const [target, setTarget] = useState<DialogTarget | null>(null)

  const shiftMonth = (n: number) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month + n, 1))
    setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth() })
  }
  const monthLabel = formatDay(`${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-01`, { month: "long", year: "numeric" })
  const courseName = (id: string) => data.courses.find((c) => c.id === id)?.name ?? "Unknown course"
  const editAssignment = (item: Assignment) => setTarget({ kind: "assignment", item })
  const editNote = (item: Note) => setTarget({ kind: "note", item })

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
        <Button onClick={() => setTarget({ kind: "new", date: today })}>
          <Plus /> New
        </Button>
      </header>

      {view === "courses" ? (
        <CoursesView
          courses={data.courses}
          resources={data.resources}
          assignments={data.assignments}
          onAddCourse={(c) => setData((d) => ({ ...d, courses: [...d.courses, c] }))}
          onDeleteCourse={(id) => {
            data.resources.filter((r) => r.courseId === id).forEach(revoke)
            setData((d) => ({ ...d, courses: d.courses.filter((c) => c.id !== id), resources: d.resources.filter((r) => r.courseId !== id) }))
          }}
          onEditAssignment={editAssignment}
          onAddResource={(r) => setData((d) => ({ ...d, resources: [...d.resources, r] }))}
          onDeleteResource={(r) => {
            revoke(r)
            setData((d) => ({ ...d, resources: d.resources.filter((x) => x.id !== r.id) }))
          }}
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
            courseName={courseName}
            onAdd={(date) => setTarget({ kind: "new", date })}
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
          courseName={courseName}
          onEditAssignment={editAssignment}
          onEditNote={editNote}
        />
      )}

      <ItemDialog
        target={target}
        courses={data.courses}
        onClose={() => setTarget(null)}
        onSaveAssignment={(a) => setData((d) => ({ ...d, assignments: upsert(d.assignments, a) }))}
        onSaveNote={(n) => setData((d) => ({ ...d, notes: upsert(d.notes, n) }))}
        onDelete={(id) =>
          setData((d) => ({ ...d, assignments: d.assignments.filter((a) => a.id !== id), notes: d.notes.filter((n) => n.id !== id) }))
        }
      />
    </main>
  )
}
