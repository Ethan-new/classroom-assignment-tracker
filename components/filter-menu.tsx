import { Menu } from "@base-ui/react/menu"
import { Check, ListFilter } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Course, CourseLabel } from "@/lib/tracker"

export const menuPopup =
  "origin-(--transform-origin) rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-150 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
export const menuItem = "cursor-pointer rounded-md px-2 py-1.5 outline-none data-highlighted:bg-muted"

export type Filter = { courseIds: string[]; hideDone: boolean } // no courseIds = every course
export const NO_FILTER: Filter = { courseIds: [], hideDone: false }

type Props = { courses: Course[]; courseOf: (id: string) => CourseLabel; filter: Filter; onChange: (f: Filter) => void }

export function FilterMenu({ courses, courseOf, filter, onChange }: Props) {
  const count = filter.courseIds.length + (filter.hideDone ? 1 : 0)
  return (
    <Menu.Root>
      <Menu.Trigger
        render={<Button size="sm" variant={count ? "secondary" : "ghost"} aria-label={count ? `Filter, ${count} on` : "Filter"} />}
      >
        <ListFilter />
        Filter{count > 0 && ` · ${count}`}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50">
          <Menu.Popup className={cn(menuPopup, "max-h-(--available-height) w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto")}>
            <Menu.Group>
              <Menu.GroupLabel className="px-2 py-1.5 text-xs text-muted-foreground">Show only</Menu.GroupLabel>
              {courses.map((c) => (
                <CheckItem
                  key={c.id}
                  checked={filter.courseIds.includes(c.id)}
                  onChange={(on) => onChange({ ...filter, courseIds: on ? [...filter.courseIds, c.id] : filter.courseIds.filter((id) => id !== c.id) })}
                >
                  <span className="flex items-center gap-2">
                    <span className={cn("size-1.5 shrink-0 rounded-full", courseOf(c.id).color)} />
                    <span className="truncate">{c.name}</span>
                  </span>
                  {/* sections can share a code and name, so show what tells them apart */}
                  <span className="block truncate pl-3.5 text-xs text-muted-foreground">{[c.code, c.term, c.instructor].filter(Boolean).join(" · ")}</span>
                </CheckItem>
              ))}
            </Menu.Group>
            <Menu.Separator className="my-1 h-px bg-border" />
            <CheckItem checked={filter.hideDone} onChange={(hideDone) => onChange({ ...filter, hideDone })}>
              Hide done
            </CheckItem>
            {count > 0 && (
              <Menu.Item onClick={() => onChange(NO_FILTER)} className={cn(menuItem, "pl-8 text-muted-foreground")}>
                Clear filters
              </Menu.Item>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function CheckItem({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <Menu.CheckboxItem checked={checked} onCheckedChange={onChange} className={cn(menuItem, "flex items-start gap-2")}>
      <span className="mt-0.5 size-4 shrink-0">
        <Menu.CheckboxItemIndicator>
          <Check className="size-4" aria-hidden />
        </Menu.CheckboxItemIndicator>
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </Menu.CheckboxItem>
  )
}
