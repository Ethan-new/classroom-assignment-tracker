import { createClient } from "@supabase/supabase-js"
import type { Assignment, Course, Note, Resource } from "./tracker"

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local (see .env.example)")
export const supabase = createClient(url, key)

const BUCKET = "resources"
// shortcut: file links are signed when data loads and expire after this. Tracker reloads an old tab when the user returns to
// it, but one kept in view longer needs a manual reload. Upgrade: sign on click.
const SIGNED_URL_SECONDS = 60 * 60

/** The bucket is private: swap each stored path for a signed URL. Storage RLS limits it to files the user can see. */
async function signedUrls(paths: string[]) {
  if (!paths.length) return new Map<string, string>()
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS)
  if (error) {
    console.error("Couldn't sign file links", error) // dead links until the next reload; due dates must still show
    return new Map<string, string>()
  }
  return new Map(data.flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl] as const] : [])))
}
const opt = <T>(v: T | null) => v ?? undefined

type CourseRow = { id: string; name: string; code: string; instructor: string | null; term: string | null; owner_id: string }
type AssignmentRow = { id: string; title: string; course_id: string; due: string; description: string | null; file_name: string | null; storage_path: string | null }
type ResourceRow = {
  id: string
  course_id: string
  kind: Resource["kind"]
  title: string
  url: string
  file_name: string | null
  storage_path: string | null
  week: number | null
}
type NoteRow = { id: string; course_id: string; date: string; text: string }

/** Creators' display names, by user id. RLS returns the user's own row too, so this also tells whether they are one. */
async function creatorNames() {
  const { data, error } = await supabase.from("creators").select("user_id, name")
  if (error) throw error
  return new Map((data as { user_id: string; name: string | null }[]).map((x) => [x.user_id, x.name ?? undefined]))
}

const toCourse = (x: CourseRow, names: Map<string, string | undefined>): Course => ({
  id: x.id,
  name: x.name,
  code: x.code,
  instructor: opt(x.instructor),
  term: opt(x.term),
  ownerId: x.owner_id,
  creator: names.get(x.owner_id),
})

/** The user's enrolled courses with their assignments, resources and notes, the assignments they marked done, and
 * whether the owner approved them to create courses. */
export async function loadAll(userId: string) {
  // Done marks ride along with their assignments: a separate top-level progress query would hit the 1000-row cap.
  const [e, names] = await Promise.all([
    supabase
      .from("enrollments")
      .select("courses(*, assignments(*, progress(assignment_id)), resources(*), notes(*))")
      .eq("user_id", userId)
      .eq("courses.assignments.progress.user_id", userId),
    creatorNames(),
  ])
  if (e.error) throw e.error
  type Row = {
    courses: CourseRow & { assignments: (AssignmentRow & { progress: unknown[] })[]; resources: ResourceRow[]; notes: NoteRow[] }
  }
  const rows = (e.data as unknown as Row[]).map((x) => x.courses).sort((a, b) => a.code.localeCompare(b.code))
  const signed = await signedUrls(rows.flatMap((x) => [...x.resources, ...x.assignments].flatMap((r) => (r.storage_path ? [r.storage_path] : []))))
  return {
    courses: rows.map((x) => toCourse(x, names)),
    assignments: rows.flatMap((x) =>
      // normalize "+00:00" to toISOString() form so string comparisons with `now` stay correct
      x.assignments.map(
        (a): Assignment => ({
          id: a.id,
          title: a.title,
          courseId: a.course_id,
          due: new Date(a.due).toISOString(),
          description: opt(a.description),
          fileName: opt(a.file_name),
          storagePath: opt(a.storage_path),
          fileUrl: a.storage_path ? signed.get(a.storage_path) : undefined,
        }),
      ),
    ),
    resources: rows.flatMap((x) =>
      x.resources.map(
        (r): Resource => ({
          id: r.id,
          courseId: r.course_id,
          kind: r.kind,
          title: r.title,
          url: (r.storage_path && signed.get(r.storage_path)) || r.url,
          fileName: opt(r.file_name),
          storagePath: opt(r.storage_path),
          week: opt(r.week),
        }),
      ),
    ),
    notes: rows.flatMap((x) => x.notes.map((n): Note => ({ id: n.id, courseId: n.course_id, date: n.date, text: n.text }))),
    done: new Set(rows.flatMap((x) => x.assignments.filter((a) => a.progress.length > 0).map((a) => a.id))),
    isCreator: names.has(userId),
  }
}

