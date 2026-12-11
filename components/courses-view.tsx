"use client"

import { useState } from "react"
import { FileText, Link2, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { type Assignment, type Course, type Resource, courseColor, etDate, etTime, formatDay, groupByWeek, isAllowedFile, isSafeUrl, UPLOAD_EXTS } from "@/lib/tracker"

type Props = {
  courses: Course[]
  resources: Resource[]
  assignments: Assignment[]
  onAddCourse: (c: Course) => void
  onDeleteCourse: (id: string) => void
  onAddResource: (r: Resource) => void
  onDeleteResource: (r: Resource) => void
  onEditAssignment: (a: Assignment) => void
}

export function CoursesView({ courses, resources, assignments, onAddCourse, onDeleteCourse, onAddResource, onDeleteResource, onEditAssignment }: Props) {
  const [selectedId, setSelectedId] = useState(courses[0]?.id)
  const course = courses.find((c) => c.id === selectedId) ?? courses[0]
  const courseResources = resources.filter((r) => r.courseId === course?.id)
  const syllabus = courseResources.filter((r) => r.kind === "syllabus")
  const readings = courseResources.filter((r) => r.kind === "reading")
  const courseAssignments = assignments.filter((a) => a.courseId === course?.id).sort((a, b) => a.due.localeCompare(b.due))
  const now = new Date().toISOString()

  function addCourse(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const opt = (k: string) => String(f.get(k)).trim() || undefined
    const c = { id: crypto.randomUUID(), name: String(f.get("name")).trim(), code: opt("code")?.toUpperCase(), instructor: opt("instructor") }
    if (!c.name) return
    onAddCourse(c)
    setSelectedId(c.id)
    e.currentTarget.reset()
  }

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <aside className="flex flex-col gap-3">
        <nav aria-label="Courses" className="flex flex-col gap-1 rounded-xl border bg-card p-2">
          {courses.length === 0 && <p className="p-2 text-sm text-muted-foreground">No courses yet.</p>}
          {courses.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              aria-current={c.id === course?.id}
              className={cn("flex flex-col rounded-lg px-3 py-2 text-left hover:bg-muted", c.id === course?.id && "bg-muted")}
            >
              <span className="flex items-center gap-2 font-medium">
                <span className={cn("size-2.5 shrink-0 rounded-full border", courseColor(c.name))} />
                {c.name}
              </span>
              {(c.code || c.instructor) && (
                <span className="pl-4.5 text-xs text-muted-foreground">{[c.code, c.instructor].filter(Boolean).join(" · ")}</span>
              )}
            </button>
          ))}
        </nav>
        <form onSubmit={addCourse} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
          <h2 className="text-sm font-semibold">Add course</h2>
          <Input name="name" required placeholder="Course name" aria-label="Course name" />
          <Input name="code" placeholder="Code, e.g. ENGL 201 (optional)" aria-label="Course code" />
          <Input name="instructor" placeholder="Instructor (optional)" aria-label="Instructor" />
          <Button type="submit" size="sm">
            Add course
          </Button>
        </form>
      </aside>

      {course ? (
        <section className="flex flex-col gap-4 rounded-xl border bg-card p-4">
          <header className="flex items-start gap-3">
            <div className="mr-auto">
              {course.code && <p className="text-xs font-semibold tracking-wide text-muted-foreground">{course.code}</p>}
              <h2 className="text-lg font-semibold">{course.name}</h2>
              {course.instructor && <p className="text-sm text-muted-foreground">{course.instructor}</p>}
            </div>
            <CourseDelete course={course} assignmentCount={courseAssignments.length} onDelete={onDeleteCourse} />
          </header>
          <div>
            <h3 className="mb-1 text-sm font-semibold">Assignments</h3>
            {courseAssignments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No assignments yet.</p>
            ) : (
              <ul className="flex flex-col">
                {courseAssignments.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => onEditAssignment(a)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{a.title}</span>
                      {a.due < now && <span className="text-xs font-medium text-destructive">Past due</span>}
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatDay(etDate(a.due))}, {etTime(a.due)} ET
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold">Syllabus</h3>
            <ResourceList items={syllabus} onDelete={onDeleteResource} />
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Readings</h3>
            {readings.length === 0 && <ResourceList items={[]} onDelete={onDeleteResource} />}
            {groupByWeek(readings).map(([week, items]) => (
              <div key={week ?? "none"} className="border-l-2 pl-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{week ? `Week ${week}` : "Other readings"}</h4>
                <ResourceList items={items} onDelete={onDeleteResource} />
              </div>
            ))}
          </div>
          <ResourceForm
            key={course.id}
            courseId={course.id}
            defaultWeek={Math.max(1, ...readings.map((r) => r.week ?? 0))}
            onAdd={onAddResource}
          />
        </section>
      ) : (
        <p className="py-12 text-center text-muted-foreground">Add a course to start its directory.</p>
      )}
    </div>
  )
}

