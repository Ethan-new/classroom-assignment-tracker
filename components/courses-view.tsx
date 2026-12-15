"use client"

import { useEffect, useState } from "react"
import { Pencil, Plus, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { type Busy, Field } from "@/components/item-dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { listCourses } from "@/lib/db"
import { type Assignment, type Course, type CourseLabel, type Resource, etDate, etTime, formatDay, groupByWeek, isAllowedFile, isSafeUrl, matchesCourse, UPLOAD_EXTS } from "@/lib/tracker"

type Props = {
  courses: Course[]
  selectedId?: string // undefined = the first course
  resources: Resource[]
  assignments: Assignment[]
  done: Set<string>
  userId: string
  canCreate: boolean // approved creator: may edit the courses they own
  courseOf: (id: string) => CourseLabel
  onSelect: (id: string) => void
  onFindCourse: () => void
  // These resolve to an error message, "" on success; forms keep what was typed until the save succeeds.
  onUpdateCourse: (c: Course) => Promise<string>
  onDeleteCourse: (id: string) => void
  onUnenroll: (courseId: string) => void
  onAddResource: (r: Resource, file?: File) => Promise<string>
  onDeleteResource: (r: Resource) => void
  onAddAssignment: (courseId: string) => void
  onEditAssignment: (a: Assignment) => void
}

export function CoursesView(props: Props) {
  const { courses, selectedId, resources, assignments, done, userId, canCreate, courseOf, onSelect, onFindCourse, onUpdateCourse, onDeleteCourse, onUnenroll, onAddResource, onDeleteResource, onAddAssignment, onEditAssignment } = props
  const course = courses.find((c) => c.id === selectedId) ?? courses[0]
  const canEdit = canCreate && course?.ownerId === userId // a removed creator keeps ownership but not write access
  const courseResources = resources.filter((r) => r.courseId === course?.id)
  const syllabus = courseResources.filter((r) => r.kind === "syllabus")
  const readings = courseResources.filter((r) => r.kind === "reading")
  const courseAssignments = assignments.filter((a) => a.courseId === course?.id).sort((a, b) => a.due.localeCompare(b.due))
  const now = new Date().toISOString()

  function select(id: string) {
    onSelect(id)
    // Phones stack the course under the list, often off screen: bring it into view once it has rendered.
    if (window.matchMedia("(max-width: 767px)").matches) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
      requestAnimationFrame(() => document.getElementById("course")?.scrollIntoView({ behavior }))
    }
  }

  return (
    <div className="appear grid grid-cols-1 gap-8 md:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between pl-3">
            <h2 className="text-sm font-semibold">My courses</h2>
            <Button size="icon-sm" variant="ghost" aria-label="Add a course" title="Add a course" onClick={onFindCourse}>
              <Plus />
            </Button>
          </div>
          {courses.length === 0 && <p className="px-3 pb-2 text-sm text-muted-foreground">No courses yet.</p>}
          <nav aria-label="My courses" className="flex flex-col gap-1">
            {courses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => select(c.id)}
                aria-current={c.id === course?.id}
                className={cn("flex flex-col rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted", c.id === course?.id && "bg-muted")}
              >
                <span className="flex items-start gap-2 text-sm font-medium">
                  <span className={cn("mt-1.75 size-1.5 shrink-0 rounded-full", courseOf(c.id).color)} />
                  {c.name}
                </span>
                <span className="pl-3.5 text-xs text-muted-foreground">{[c.code, c.term, c.instructor].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
          </nav>
        </div>
      </aside>

      {course ? (
        <section key={course.id} id="course" className="appear flex scroll-mt-3 flex-col gap-6 px-3 md:px-0">
          <header className="flex flex-col items-start gap-2 sm:flex-row sm:gap-3">
            <div className="mr-auto">
              <h2 className="text-lg font-semibold">{course.name}</h2>
              <p className="text-sm text-muted-foreground">{[course.code, courseByline(course)].filter(Boolean).join(" · ")}</p>
            </div>
            {canEdit ? (
              <div className="-ml-1.5 flex items-center gap-1 sm:ml-0">
                <CourseEdit course={course} userId={userId} onSave={onUpdateCourse} />
                <CourseDelete course={course} assignmentCount={courseAssignments.length} onDelete={onDeleteCourse} />
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2.5 text-muted-foreground sm:ml-0"
                aria-label="Remove from my courses"
                onClick={() =>
                  confirm(`Remove ${course.code} from your courses? You can add it back any time, and what you marked done is kept.`) && onUnenroll(course.id)
                }
              >
                Remove
              </Button>
            )}
          </header>
          <div>
            <SectionHeader title="Assignments">
              {canEdit && (
                <Button size="icon-sm" variant="ghost" aria-label="Add an assignment" title="Add an assignment" onClick={() => onAddAssignment(course.id)}>
                  <Plus />
                </Button>
              )}
            </SectionHeader>
            {courseAssignments.length === 0 ? (
              <p className="text-sm text-muted-foreground">No assignments yet.</p>
            ) : (
              <ul className="flex flex-col">
                {courseAssignments.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => onEditAssignment(a)}
                      className="-mx-2 flex w-[calc(100%+1rem)] flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted sm:flex-nowrap"
                    >
                      <span className="min-w-0 basis-full font-medium sm:flex-1 sm:basis-0 sm:truncate">{a.title}</span>
                      {done.has(a.id) ? (
                        <span className="text-xs font-medium text-muted-foreground">Done</span>
                      ) : (
                        a.due < now && <span className="text-xs font-medium text-destructive">Overdue</span>
                      )}
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatDay(etDate(a.due))}, {etTime(a.due)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {/* owners see these even when empty, for the + */}
          {(canEdit || syllabus.length > 0) && (
            <div>
              <SectionHeader title="Syllabus">
                {canEdit && <ResourceForm kind="syllabus" courseId={course.id} onAdd={onAddResource} />}
              </SectionHeader>
              {syllabus.length === 0 && <p className="text-sm text-muted-foreground">No syllabus yet.</p>}
              <ResourceList items={syllabus} onDelete={canEdit ? onDeleteResource : undefined} />
            </div>
          )}
          {(canEdit || readings.length > 0) && (
            <div>
              <SectionHeader title="Readings">
                {canEdit && (
                  <ResourceForm
                    kind="reading"
                    courseId={course.id}
                    defaultWeek={Math.max(1, ...readings.map((r) => r.week ?? 0))}
                    onAdd={onAddResource}
                  />
                )}
              </SectionHeader>
              {readings.length === 0 && <p className="text-sm text-muted-foreground">No readings yet.</p>}
              {groupByWeek(readings).map(([week, items]) => (
                <div key={week ?? "none"} className="grid grid-cols-[4rem_minmax(0,1fr)]">
                  <h4 className="py-1.5 text-sm text-muted-foreground">{week ? `Week ${week}` : "Other"}</h4>
                  <ResourceList items={items} onDelete={canEdit ? onDeleteResource : undefined} />
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <NoCourses onFindCourse={onFindCourse} />
      )}
    </div>
  )
}

function SectionHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </div>
  )
}

const courseByline = (c: Course) => [c.term, c.instructor, c.creator && `Created by ${c.creator}`].filter(Boolean).join(" · ")

export function NoCourses({ onFindCourse }: { onFindCourse: () => void }) {
  return (
    <section className="appear flex flex-col items-center px-6 py-16 text-center">
      <h2 className="font-semibold">Add your first course</h2>
      <p className="mt-1 text-sm text-muted-foreground">Its due dates, notes and readings will show up here.</p>
      <Button className="mt-4" onClick={onFindCourse}>
        Add a course
      </Button>
    </section>
  )
}

function CourseEdit({ course, userId, onSave }: { course: Course; userId: string; onSave: (c: Course) => Promise<string> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Edit course" title="Edit course" />}>
        <Pencil />
      </DialogTrigger>
      <DialogContent>
        <CourseForm course={course} userId={userId} busy={busy} setBusy={setBusy} onSave={onSave} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

type CourseFormProps = { course?: Course; userId: string; onSave: (c: Course) => Promise<string>; onSaved: (id: string) => void } & Busy

/** Dialog content that edits `course`, or creates a new one when there is none. The dialog must not close while `busy`. */
export function CourseForm({ course, userId, busy, setBusy, onSave, onSaved }: CourseFormProps) {
  const [error, setError] = useState("")

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const opt = (k: string) => String(f.get(k)).trim() || undefined
    const c = {
      ...(course ?? { id: crypto.randomUUID(), ownerId: userId }),
      name: String(f.get("name")).trim(),
      code: String(f.get("code")).trim().toUpperCase(),
      instructor: opt("instructor"),
      term: opt("term"),
    }
    if (!c.name || !c.code) return setError("Enter a name and a code.") // `required` accepts spaces only
    setBusy(true)
    const err = await onSave(c)
    setBusy(false)
    setError(err)
    if (!err) onSaved(c.id)
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4">
      <DialogHeader>
        <DialogTitle>{course ? "Edit course" : "Create course"}</DialogTitle>
      </DialogHeader>
      <Field label="Course name" id="course-name">
        <Input id="course-name" name="name" required defaultValue={course?.name} />
      </Field>
      <Field label="Code" id="course-code">
        <Input id="course-code" name="code" required placeholder="ENGL 201" defaultValue={course?.code} />
      </Field>
      <Field label="Instructor (optional)" id="course-instructor">
        <Input id="course-instructor" name="instructor" defaultValue={course?.instructor} />
      </Field>
      <Field label="Term (optional)" id="course-term">
        <Input id="course-term" name="term" placeholder="Fall 2026" defaultValue={course?.term} />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {course ? (busy ? "Saving…" : "Save") : busy ? "Creating…" : "Create course"}
      </Button>
    </form>
  )
}

export function CourseSearch({ enrolled, onEnroll }: { enrolled: Set<string>; onEnroll: (id: string) => Promise<string> }) {
  const [all, setAll] = useState<Course[] | null>(null)
  const [query, setQuery] = useState("")
  const [error, setError] = useState("")
  // Ids sent or saved but not yet in `enrolled` (that waits for the reload), so a second click can't insert twice.
  const [adding, setAdding] = useState<string[]>([])
  const results = all?.filter((c) => matchesCourse(c, query.trim()))

  async function add(id: string) {
    setAdding((ids) => [...ids, id])
    setError("")
    const err = await onEnroll(id)
    if (!err) return
    setAdding((ids) => ids.filter((x) => x !== id))
    setError(err)
  }

  // Mounted each time the dialog opens, so the list is fresh on every open.
  useEffect(() => {
    listCourses().then(setAll, (err: Error) => setError(err.message))
  }, [])

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a course</DialogTitle>
      </DialogHeader>
      <Input
        role="searchbox"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter by code, name, term or instructor"
        aria-label="Filter courses"
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!all && !error && <p className="text-sm text-muted-foreground">Loading courses…</p>}
      {results?.length === 0 && <p className="text-sm text-muted-foreground">{query.trim() ? "No matching courses." : "No courses exist yet."}</p>}
      {results && results.length > 0 && (
        <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {results.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {c.code} · {c.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{courseByline(c) || "No instructor listed"}</span>
              </span>
              {enrolled.has(c.id) || adding.includes(c.id) ? (
                <span className="text-xs text-muted-foreground">Added</span>
              ) : (
                <Button size="sm" variant="outline" onClick={() => add(c.id)}>
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function CourseDelete({ course, assignmentCount, onDelete }: { course: Course; assignmentCount: number; onDelete: (id: string) => void }) {
  const button = { variant: "ghost", size: "icon-sm", className: "text-destructive hover:text-destructive", "aria-label": "Delete course", title: "Delete course" } as const
  // Blocked while it has assignments: deleting would cascade to them and to every student's done marks.
  if (assignmentCount > 0)
    return (
      <Dialog>
        <DialogTrigger render={<Button {...button} />}>
          <Trash2 />
        </DialogTrigger>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Can’t delete {course.code} yet</DialogTitle>
            <DialogDescription>
              To delete this course, first delete its {assignmentCount === 1 ? "assignment" : `${assignmentCount} assignments`}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button />}>OK</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  return (
    <Button
      {...button}
      onClick={() =>
        confirm(`Delete ${course.code} for everyone? Its notes, syllabus and readings (uploaded files too) are removed for good.`) &&
        onDelete(course.id)
      }
    >
      <Trash2 />
    </Button>
  )
}

function ResourceList({ items, onDelete }: { items: Resource[]; onDelete?: (r: Resource) => void }) {
  return (
    <ul className="-mx-2 flex flex-col">
      {items.map((r) => (
        <li key={r.id} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted">
          <a href={r.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
            {r.title}
          </a>
          {r.fileName && r.fileName !== r.title && <span className="hidden truncate text-xs text-muted-foreground sm:inline">{r.fileName}</span>}
          {onDelete && <button
            type="button"
            aria-label={`Remove ${r.title}`}
            onClick={() => confirm(`Remove "${r.title}" for everyone?${r.fileName ? " The uploaded file is deleted for good." : ""}`) && onDelete(r)}
            className="rounded p-1 text-muted-foreground opacity-0 transition group-hover:opacity-100 pointer-coarse:opacity-100 hover:bg-background focus-visible:opacity-100"
          >
            <X className="size-3.5" />
          </button>}
        </li>
      ))}
    </ul>
  )
}

type ResourceFormProps = { kind: Resource["kind"]; courseId: string; defaultWeek?: number; onAdd: (r: Resource, file?: File) => Promise<string> }

/** The + button and the dialog that adds a syllabus or reading. */
function ResourceForm({ kind, courseId, defaultWeek, onAdd }: ResourceFormProps) {
  const label = `Add a ${kind}`
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const file = f.get("file") as File | null
    const link = String(f.get("url")).trim()
    const title = String(f.get("title")).trim()
    const week = kind === "reading" && f.get("week") ? Number(f.get("week")) : undefined
    const base = { id: crypto.randomUUID(), courseId, kind, week }
    let save: () => Promise<string>
    if (file && file.size > 0) {
      if (!isAllowedFile(file.name)) return setError(`Unsupported file type. Allowed: ${UPLOAD_EXTS.join(", ")}`)
      // Bucket's allowed_mime_types enforces this server-side too. Files are served from Supabase's domain, not ours.
      // shortcut: PDFs are stored as uploaded; sanitize server-side (strip JS/auto-run actions) if creators aren't trusted.
      save = () => onAdd({ ...base, title: title || file.name, url: "", fileName: file.name }, file)
    } else if (link) {
      if (!isSafeUrl(link)) return setError("Links must start with http:// or https://")
      save = () => onAdd({ ...base, title: title || link, url: link })
    } else {
      return setError("Choose a file or paste a link.")
    }
    setBusy(true)
    const err = await save()
    setBusy(false)
    setError(err)
    if (!err) setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return // an upload is running: closing would hide its error
        setOpen(o)
        setError("")
      }}
    >
      <DialogTrigger render={<Button size="icon-sm" variant="ghost" aria-label={label} title={label} />}>
        <Plus />
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="grid grid-cols-1 gap-4">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
          </DialogHeader>
          <div className={cn("grid gap-3", kind === "reading" && "sm:grid-cols-[1fr_7rem]")}>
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
          <Button type="submit" disabled={busy}>
            {busy ? "Adding…" : "Add"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