/** Every course, any creator's, for the add-course picker to filter client-side. */
// shortcut: loads all courses (PostgREST caps at 1000 rows); see KNOWN-LIMITS.md for when and how to switch to server-side search.
export async function listCourses() {
  const [c, names] = await Promise.all([
    supabase.from("courses").select("id, name, code, instructor, term, owner_id").order("code"),
    creatorNames(),
  ])
  if (c.error) throw c.error
  return (c.data as CourseRow[]).map((x) => toCourse(x, names))
}

// enroll and setDone ignore duplicates: the same thing may already have been done in another tab.
export const enroll = (courseId: string) => supabase.from("enrollments").upsert({ course_id: courseId }, { ignoreDuplicates: true })
export const unenroll = (courseId: string) => supabase.from("enrollments").delete().eq("course_id", courseId)

export const setDone = (assignmentId: string, done: boolean) =>
  done
    ? supabase.from("progress").upsert({ assignment_id: assignmentId }, { ignoreDuplicates: true })
    : supabase.from("progress").delete().eq("assignment_id", assignmentId)

export const addCourse = (c: Course) =>
  supabase.from("courses").insert({ id: c.id, name: c.name, code: c.code, instructor: c.instructor ?? null, term: c.term ?? null })

// RLS makes a forbidden update a silent no-op, and updating a deleted row changes nothing: report both as an RLS violation.
const NOTHING_SAVED = { code: "42501", message: "Nothing was saved." }

export async function updateCourse(c: Course) {
  const { data, error } = await supabase
    .from("courses")
    .update({ name: c.name, code: c.code, instructor: c.instructor ?? null, term: c.term ?? null })
    .eq("id", c.id)
    .select("id")
  if (error) return { error }
  return { error: data.length ? null : NOTHING_SAVED }
}

/** Deletes the course's files first, so a failure leaves nothing public that the user thinks is gone. */
export async function deleteCourse(id: string, resources: Resource[]) {
  // The UI blocks this too, but its data may be old, and the delete would cascade to assignments and students' done marks.
  const { count, error } = await supabase.from("assignments").select("id", { count: "exact", head: true }).eq("course_id", id)
  if (error) return { error }
  if (count !== 0) return { error: { message: "This course still has assignments. Reload to see them, then delete them first." } }
  const files = await removeFiles(resources)
  if (files.error) return files
  return deleteById("courses", id)
}

// RLS turns a forbidden delete into a silent no-op (0 rows, no error), e.g. a creator removed mid-session.
async function deleteById(table: "courses" | "assignments" | "notes" | "resources", id: string) {
  const { data, error } = await supabase.from(table).delete().eq("id", id).select("id")
  if (error) return { error }
  return { error: data.length ? null : { message: "Nothing was deleted: you may no longer have permission, or it's already gone. Reload to see the latest." } }
}

/** Uploads the PDF (if any) under the creator's folder, then saves the row. `old` is the assignment before this edit, or
 * undefined for a new one; its file is deleted if this save replaced or removed it. Returns the saved assignment. */
