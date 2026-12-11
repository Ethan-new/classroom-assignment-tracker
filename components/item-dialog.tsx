"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { type Assignment, type Course, type Note, etDate, etTime24, etToISO } from "@/lib/tracker"

export type DialogTarget =
  | { kind: "new"; date: string }
  | { kind: "assignment"; item: Assignment }
  | { kind: "note"; item: Note }

type Props = {
  target: DialogTarget | null
  courses: Course[]
  onClose: () => void
  onSaveAssignment: (a: Assignment) => void
  onSaveNote: (n: Note) => void
  onDelete: (id: string) => void
}

export function ItemDialog({ target, ...props }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent>{target && <ItemForm key={JSON.stringify(target)} target={target} {...props} />}</DialogContent>
    </Dialog>
  )
}

function ItemForm({ target, courses, onClose, onSaveAssignment, onSaveNote, onDelete }: Props & { target: DialogTarget }) {
  const [type, setType] = useState<"assignment" | "note">(target.kind === "note" ? "note" : "assignment")
  const a = target.kind === "assignment" ? target.item : undefined
  const n = target.kind === "note" ? target.item : undefined
  const date = target.kind === "new" ? target.date : a ? etDate(a.due) : n!.date
  const editing = target.kind !== "new"

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const get = (k: string) => String(f.get(k) ?? "").trim()
    const id = a?.id ?? n?.id ?? crypto.randomUUID()
    if (type === "assignment") {
      onSaveAssignment({
        id,
        title: get("title"),
        courseId: get("course"),
        due: etToISO(get("date"), get("time")),
        description: get("description") || undefined,
      })
    } else {
      onSaveNote({ id, date: get("date"), text: get("text") })
    }
    onClose()
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{editing ? `Edit ${type}` : "Add to calendar"}</DialogTitle>
      </DialogHeader>

      {!editing && (
        <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {(["assignment", "note"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => setType(t)}
              className={cn("rounded-md py-1 text-sm capitalize", type === t ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {type === "assignment" ? (
        <>
          <Field label="Title" id="title">
            <Input id="title" name="title" required defaultValue={a?.title} autoFocus />
          </Field>
          <Field label="Course" id="course">
            {/* native select styled like Input; no Select in components/ui yet */}
            <select
              id="course"
              name="course"
              required
              defaultValue={a?.courseId ?? ""}
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <option value="" disabled>
                {courses.length ? "Choose a course" : "Add a course in the Courses tab first"}
              </option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code ? `${c.code} · ${c.name}` : c.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date" id="date">
              <Input id="date" name="date" type="date" required defaultValue={date} />
            </Field>
            <Field label="Time (ET)" id="time">
              <Input id="time" name="time" type="time" required defaultValue={a ? etTime24(a.due) : "23:59"} />
            </Field>
          </div>
          <Field label="Description" id="description">
            <Textarea id="description" name="description" defaultValue={a?.description} rows={3} />
          </Field>
        </>
      ) : (
        <>
          <Field label="Date" id="date">
            <Input id="date" name="date" type="date" required defaultValue={date} />
          </Field>
          <Field label="Note" id="text">
            <Textarea id="text" name="text" required defaultValue={n?.text} rows={3} placeholder="No class, review session, exam…" autoFocus />
          </Field>
        </>
      )}

      <DialogFooter className="sm:justify-between">
        {editing ? (
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              onDelete((a ?? n)!.id)
              onClose()
            }}
          >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save</Button>
        </div>
      </DialogFooter>
    </form>
  )
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}
