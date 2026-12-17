"use client"

import { useState } from "react"
import { ChevronDown, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { type Assignment, type Course, type ErrorMessage, type Note, etDate, etTime, etTime24, etToISO, formatDay, splitLinks } from "@/lib/tracker"

export type DialogTarget =
  | { kind: "new"; date: string; courseId?: string } // courseId: preselected in the form
  | { kind: "assignment"; item: Assignment }
  | { kind: "note"; item: Note }

type Props = {
  open: boolean
  target: DialogTarget | null // stays set after closing, so the content is there while the dialog fades out
  courses: Course[]
  readOnly: boolean // the item's course belongs to someone else: view it and track progress, but don't change it
  done: Set<string>
  onToggleDone: (id: string) => Promise<ErrorMessage>
  onClose: () => void
  onSaveAssignment: (a: Assignment, file?: File, old?: Assignment) => Promise<ErrorMessage> // old: before this edit; undefined = new
  onSaveNote: (n: Note, isNew: boolean) => Promise<ErrorMessage>
  onDelete: (kind: "assignment" | "note", item: Assignment | Note) => Promise<ErrorMessage>
}
export type Busy = { busy: boolean; setBusy: (busy: boolean) => void }

type StayOpenProps = { open: boolean; onOpenChange: (open: boolean) => void; children: (state: Busy) => React.ReactNode }

export function StayOpenWhileBusy({ open, onOpenChange, children }: StayOpenProps) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      {children({ busy, setBusy })}
    </Dialog>
  )
}

export function ItemDialog({ open, target, ...props }: Props) {
  return (
    <StayOpenWhileBusy open={open} onOpenChange={(o) => !o && props.onClose()}>
      {(state) => (
        // Not autoFocus: it runs before the dialog notes where focus was, so closing couldn't return it there.
        <DialogContent initialFocus={() => document.getElementById(target?.kind === "note" ? "text" : "title")}>
          {target &&
            (props.readOnly && target.kind !== "new" ? (
              <ItemDetails key={target.item.id} target={target} {...state} {...props} />
            ) : (
              <ItemForm key={JSON.stringify(target)} target={target} {...state} {...props} />
            ))}
        </DialogContent>
      )}
    </StayOpenWhileBusy>
  )
}