export async function saveAssignment(ownerId: string, a: Assignment, file?: File, old?: Assignment) {
  if (file) {
    // A new path each time, so a failed save leaves the previous file intact.
    const storagePath = `${ownerId}/${crypto.randomUUID()}.pdf`
    const up = await supabase.storage.from(BUCKET).upload(storagePath, file)
    if (up.error) return { error: up.error, assignment: a }
    a = { ...a, fileName: file.name, storagePath }
  }
  const row = { course_id: a.courseId, title: a.title, due: a.due, description: a.description ?? null }
  const fileRow = { file_name: a.fileName ?? null, storage_path: a.storagePath ?? null }
  // This page may be out of date. So not an upsert, which would bring back an assignment deleted in another tab, and the
  // file is written only if this edit changed it, or it would undo a newer file.
  const { data, error } = await (
    old
      ? supabase.from("assignments").update({ ...row, ...(a.storagePath !== old.storagePath && fileRow) }).eq("id", a.id)
      : supabase.from("assignments").insert({ id: a.id, ...row, ...fileRow })
  )
    .select("file_name, storage_path")
    .maybeSingle()
  if (error || !data) {
    if (file) await removeFiles([a]) // don't leave an orphaned file
    return { error: error ?? NOTHING_SAVED, assignment: a }
  }
  // If this fails, the old file stays in storage but students can't read it: no assignment names it any more.
  if (old?.storagePath && old.storagePath !== a.storagePath) await removeFiles([old])
  const storagePath = opt(data.storage_path as string | null) // another tab's file, if it changed there and not here
  if (storagePath !== old?.storagePath) {
    // A failed signing only leaves a dead link until the next reload.
    const fileUrl = storagePath && (await supabase.storage.from(BUCKET).createSignedUrl(storagePath, SIGNED_URL_SECONDS)).data?.signedUrl
    a = { ...a, fileName: opt(data.file_name as string | null), storagePath, fileUrl }
  }
  return { error: null, assignment: a }
}

/** Not an upsert, for the same reason as in saveAssignment. */
export async function saveNote(n: Note, isNew: boolean) {
  const row = { course_id: n.courseId, date: n.date, text: n.text }
  if (isNew) return supabase.from("notes").insert({ id: n.id, ...row })
  const { data, error } = await supabase.from("notes").update(row).eq("id", n.id).select("id")
  if (error) return { error }
  return { error: data.length ? null : NOTHING_SAVED }
}

/** Deletes an assignment's file first, then the row; see deleteCourse. */
export async function deleteItem(kind: "assignment" | "note", item: { id: string; storagePath?: string }) {
  const files = await removeFiles([item])
  if (files.error) return files
  return deleteById(`${kind}s` as const, item.id)
}

/** Uploads the file (if any) under the creator's folder, then saves the row. Returns the saved resource. */
export async function addResource(ownerId: string, r: Resource, file?: File) {
  if (file) {
    // Some browsers don't know .md and send no type, which the bucket rejects.
    if (!file.type && /\.md$/i.test(file.name)) file = new File([file], file.name, { type: "text/markdown" })
    const storagePath = `${ownerId}/${r.id}${file.name.slice(file.name.lastIndexOf("."))}`
    const up = await supabase.storage.from(BUCKET).upload(storagePath, file)
    if (up.error) return { error: up.error, resource: r }
    // The bucket is private, so this URL doesn't open the file; it fills the required url column. Readers get signed URLs.
    r = { ...r, storagePath, url: supabase.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl }
  }
  const { error } = await supabase.from("resources").insert({
    id: r.id,
    course_id: r.courseId,
    kind: r.kind,
    title: r.title,
    url: r.url,
    file_name: r.fileName ?? null,
    storage_path: r.storagePath ?? null,
    week: r.week ?? null,
  })
  if (error && r.storagePath) await supabase.storage.from(BUCKET).remove([r.storagePath]) // don't leave an orphaned file
  if (!error && r.storagePath) {
    const s = await supabase.storage.from(BUCKET).createSignedUrl(r.storagePath, SIGNED_URL_SECONDS)
    if (s.data) r = { ...r, url: s.data.signedUrl } // a failed signing only leaves a dead link until the next reload
  }
  return { error, resource: r }
}

const removeFiles = async (rs: { storagePath?: string }[]) => {
  const paths = rs.flatMap((r) => (r.storagePath ? [r.storagePath] : []))
  return paths.length ? supabase.storage.from(BUCKET).remove(paths) : { error: null }
}

/** Deletes the file first, then the row; see deleteCourse. */
export async function deleteResource(r: Resource) {
  const files = await removeFiles([r])
  if (files.error) return files
  return deleteById("resources", r.id)
}
