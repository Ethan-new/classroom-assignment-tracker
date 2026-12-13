# Known limits

## Add-course picker loads every course

`listCourses()` in `lib/db.ts` fetches the whole course catalog each time the "Add a course" dialog opens, and `CourseSearch` in `components/courses-view.tsx` filters it in the browser (`matchesCourse` in `lib/tracker.ts`).

**Breaks at:** about 1,000 courses. The database API returns at most 1,000 rows (`max_rows`), so courses past that (sorted by code) silently drop out of the list. There's no error.

**Decision (2026-12-10):** leave it. A cohort's catalog should stay well under the limit. Revisit when it nears a few hundred courses.
