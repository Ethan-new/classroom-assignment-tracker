# Known limits

## Add-course picker loads every course

`listCourses()` in `lib/db.ts` fetches the whole course catalog each time the "Add a course" dialog opens, and `CourseSearch` in `components/courses-view.tsx` filters it in the browser (`matchesCourse` in `lib/tracker.ts`).

**Breaks at:** about 1,000 courses. The database API returns at most 1,000 rows (`max_rows`), so courses past that (sorted by code) silently drop out of the list. There's no error.

**Decision (2026-12-10):** leave it. A cohort's catalog should stay well under the limit. Revisit when it nears a few hundred courses.

## File links expire in a tab left open

Links to uploaded files are signed when the data loads and last an hour (`SIGNED_URL_SECONDS` in `lib/db.ts`). Returning to a tab whose data is at least 30 minutes old reloads it, which signs new links.

**Breaks at:** a tab kept in view for over an hour. Its file links stop working until the page is reloaded.

**Upgrade:** sign each link when it's clicked.

## Uploaded PDFs aren't sanitized

PDFs are stored as uploaded, including any scripts or auto-run actions inside them. Only approved creators can upload, and files are served from Supabase's domain, not ours.

**Breaks at:** creators who aren't trusted.

**Upgrade:** strip scripts and auto-run actions on the server.
