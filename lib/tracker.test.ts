// Run: node lib/tracker.test.ts
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { courseColors, groupByWeek, etDate, etTime24, etToISO, isAllowedFile, isSafeUrl, matchesCourse, monthGrid, shortTime, splitLinks, UPLOAD_EXTS } from "./tracker.ts"

// EST (UTC-5) in winter, EDT (UTC-4) in summer
assert.equal(etToISO("2026-01-15", "09:00"), "2026-01-15T14:00:00.000Z")
assert.equal(etToISO("2026-07-15", "09:00"), "2026-07-15T13:00:00.000Z")
// both sides of the March DST switch
assert.equal(etToISO("2026-03-08", "01:00"), "2026-03-08T06:00:00.000Z")
assert.equal(etToISO("2026-03-08", "12:00"), "2026-03-08T16:00:00.000Z")

// 11:59 PM ET is the next day in UTC but must stay on its ET day
const late = etToISO("2026-12-10", "23:59")
assert.equal(late.slice(0, 10), "2026-12-11")
assert.equal(etDate(late), "2026-12-10")
assert.equal(etTime24(late), "23:59")

// Dec 2026 starts on a Tuesday; grid is full Sun–Sat weeks
const dec = monthGrid(2026, 11)
assert.equal(dec[0][0], "2026-11-29")
assert.equal(dec[0][2], "2026-12-01")
assert.ok(dec.every((w) => w.length === 7))
assert.ok(dec.flat().includes("2026-12-31"))
assert.ok(!dec.at(-1)!.every((d) => d > "2026-12-31"))

// leap February
assert.ok(monthGrid(2028, 1).flat().includes("2028-02-29"))
// Feb 2026 starts Sunday and is exactly 4 weeks
assert.equal(monthGrid(2026, 1).length, 4)

// 8 courses get 8 different colors, a 9th still gets one, and the first course keeps its color as others are added
const nine = Array.from({ length: 9 }, (_, i) => ({ id: String(i), code: `MATH 10${i % 3}` }))
assert.equal(new Set(courseColors(nine.slice(0, 8)).values()).size, 8)
assert.ok(courseColors(nine).get("8"))
assert.equal(courseColors(nine).get("0"), courseColors(nine.slice(0, 1)).get("0"))

assert.deepEqual(splitLinks("Read https://x.y/a?b=1. Then (http://z.w/q)!"), ["Read ", "https://x.y/a?b=1", ". Then (", "http://z.w/q", ")!"])
assert.deepEqual(splitLinks("no links, javascript:alert(1)"), ["no links, javascript:alert(1)"])

console.log("tracker tests passed")
assert.equal(shortTime(etToISO("2026-12-10", "23:59")), "11:59p")
assert.equal(shortTime(etToISO("2026-12-10", "17:00")), "5p")
console.log("shortTime ok")
assert.ok(isSafeUrl("https://example.com/syllabus.pdf"))
assert.ok(!isSafeUrl("javascript:alert(1)"))
assert.ok(!isSafeUrl("data:text/html,hi"))
console.log("isSafeUrl ok")
const r = (id: string, week?: number) => ({ id, courseId: "c", kind: "reading" as const, title: id, url: "https://x.y", week })
assert.deepEqual(
  groupByWeek([r("a", 10), r("b"), r("c", 2), r("d", 10)]).map(([w, items]) => [w, items.map((i) => i.id)]),
  [[2, ["c"]], [10, ["a", "d"]], [null, ["b"]]],
)
console.log("groupByWeek ok")
assert.ok(isAllowedFile("Syllabus.PDF"))
assert.ok(!isAllowedFile("evil.html"))
assert.ok(!isAllowedFile("logo.svg"))
assert.ok(!isAllowedFile("x.pdf.html"))
console.log("isAllowedFile ok")

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
}
const migrations = new URL("../supabase/migrations/", import.meta.url)
const sql = readdirSync(migrations).sort().map((f) => readFileSync(new URL(f, migrations), "utf8")).join("\n")
const bucketTypes = [...sql.matchAll(/allowed_mime_types[^;]*?array\[([^\]]*)\]/g)].at(-1)![1].match(/[\w.+-]+\/[\w.+-]+/g)!
assert.deepEqual([...new Set(UPLOAD_EXTS.map((ext) => MIME[ext]))].sort(), bucketTypes.sort(), "UPLOAD_EXTS and the bucket's allowed_mime_types must match")
console.log("upload types ok")

// course filter: code without the space, name, instructor; empty query matches all
const engl = { id: "1", name: "Intro to Writing", code: "ENGL 201", instructor: "Dr. Lee", ownerId: "u" }
assert.ok(matchesCourse(engl, "engl201"))
assert.ok(matchesCourse(engl, "writing"))
assert.ok(matchesCourse(engl, "lee"))
assert.ok(matchesCourse(engl, ""))
assert.ok(!matchesCourse(engl, "math"))
