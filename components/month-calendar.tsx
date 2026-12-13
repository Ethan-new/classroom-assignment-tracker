import { Plus, StickyNote } from "lucide-react"
import { cn } from "@/lib/utils"
import { type Assignment, type CourseLabel, type Note, etDate, etTime, formatDay, monthGrid, shortTime } from "@/lib/tracker"

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

type Props = {
  year: number
  month: number
  today: string
  now: string
  assignments: Assignment[]
  notes: Note[]
  done: Set<string>
  courseOf: (id: string) => CourseLabel
  onAdd?: (date: string) => void // undefined = read-only
  onEditAssignment: (a: Assignment) => void
  onEditNote: (n: Note) => void
}

export function MonthCalendar({ year, month, today, now, assignments, notes, done, courseOf, onAdd, onEditAssignment, onEditNote }: Props) {
  const byDay = new Map<string, Assignment[]>()
  for (const a of [...assignments].sort((x, y) => x.due.localeCompare(y.due))) {
    const d = etDate(a.due)
    byDay.set(d, [...(byDay.get(d) ?? []), a])
  }
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`

  return (
    <div className="appear">
      <div className="grid grid-cols-7 text-xs text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-1.5 py-2">
            {d}
          </div>
        ))}
      </div>
      {monthGrid(year, month).map((week) => (
        <div key={week[0]} className="grid grid-cols-7 border-t">
          {week.map((day) => {
            const inMonth = day.startsWith(monthPrefix)
            const dayNotes = notes.filter((n) => n.date === day)
            return (
              <div
                key={day}
                onClick={(e) => e.target === e.currentTarget && onAdd?.(day)}
                className={cn(
                  "group flex min-h-28 min-w-0 flex-col gap-1 py-1 sm:pr-2",
                  onAdd && "cursor-pointer",
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-xs",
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
                    className="hidden rounded p-0.5 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100 sm:block"
                  >
                    <Plus className="size-3.5" />
                  </button>}
                </div>
                {dayNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onEditNote(n)}
                    title={`${courseOf(n.courseId).code}: ${n.text}`}
                    aria-label={`Note, ${courseOf(n.courseId).code}: ${n.text}`}
                    className="flex items-start gap-1 rounded px-1 py-1 text-left text-[11px] leading-tight text-muted-foreground transition-colors hover:bg-muted"
                  >
                    <StickyNote className="mt-px size-3 shrink-0" aria-hidden />
                    <span className="hidden sm:line-clamp-2">{n.text}</span>
                  </button>
                ))}
                {byDay.get(day)?.map((a) => {
                  const course = courseOf(a.courseId)
                  const isDone = done.has(a.id)
                  const overdue = !isDone && a.due < now
                  const label = `${course.code}: ${a.title}, due ${etTime(a.due)} ET${isDone ? ", done" : overdue ? ", overdue" : ""}`
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onEditAssignment(a)}
                      title={label}
                      aria-label={label}
                      className={cn("flex min-w-0 items-start gap-0.5 rounded px-0.5 py-1 text-left text-[10px] leading-tight transition-colors hover:bg-muted sm:gap-1.5 sm:px-1 sm:text-xs", isDone && "text-muted-foreground line-through", overdue && "text-destructive")}
                    >
                      <span className={cn("mt-0.75 size-1.5 shrink-0 rounded-full sm:mt-1", course.color, isDone && "opacity-50")} />
                      {/* phone cells fit about 5 letters: show the subject, e.g. "EECS" */}
                      <span className="min-w-0 truncate sm:hidden">{course.code.split(" ")[0]}</span>
                      <span className="hidden min-w-0 sm:block">
                        <span className="block truncate font-medium">{a.title}</span>
                        <span className={cn("block truncate text-[11px]", !overdue && "text-muted-foreground")}>
                          {course.code}
                          {/* tablet cells only fit the code; the red text still marks overdue */}
                          <span className="hidden min-[1100px]:inline"> · {overdue ? "Overdue" : shortTime(a.due)}</span>
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