/** What students see: the item as text, with their own done mark. */
function ItemDetails({ target, courses, done, busy, setBusy, onToggleDone }: Omit<Props, "open"> & Busy & { target: Exclude<DialogTarget, { kind: "new" }> }) {
  const [error, setError] = useState<ErrorMessage>(null)
  const a = target.kind === "assignment" ? target.item : undefined
  const course = courses.find((c) => c.id === target.item.courseId)
  const text = target.kind === "assignment" ? target.item.description : target.item.text

  async function toggle(id: string) {
    setBusy(true)
    setError(await onToggleDone(id))
    setBusy(false)
  }

  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle className="leading-snug">{a ? a.title : "Note"}</DialogTitle>
        {course && (
          <p className="text-muted-foreground">
            {course.code} · {course.name}
          </p>
        )}
      </DialogHeader>
      <p className="font-medium">
        {target.kind === "assignment" ? `Due ${formatDay(etDate(target.item.due))}, ${etTime(target.item.due)} ET` : formatDay(target.item.date)}
      </p>
      {text && (
        // Only the text scrolls, so the rest stays on screen. tabIndex: Safari can't scroll it by keyboard otherwise.
        <p tabIndex={0} className="max-h-[50dvh] overflow-y-auto rounded-sm break-words whitespace-pre-wrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {splitLinks(text).map((part, i) =>
            i % 2 ? (
              <a key={i} href={part} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
      )}
      {a?.storagePath && <FileLink a={a} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {a && (
        <DialogFooter>
          <Button type="button" disabled={busy} variant={done.has(a.id) ? "outline" : "default"} onClick={() => toggle(a.id)}>
            {done.has(a.id) ? "Mark not done" : "Mark done"}
          </Button>
        </DialogFooter>
      )}
    </>
  )
}

function ItemForm({ target, courses, done, busy, setBusy, onToggleDone, onClose, onSaveAssignment, onSaveNote, onDelete }: Omit<Props, "open"> & Busy & { target: DialogTarget }) {
  const [type, setType] = useState<"assignment" | "note">(target.kind === "note" ? "note" : "assignment")
  const a = target.kind === "assignment" ? target.item : undefined
  const n = target.kind === "note" ? target.item : undefined
  const date = target.kind === "new" ? target.date : a ? etDate(a.due) : n!.date
  const editing = target.kind !== "new"
  const isNote = type === "note" // the other type's fields stay in the form, hidden and disabled, so switching loses nothing typed
  const [error, setError] = useState<ErrorMessage>(null)
  const [keepFile, setKeepFile] = useState(Boolean(a?.storagePath)) // false once its PDF is removed; applied on Save

  async function act(op: () => Promise<ErrorMessage>, close: boolean) {
    setBusy(true)
    const err = await op()
    setBusy(false)
    setError(err)
    if (!err && close) onClose()
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const get = (k: string) => String(f.get(k) ?? "").trim()
    const id = a?.id ?? n?.id ?? crypto.randomUUID()
    const courseId = get("course")
    // `required` accepts spaces only
    if (!get(type === "assignment" ? "title" : "text")) return setError(type === "assignment" ? "Enter a title." : "Enter a note.")
    const picked = f.get("file") as File | null
    const file = picked?.size ? picked : undefined
    if (file && !/\.pdf$/i.test(file.name)) return setError("Only PDF files can be attached.")
    act(
      () =>
        type === "assignment"
          ? onSaveAssignment(
              {
                id,
                title: get("title"),
                courseId,
                due: etToISO(get("date"), get("time")),
                description: get("description") || undefined,
                ...(keepFile && { fileName: a?.fileName, storagePath: a?.storagePath, fileUrl: a?.fileUrl }),
              },
              file,
              a,
            )
          : onSaveNote({ id, courseId, date: get("date"), text: get("text") }, !editing),
      true,
    )
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4">
      <DialogTitle className="sr-only">{editing ? `Edit ${type}` : "Add to calendar"}</DialogTitle>

      {!editing && (
        <div role="radiogroup" aria-label="Type" className="flex gap-4 pr-8">
          {(["assignment", "note"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              disabled={busy}
              onClick={() => setType(t)}
              className={cn("font-medium capitalize transition-colors", type !== t && "text-muted-foreground hover:text-foreground")}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      <fieldset disabled={busy} className="min-w-0">
        {/* pr-8 when editing: the close button sits beside this row */}
        <div className={cn("border-b pb-1 focus-within:border-ring", editing && "pr-8")}>
          <Input id="title" name="title" hidden={isNote} disabled={isNote} aria-label="Title" placeholder="Title" required defaultValue={a?.title} className={cn(bare, "text-lg font-medium md:text-lg")} />
          <Textarea id="text" name="text" hidden={!isNote} disabled={!isNote} aria-label="Note" required defaultValue={n?.text} placeholder="No class, review session, exam…" className={bare} />
        </div>
        <Row label="Course" id="course">
          {/* native select; no Select in components/ui yet */}
          <div className="relative min-w-0 flex-1">
            <select
              id="course"
              name="course"
              required
              defaultValue={(target.kind === "new" ? target.courseId : target.item.courseId) ?? ""}
              className="h-8 w-full min-w-0 appearance-none truncate bg-transparent pr-6 text-base outline-none md:text-sm"
            >
              <option value="" disabled>
                Choose a course
              </option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-2 right-0 size-4 text-muted-foreground" aria-hidden />
          </div>
        </Row>
        <Row label={isNote ? "Date" : "Due (ET)"} id="date">
          <div className="flex min-w-0 flex-wrap gap-x-3">
            <Input id="date" name="date" type="date" required defaultValue={date} className={cn(bare, "w-auto")} />
            <Input name="time" type="time" hidden={isNote} disabled={isNote} aria-label="Time (ET)" required defaultValue={a ? etTime24(a.due) : "23:59"} className={cn(bare, "w-auto")} />
          </div>
        </Row>
        <fieldset hidden={isNote} disabled={isNote} className="min-w-0">
          <div className="border-b py-1 focus-within:border-ring">
            <Textarea name="description" aria-label="Description" placeholder="Description" defaultValue={a?.description} className={cn(bare, "max-h-64 min-h-24")} />
          </div>
          {a && keepFile ? (
            <div className="flex items-center gap-2 pt-2">
              <FileLink a={a} />
              <Button type="button" size="sm" variant="ghost" className="ml-auto text-muted-foreground" aria-label="Remove PDF" onClick={() => setKeepFile(false)}>
                Remove
              </Button>
            </div>
          ) : (
            <Row label="PDF" id="file">
              <Input id="file" name="file" type="file" accept=".pdf" className={cn(bare, "text-muted-foreground")} />
            </Row>
          )}
        </fieldset>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="flex-row flex-wrap justify-between sm:justify-between">
        <div className="flex gap-2">
          {editing && (
            <Button
              type="button"
              variant="ghost"
              className="-ml-2.5 text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() =>
                confirm(a ? `Delete "${a.title}" for everyone? Students' done marks for it are removed too.` : "Delete this note for everyone?") &&
                act(() => onDelete(a ? "assignment" : "note", (a ?? n)!), true)
              }
            >
              Delete
            </Button>
          )}
          {/* everyone tracks their own progress, course owners included */}
          {a && (
            <Button type="button" disabled={busy} variant="ghost" onClick={() => act(() => onToggleDone(a.id), false)}>
              {done.has(a.id) ? "Mark not done" : "Mark done"}
            </Button>
          )}
        </div>
        <Button type="submit" disabled={busy}>
          Save
        </Button>
      </DialogFooter>
    </form>
  )
}

function FileLink({ a }: { a: Assignment }) {
  return (
    <a href={a.fileUrl} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 text-sm font-medium hover:underline">
      <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="truncate">{a.fileName}</span>
    </a>
  )
}

// Takes the box off an Input or Textarea; the row's line darkens on focus instead.
const bare = "resize-none rounded-none border-0 px-0 focus-visible:ring-0 disabled:bg-transparent"

function Row({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b py-1 focus-within:border-ring">
      <Label htmlFor={id} className="h-8 w-20 shrink-0 font-normal text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  )
}

export function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}
