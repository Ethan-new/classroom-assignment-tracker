// Shapes mirror the future Supabase tables: assignments.due is timestamptz, notes.date is date.
export type Course = {
  id: string
  name: string
  code?: string // e.g. "ENGL 201"
  instructor?: string
}

export type Resource = {
  id: string
  courseId: string
  kind: "syllabus" | "reading"
  title: string
  url: string // https link, or a blob: URL for an uploaded file
  fileName?: string
  week?: number // readings only; undefined = not tied to a week
}

export type Assignment = {
  id: string
  title: string
  courseId: string
  due: string // ISO instant
  description?: string
}

export type Note = {
  id: string
  date: string // YYYY-MM-DD (ET calendar day)
  text: string
}

// Eastern time; Intl switches between EST and EDT on its own.
export const TZ = "America/New_York"

const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" })
const time24Fmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const offsetFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" })

/** ET calendar day ("YYYY-MM-DD") of an instant. */
export const etDate = (iso: string | Date) => dateFmt.format(new Date(iso))
/** ET time label, e.g. "11:59 PM". */
export const etTime = (iso: string) => timeFmt.format(new Date(iso))
/** ET time as "HH:MM" for <input type="time">. */
export const etTime24 = (iso: string) => time24Fmt.format(new Date(iso))
export const todayET = () => etDate(new Date())

/** Minutes ET is offset from UTC at a given instant (-300 for EST, -240 for EDT). */
function etOffset(ms: number) {
  const m = offsetFmt.format(ms).match(/GMT([+-])(\d{2}):(\d{2})/)
  if (!m) return 0
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]))
}

/** Date + time typed in ET -> ISO instant. */
export function etToISO(date: string, time: string) {
  const [y, mo, d] = date.split("-").map(Number)
  const [h, mi] = time.split(":").map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  let ms = wall - etOffset(wall) * 60_000
  ms = wall - etOffset(ms) * 60_000 // re-check in case the guess crossed a DST switch
  return new Date(ms).toISOString()
}

const parse = (date: string) => {
  const [y, m, d] = date.split("-").map(Number)
  return Date.UTC(y, m - 1, d)
}
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const addDays = (date: string, n: number) => fmt(parse(date) + n * 86_400_000)
export const daysBetween = (from: string, to: string) => Math.round((parse(to) - parse(from)) / 86_400_000)

/** Weeks (Sun–Sat) of "YYYY-MM-DD" covering the month; month is 0-based. */
export function monthGrid(year: number, month: number) {
  const first = Date.UTC(year, month, 1)
  const last = Date.UTC(year, month + 1, 0)
  let day = fmt(first - new Date(first).getUTCDay() * 86_400_000)
  const weeks: string[][] = []
  while (parse(day) <= last) {
    const week: string[] = []
    for (let i = 0; i < 7; i++) {
      week.push(day)
      day = addDays(day, 1)
    }
    weeks.push(week)
  }
  return weeks
}

const PALETTE = [
  "bg-sky-100 text-sky-900 border-sky-200",
  "bg-emerald-100 text-emerald-900 border-emerald-200",
  "bg-amber-100 text-amber-900 border-amber-200",
  "bg-rose-100 text-rose-900 border-rose-200",
  "bg-violet-100 text-violet-900 border-violet-200",
  "bg-teal-100 text-teal-900 border-teal-200",
  "bg-orange-100 text-orange-900 border-orange-200",
  "bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200",
]

export function courseColor(course: string) {
  let h = 0
  for (const c of course.trim().toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

export function sampleData(today = todayET()) {
  const due = (n: number, time = "23:59") => etToISO(addDays(today, n), time)
  const courses: Course[] = [
    { id: "calc", code: "MATH 152", name: "Calculus II", instructor: "Dr. Rivera" },
    { id: "chem", code: "CHEM 101", name: "Chemistry", instructor: "Prof. Okafor" },
    { id: "lit", code: "ENGL 201", name: "English Lit", instructor: "Ms. Chen" },
    { id: "cs", code: "CS 110", name: "Intro to CS", instructor: "Mr. Patel" },
  ]
  const assignments: Assignment[] = [
    { id: "a1", title: "Problem Set 4", courseId: "calc", due: due(-2) },
    { id: "a2", title: "Lab report: titration", courseId: "chem", due: due(0, "17:00") },
    { id: "a3", title: "Reading response ch. 7", courseId: "lit", due: due(1) },
    { id: "a4", title: "Problem Set 5", courseId: "calc", due: due(5) },
    { id: "a5", title: "Group project proposal", courseId: "cs", due: due(3, "12:00"), description: "One page, submit as PDF." },
    { id: "a6", title: "Essay 2 draft", courseId: "lit", due: due(9) },
    { id: "a7", title: "Midterm study guide", courseId: "chem", due: due(12, "09:00") },
    { id: "a8", title: "Recursion exercises", courseId: "cs", due: due(16) },
  ]
  const notes: Note[] = [
    { id: "n1", date: addDays(today, 2), text: "No class: faculty day" },
    { id: "n2", date: addDays(today, 6), text: "Review session 6pm, room 204" },
    { id: "n3", date: addDays(today, 13), text: "Chem midterm" },
  ]
  const resources: Resource[] = [
    { id: "r1", courseId: "lit", kind: "reading", week: 1, title: "Pride and Prejudice (Project Gutenberg)", url: "https://www.gutenberg.org/ebooks/1342" },
    { id: "r2", courseId: "lit", kind: "reading", week: 2, title: "Sense and Sensibility (Project Gutenberg)", url: "https://www.gutenberg.org/ebooks/161" },
  ]
  return { courses, assignments, notes, resources }
}

/** Format a "YYYY-MM-DD" day (no time zone shift), e.g. "Thu, Dec 10". */
export const formatDay = (date: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(parse(date))

/** Compact ET time for calendar chips: "11:59p", "5p". */
export const shortTime = (iso: string) =>
  etTime(iso).replace(":00", "").replace(/\s?([AP])M/, (_, p: string) => p.toLowerCase())

/** Only http(s) links are allowed; blocks javascript: and other schemes in user-entered URLs. */
export const isSafeUrl = (url: string) => /^https?:\/\/\S+$/i.test(url.trim())

/** Readings grouped by week, ascending; readings without a week come last (key null). */
export function groupByWeek(readings: Resource[]) {
  const groups = new Map<number | null, Resource[]>()
  for (const r of readings) groups.set(r.week ?? null, [...(groups.get(r.week ?? null) ?? []), r])
  return [...groups].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity))
}

// Uploads open as same-origin blob: URLs, so HTML/SVG would run script as the app; allow only inert types.
export const UPLOAD_EXTS = [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".gif", ".webp"]
export const isAllowedFile = (name: string) => UPLOAD_EXTS.some((ext) => name.toLowerCase().endsWith(ext))
