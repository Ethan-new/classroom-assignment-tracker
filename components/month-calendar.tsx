import { Plus, StickyNote } from "lucide-react"
import { cn } from "@/lib/utils"
import { type Assignment, type Note, courseColor, etDate, etTime, formatDay, monthGrid, shortTime } from "@/lib/tracker"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

type Props = {
  year: number
  month: number
  today: string
  assignments: Assignment[]
  notes: Note[]
  done: Set<string>
  courseName: (id: string) => string
  onAdd?: (date: string) => void // undefined = read-only
  onEditAssignment: (a: Assignment) => void
  onEditNote: (n: Note) => void
}

export function MonthCalendar({ year, month, today, assignments, notes, done, courseName, onAdd, onEditAssignment, onEditNote }: Props) {
  const byDay = new Map<string, Assignment[]>()
  for (const a of [...assignments].sort((x, y) => x.due.localeCompare(y.due))) {
    const d = etDate(a.due)
    byDay.set(d, [...(byDay.get(d) ?? []), a])
  }
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b bg-muted/50 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      {monthGrid(year, month).map((week) => (
        <div key={week[0]} className="grid grid-cols-7 border-b last:border-b-0">
          {week.map((day) => {
            const inMonth = day.startsWith(monthPrefix)
            const dayNotes = notes.filter((n) => n.date === day)
            return (
              <div
                key={day}
                onClick={(e) => e.target === e.currentTarget && onAdd?.(day)}
                className={cn(
                  "group flex min-h-28 min-w-0 flex-col gap-1 border-r p-1 last:border-r-0 sm:p-1.5",
                  !inMonth && "bg-muted/30",
                  onAdd && "cursor-pointer",
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-xs",
                      !inMonth && "text-muted-foreground",
                      day === today && "bg-primary font-semibold text-primary-foreground",
                    )}
                  >
                    {Number(day.slice(8))}
                  </span>
                  {onAdd && <button
                    type="button"
                    aria-label={`Add on ${formatDay(day, { month: "long", day: "numeric" })}`}
                    onClick={() => onAdd(day)}
                    className="rounded p-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100"
                  >
                    <Plus className="size-3.5" />
                  </button>}
                </div>
                {dayNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onEditNote(n)}
                    title={`${courseName(n.courseId)}: ${n.text}`}
                    className="flex items-start gap-1 rounded px-1 text-left text-[11px] italic leading-tight text-muted-foreground hover:bg-muted"
                  >
                    <StickyNote className="mt-px size-3 shrink-0" />
                    <span className="line-clamp-2">{n.text}</span>
                  </button>
                ))}
                {byDay.get(day)?.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onEditAssignment(a)}
                    title={`${courseName(a.courseId)}: ${a.title}, due ${etTime(a.due)} ET`}
                    className={cn("truncate rounded border px-1 py-0.5 text-left text-[11px] leading-tight", courseColor(courseName(a.courseId)), done.has(a.id) && "line-through opacity-60")}
                  >
                    <span className="hidden font-medium sm:inline">{shortTime(a.due)} · </span>
                    {a.title}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
