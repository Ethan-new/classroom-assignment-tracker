import { useState } from "react"
import { cn } from "@/lib/utils"
import { type Assignment, type CourseLabel, daysBetween, etDate, etTime, formatDay } from "@/lib/tracker"

type Props = {
  today: string
  now: string
  assignments: Assignment[]
  done: Set<string>
  hideDone?: boolean
  courseOf: (id: string) => CourseLabel
  onToggleDone: (id: string) => void
  onEditAssignment: (a: Assignment) => void
}

function dayLabel(today: string, date: string) {
  const n = daysBetween(today, date)
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : formatDay(date)
}

export function UpcomingList({ today, now, assignments, done, hideDone, courseOf, onToggleDone, onEditAssignment }: Props) {
  // Items ticked just now stay listed even where done ones are hidden, so a mis-tap can be undone.
  const [ticked, setTicked] = useState<string[]>([])
  const sorted = [...assignments].sort((a, b) => a.due.localeCompare(b.due))
  const open = (a: Assignment) => !done.has(a.id) || ticked.includes(a.id)
  const overdue = sorted.filter((a) => a.due < now && open(a))
  const upcoming = sorted.filter((a) => a.due >= now && (!hideDone || open(a)))
  const days = [...new Set(upcoming.map((a) => etDate(a.due)))] // in order: upcoming is sorted

  const row = (a: Assignment, showDate = false) => {
    const course = courseOf(a.courseId)
    return (
      <li key={a.id} className="flex items-center rounded-lg transition-colors hover:bg-muted">
        <label className="shrink-0 cursor-pointer p-3">
          <input
            type="checkbox"
            checked={done.has(a.id)}
            onChange={() => {
              setTicked((ids) => [...ids, a.id])
              onToggleDone(a.id)
            }}
            aria-label={`Done: ${a.title}`}
            className="block size-4 cursor-pointer accent-primary"
          />
        </label>
        {/* phones: the title gets its own line, with course and time below */}
        <button
          type="button"
          onClick={() => onEditAssignment(a)}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg py-2 pr-3 text-left sm:flex-nowrap"
        >
          <span className={cn("min-w-0 basis-full text-sm font-medium transition-colors sm:flex-1 sm:basis-0 sm:truncate", done.has(a.id) && "text-muted-foreground line-through")}>
            {a.title}
          </span>
          <span className="flex max-w-1/2 min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className={cn("size-1.5 shrink-0 rounded-full", course.color)} />
            <span className="truncate sm:hidden">{course.code}</span>
            <span className="hidden truncate sm:inline">{course.name}</span>
          </span>
          <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:min-w-16">
            {showDate && `${formatDay(etDate(a.due))}, `}
            {etTime(a.due)}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="appear mx-auto flex w-full max-w-3xl flex-col gap-6">
      {overdue.length > 0 && (
        <section>
          <h3 className="px-3 py-1 text-sm font-semibold text-destructive">Overdue</h3>
          <ul>{overdue.map((a) => row(a, true))}</ul>
        </section>
      )}
      {days.length === 0 && <p className="py-12 text-center text-muted-foreground">Nothing coming up.</p>}
      {days.map((day) => (
        <section key={day}>
          <h3 className="px-3 py-1 text-sm font-semibold">{dayLabel(today, day)}</h3>
          <ul>{upcoming.filter((a) => etDate(a.due) === day).map((a) => row(a))}</ul>
        </section>
      ))}
    </div>
  )
}
