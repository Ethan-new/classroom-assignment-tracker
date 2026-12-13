"use client"

import { useEffect, useState } from "react"
import { FileText, Link2, LogOut, Plus, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { listCourses } from "@/lib/db"
import { type Assignment, type Course, type Resource, courseColor, etDate, etTime, formatDay, groupByWeek, isAllowedFile, isSafeUrl, matchesCourse, UPLOAD_EXTS } from "@/lib/tracker"

type Props = {
  courses: Course[]
  resources: Resource[]
  assignments: Assignment[]
  done: Set<string>
  userId: string
  canCreate: boolean // approved creator: may create courses, and edit the ones they own
  // These resolve to an error message, "" on success; forms keep what was typed until the save succeeds.
  onAddCourse: (c: Course) => Promise<string>
  onDeleteCourse: (id: string) => void
  onEnroll: (courseId: string) => Promise<string>
  onUnenroll: (courseId: string) => void
  onAddResource: (r: Resource, file?: File) => Promise<string>
  onDeleteResource: (r: Resource) => void
  onEditAssignment: (a: Assignment) => void
}

export function CoursesView(props: Props) {
  const { courses, resources, assignments, done, userId, canCreate, onAddCourse, onDeleteCourse, onUnenroll, onAddResource, onDeleteResource, onEditAssignment } = props
  const [selectedId, setSelectedId] = useState(courses[0]?.id)
  const course = courses.find((c) => c.id === selectedId) ?? courses[0]
  const canEdit = canCreate && course?.ownerId === userId // a removed creator keeps ownership but not write access
  const courseResources = resources.filter((r) => r.courseId === course?.id)
  const syllabus = courseResources.filter((r) => r.kind === "syllabus")
  const readings = courseResources.filter((r) => r.kind === "reading")
  const courseAssignments = assignments.filter((a) => a.courseId === course?.id).sort((a, b) => a.due.localeCompare(b.due))
  const now = new Date().toISOString()
  const [picking, setPicking] = useState(false)
  const [courseError, setCourseError] = useState("")
  const [creating, setCreating] = useState(false)

  async function addCourse(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget // React clears currentTarget once we await
    const f = new FormData(form)
    const opt = (k: string) => String(f.get(k)).trim() || undefined
    const c = { id: crypto.randomUUID(), name: String(f.get("name")).trim(), code: String(f.get("code")).trim().toUpperCase(), instructor: opt("instructor"), term: opt("term"), ownerId: userId }
    if (!c.name || !c.code) return
    setCreating(true)
    const err = await onAddCourse(c)
    setCreating(false)
    setCourseError(err)
    if (err) return
    setSelectedId(c.id)
    form.reset()
  }

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <aside className="flex flex-col gap-3">
        <div className="flex flex-col gap-1 rounded-xl border bg-card p-2">
          <div className="flex items-center justify-between pl-3">
            <h2 className="text-sm font-semibold">My courses</h2>
            <Button size="icon-sm" variant="ghost" aria-label="Add a course" title="Add a course" onClick={() => setPicking(true)}>
              <Plus />
            </Button>
          </div>
          {courses.length === 0 && <p className="px-3 pb-2 text-sm text-muted-foreground">No courses yet.</p>}
        <nav aria-label="My courses" className="flex flex-col gap-1">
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
              <span className="pl-4.5 text-xs text-muted-foreground">{[c.code, c.term, c.instructor].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </nav>
        </div>
        <Dialog open={picking} onOpenChange={setPicking}>
          <DialogContent className="sm:max-w-md">
            {picking && (
              <CourseSearch
                enrolled={new Set(courses.map((c) => c.id))}
                onEnroll={async (id) => {
                  const err = await props.onEnroll(id)
                  if (!err) setSelectedId(id)
                  return err
                }}
              />
            )}
          </DialogContent>
        </Dialog>
        {canCreate && <form onSubmit={addCourse} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
          <h2 className="text-sm font-semibold">Create course</h2>
          <Input name="name" required placeholder="Course name" aria-label="Course name" />
          <Input name="code" required placeholder="Code, e.g. ENGL 201" aria-label="Course code" />
          <Input name="instructor" placeholder="Instructor (optional)" aria-label="Instructor" />
          <Input name="term" placeholder="Term, e.g. Fall 2026 (optional)" aria-label="Term" />
          {courseError && (
            <p role="alert" className="text-sm text-destructive">
              {courseError}
            </p>
          )}
          <Button type="submit" size="sm" disabled={creating}>
            {creating ? "Creating…" : "Create course"}
          </Button>
        </form>}
      </aside>

      {course ? (
        <section className="flex flex-col gap-4 rounded-xl border bg-card p-4">
          <header className="flex items-start gap-3">
            <div className="mr-auto">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground">{course.code}</p>
              <h2 className="text-lg font-semibold">{course.name}</h2>
              {(course.term || course.instructor || course.creator) && (
                <p className="text-sm text-muted-foreground">{courseByline(course)}</p>
              )}
            </div>
            {canEdit ? (
              <CourseDelete course={course} assignmentCount={courseAssignments.length} onDelete={onDeleteCourse} />
            ) : (
              <Button variant="ghost" size="sm" onClick={() => onUnenroll(course.id)}>
                <LogOut /> Remove from my courses
              </Button>
            )}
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
                      {done.has(a.id) ? (
                        <span className="text-xs font-medium text-muted-foreground">Done</span>
                      ) : (
                        a.due < now && <span className="text-xs font-medium text-destructive">Past due</span>
                      )}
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
            <ResourceList items={syllabus} onDelete={canEdit ? onDeleteResource : undefined} />
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Readings</h3>
            {readings.length === 0 && <ResourceList items={[]} onDelete={canEdit ? onDeleteResource : undefined} />}
            {groupByWeek(readings).map(([week, items]) => (
              <div key={week ?? "none"} className="border-l-2 pl-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{week ? `Week ${week}` : "Other readings"}</h4>
                <ResourceList items={items} onDelete={canEdit ? onDeleteResource : undefined} />
              </div>
            ))}
          </div>
          {canEdit && (
            <ResourceForm
              key={course.id}
              courseId={course.id}
              defaultWeek={Math.max(1, ...readings.map((r) => r.week ?? 0))}
              onAdd={onAddResource}
            />
          )}
        </section>
      ) : (
        <p className="py-12 text-center text-muted-foreground">Press + next to My courses to pick a course for your calendar.</p>
      )}
    </div>
  )
}

const courseByline = (c: Course) => [c.term, c.instructor, c.creator && `Created by ${c.creator}`].filter(Boolean).join(" · ")

function CourseSearch({ enrolled, onEnroll }: { enrolled: Set<string>; onEnroll: (id: string) => Promise<string> }) {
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
        autoFocus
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
  // Blocked while it has assignments: deleting would cascade to them and to every student's done marks.
  const blocked = assignmentCount > 0
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={blocked}
      title={blocked ? `Remove its ${assignmentCount} assignment(s) first` : undefined}
      onClick={() =>
        confirm(`Delete ${course.code} for everyone? Its notes, syllabus and readings (uploaded files too) are removed for good.`) &&
        onDelete(course.id)
      }
    >
      <Trash2 /> Delete course
    </Button>
  )
}

function ResourceList({ items, onDelete }: { items: Resource[]; onDelete?: (r: Resource) => void }) {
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
                {onDelete && <button
                  type="button"
                  aria-label={`Remove ${r.title}`}
                  onClick={() => confirm(`Remove "${r.title}" for everyone?${r.fileName ? " The uploaded file is deleted for good." : ""}`) && onDelete(r)}
                  className="rounded p-1 text-muted-foreground opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 hover:bg-background focus-visible:opacity-100"
                >
                  <X className="size-3.5" />
                </button>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function ResourceForm({ courseId, defaultWeek, onAdd }: { courseId: string; defaultWeek: number; onAdd: (r: Resource, file?: File) => Promise<string> }) {
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState<Resource["kind"]>("reading")

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget // React clears currentTarget once we await
    const f = new FormData(form)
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
    if (!err) form.reset()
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
      <Button type="submit" size="sm" className="justify-self-start" disabled={busy}>
        {busy ? "Adding…" : "Add"}
      </Button>
    </form>
  )
}
