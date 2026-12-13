import { StickyNote } from "lucide-react"
import { cn } from "@/lib/utils"
import { type Assignment, type Note, courseColor, daysBetween, etDate, etTime, formatDay } from "@/lib/tracker"

type Props = {
  today: string
  now: string
  assignments: Assignment[]
  notes: Note[]
  done: Set<string>
  courseName: (id: string) => string
  onEditAssignment: (a: Assignment) => void
  onEditNote: (n: Note) => void
}

function relative(today: string, date: string) {
  const n = daysBetween(today, date)
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : `in ${n} days`
}

export function UpcomingList({ today, now, assignments, notes, done, courseName, onEditAssignment, onEditNote }: Props) {
  const sorted = [...assignments].sort((a, b) => a.due.localeCompare(b.due))
  const overdue = sorted.filter((a) => a.due < now && !done.has(a.id))
  const upcoming = sorted.filter((a) => a.due >= now)
  const days = [...new Set([...upcoming.map((a) => etDate(a.due)), ...notes.map((n) => n.date).filter((d) => d >= today)])].sort()

  const row = (a: Assignment, showDate = false) => (
    <li key={a.id}>
      <button
        type="button"
        onClick={() => onEditAssignment(a)}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted"
      >
        <span className={cn("max-w-2/5 shrink-0 truncate rounded border px-1.5 py-0.5 text-xs font-medium", courseColor(courseName(a.courseId)))}>{courseName(a.courseId)}</span>
        <span className={cn("min-w-0 flex-1 truncate font-medium", done.has(a.id) && "text-muted-foreground line-through")}>{a.title}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {showDate && `${formatDay(etDate(a.due))}, `}
          {etTime(a.due)}
        </span>
      </button>
    </li>
  )

  return (
    <div className="flex flex-col gap-6">
      {overdue.length > 0 && (
        <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-2">
          <h2 className="px-3 py-1 text-sm font-semibold text-destructive">Overdue</h2>
          <ul>{overdue.map((a) => row(a, true))}</ul>
        </section>
      )}
      {days.length === 0 && <p className="py-12 text-center text-muted-foreground">Nothing coming up.</p>}
      {days.map((day) => (
        <section key={day} className="rounded-xl border bg-card p-2">
          <h2 className="flex items-baseline gap-2 px-3 py-1 text-sm font-semibold">
            {relative(today, day)}
            <span className="font-normal text-muted-foreground">{formatDay(day)}</span>
          </h2>
          <ul>
            {notes
              .filter((n) => n.date === day)
              .map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => onEditNote(n)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm italic text-muted-foreground hover:bg-muted"
                  >
                    <StickyNote className="size-4 shrink-0" />
                    <span className="not-italic font-medium">{courseName(n.courseId)}:</span>
                    {n.text}
                  </button>
                </li>
              ))}
            {upcoming.filter((a) => etDate(a.due) === day).map((a) => row(a))}
          </ul>
        </section>
      ))}
    </div>
  )
}
