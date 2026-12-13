// Saves from an out-of-date tab. Run against the local, seeded Supabase: node --env-file=.env.development.local lib/db.test.ts
import assert from "node:assert/strict"
import { addCourse, deleteCourse, deleteItem, saveAssignment, saveNote, supabase } from "./db.ts"

assert.match(process.env.NEXT_PUBLIC_SUPABASE_URL!, /^http:\/\/(127\.0\.0\.1|localhost):/, "this test writes data: local Supabase only")
const { data: auth, error } = await supabase.auth.signInWithPassword({
  email: "prof.smith@yorku.ca",
  password: "password123",
  options: { captchaToken: "XXXX.DUMMY.TOKEN.XXXX" }, // what Cloudflare's test keys accept (see config.toml)
})
assert.ifError(error)
const me = auth.user!.id
const course = { id: crypto.randomUUID(), name: "Save test", code: "TEST 1", ownerId: me }
assert.ifError((await addCourse(course)).error)

const pdf = (name: string) => new File([`%PDF-1.4 ${name}`], name, { type: "application/pdf" })
const exists = async (path: string) => !(await supabase.storage.from("resources").download(path)).error
const id = crypto.randomUUID()
const noteId = crypto.randomUUID()
let path: string | undefined // the current file, for cleanup
try {
  const created = await saveAssignment(me, { id, courseId: course.id, title: "Essay", due: "2026-12-10T12:00:00.000Z" }, pdf("one.pdf"))
  assert.ifError(created.error)
  const stale = created.assignment // what a second tab still shows
  path = stale.storagePath

  const replaced = await saveAssignment(me, stale, pdf("two.pdf"), stale)
  assert.ifError(replaced.error)
  path = replaced.assignment.storagePath
  assert.ok(!(await exists(stale.storagePath!)), "the replaced file is deleted")

  // The second tab changes only the title: the new file stays, and that tab learns about it
  const renamed = await saveAssignment(me, { ...stale, title: "Essay 1" }, undefined, stale)
  assert.ifError(renamed.error)
  assert.equal(renamed.assignment.storagePath, path)
  assert.equal(renamed.assignment.fileName, "two.pdf")
  assert.ok(renamed.assignment.fileUrl)
  assert.ok(await exists(path!))

  const removed = await saveAssignment(me, { ...renamed.assignment, fileName: undefined, storagePath: undefined, fileUrl: undefined }, undefined, renamed.assignment)
  assert.ifError(removed.error)
  assert.equal(removed.assignment.storagePath, undefined)
  assert.ok(!(await exists(path!)), "the removed file is deleted")

  // Deleted in one tab, saved in another: it must stay deleted
  assert.ifError((await deleteItem("assignment", removed.assignment)).error)
  const back = await saveAssignment(me, stale, pdf("three.pdf"), stale)
  path = back.assignment.storagePath
  assert.equal(back.error?.message, "Nothing was saved.")
  assert.ok(!(await exists(path!)), "its upload is cleaned up")

  const note = { id: noteId, courseId: course.id, date: "2026-12-10", text: "No class" }
  assert.ifError((await saveNote(note, true)).error)
  assert.ifError((await saveNote({ ...note, text: "Class is on" }, false)).error)
  assert.ifError((await deleteItem("note", note)).error)
  assert.equal((await saveNote(note, false)).error?.code, "42501")
  console.log("save tests passed")
} finally {
  if (path) await supabase.storage.from("resources").remove([path])
  await supabase.from("assignments").delete().eq("id", id)
  await deleteCourse(course.id, [])
  await supabase.auth.signOut({ scope: "local" })
}