function CourseDelete({ course, assignmentCount, onDelete }: { course: Course; assignmentCount: number; onDelete: (id: string) => void }) {
  // Blocked while assignments point at the course, so deleting can't orphan them.
  const blocked = assignmentCount > 0
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={blocked}
      title={blocked ? `Remove its ${assignmentCount} assignment(s) first` : undefined}
      onClick={() => onDelete(course.id)}
    >
      <Trash2 /> Delete course
    </Button>
  )
}

function ResourceList({ items, onDelete }: { items: Resource[]; onDelete: (r: Resource) => void }) {
  return (
    <div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing uploaded yet.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((r) => {
            const Icon = r.fileName ? FileText : Link2
            return (
              <li key={r.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <a href={r.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
                  {r.title}
                </a>
                {r.fileName && r.fileName !== r.title && <span className="hidden truncate text-xs text-muted-foreground sm:inline">{r.fileName}</span>}
                <button
                  type="button"
                  aria-label={`Remove ${r.title}`}
                  onClick={() => onDelete(r)}
                  className="rounded p-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-background focus-visible:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function ResourceForm({ courseId, defaultWeek, onAdd }: { courseId: string; defaultWeek: number; onAdd: (r: Resource) => void }) {
  const [error, setError] = useState("")
  const [kind, setKind] = useState<Resource["kind"]>("reading")

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const file = f.get("file") as File | null
    const link = String(f.get("url")).trim()
    const title = String(f.get("title")).trim()
    const week = kind === "reading" && f.get("week") ? Number(f.get("week")) : undefined
    const base = { id: crypto.randomUUID(), courseId, kind, week }
    if (file && file.size > 0) {
      if (!isAllowedFile(file.name)) return setError(`Unsupported file type. Allowed: ${UPLOAD_EXTS.join(", ")}`)
      // shortcut: blob URL lives only in this tab, gone on reload; upload to Supabase Storage instead.
      // When shared: sanitize PDFs server-side (strip JavaScript, auto-run actions, attached files), keep only the clean copy,
      // and set the bucket's allowed_mime_types. Client-side checks here are bypassable by the uploader.
      onAdd({ ...base, title: title || file.name, url: URL.createObjectURL(file), fileName: file.name })
    } else if (link) {
      if (!isSafeUrl(link)) return setError("Links must start with http:// or https://")
      onAdd({ ...base, title: title || link, url: link })
    } else {
      return setError("Choose a file or paste a link.")
    }
    setError("")
    e.currentTarget.reset()
  }

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-dashed p-3">
      <h3 className="text-sm font-semibold">Add syllabus or reading</h3>
      <fieldset className="flex gap-4 text-sm">
        <legend className="sr-only">Type</legend>
        <label className="flex items-center gap-1.5">
          <input type="radio" name="kind" checked={kind === "reading"} onChange={() => setKind("reading")} /> Reading
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" name="kind" checked={kind === "syllabus"} onChange={() => setKind("syllabus")} /> Syllabus
        </label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="res-title">Title</Label>
          <Input id="res-title" name="title" placeholder="Defaults to the file name or link" />
        </div>
        {kind === "reading" && (
          <div className="grid gap-1.5">
            <Label htmlFor="res-week">Week</Label>
            <Input id="res-week" name="week" type="number" min={1} max={52} step={1} defaultValue={defaultWeek} placeholder="None" />
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="res-file">Upload a file</Label>
          <Input id="res-file" name="file" type="file" accept={UPLOAD_EXTS.join(",")} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="res-url">or paste a link</Label>
          <Input id="res-url" name="url" type="url" placeholder="https://…" />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="sm" className="justify-self-start">
        Add
      </Button>
    </form>
  )
}
