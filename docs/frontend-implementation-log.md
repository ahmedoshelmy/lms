# Frontend implementation log

One entry per task from [frontend-roadmap.md](frontend-roadmap.md), newest last.

How validation is run on Windows: tests from `I:\lms` (uppercase drive — see
[frontend-audit.md](frontend-audit.md)), builds with `CI=true npx ng build` when memory is
short.

Baseline (2026-11-24, `fae4016`): build passes, initial bundle 598.33 kB; 7 test files,
78 tests pass.

## P0-01 — Unmarked students are no longer saved as Present

- **What changed:** `markToApiStatus` has no default, so an unmarked child can't become
  Present. `buildRegisterPayload` returns nothing while anyone is unmarked, and the session
  page won't save until everyone is marked. The page shows "N not marked yet" (which jumps to
  them) and a "Not marked" filter pill. The per-student retry after a failed bulk save is
  gone.
- **Why:** finding C-01. A half-marked register was filed with every unmarked child as
  Present, and monthly reports are written from it. The retry fired one request per child
  after any error, including refusals, and dropped the task and assignment marks.
- **Files:** `core/utils/attendance.utils.ts` (+ spec);
  `features/sessions/session-detail/session-detail.component.{ts,html,scss}`.
- **Decision:** block rather than omit. An omitted child would later read as "not in the
  group" rather than "not marked".
- **Validation:** 8 files / 84 tests pass (6 new); production build passes; initial bundle
  unchanged at 598.33 kB.
- **Remaining:** `LmsService.createAttendance` / `updateAttendance` are now unused (kept for
  API stability). The `lms_attendance_*` cache is P0-10.

## P0-02 — A refused session edit no longer looks saved

- **What changed:** on error, the schedule's session panel and the session page now stop
  the spinner and keep the form open. They no longer apply the edit on screen or say
  "Session updated locally (server sync pending)".
- **Why:** finding C-04. Nothing ever synced, so staff acted on a class that hadn't moved.
- **Files:** `features/schedule/session-detail-panel/session-detail-panel.component.ts`
  (+ new spec); `features/sessions/session-detail/session-detail.component.ts`.
- **Validation:** 9 files / 86 tests pass. The new test fails against the old code (checked
  by stashing the fix) and passes with it. Build passes; initial bundle 598.33 kB.
- **Remaining:** the two copies of this save logic are still duplicated (F-09).

## P0-03 — No default student password; the profile stops pretending to save

- **What changed:**
  - **Student form:** it now has a password field. A password is required to create a
    student and optional when editing ("leave blank to keep current"), like the instructor
    form. The `'pass2word'` fallback is gone.
  - **Profile page:** now read-only (name, email, phone, role), with a note to ask an
    administrator for changes. The Security and Preferences tabs, the forms behind them and
    their styles are removed. So is `AuthService.updateProfile`, whose only caller was the
    fake details save.
- **Why:** findings C-02 and C-03 / S-1 and S-3. The student form never asked for a password,
  so _every_ student created there had `pass2word`, which is worse than the audit stated.
  The profile's password change was a 600 ms timer and a success toast.
- **Files:** `features/students/students.component.{ts,html}` (+ new spec);
  `features/profile/profile.component.{ts,html,scss}`; `core/services/auth.service.ts`.
- **Validation:** 10 files / 88 tests pass. The new students test fails against the old code.
  Build passes; initial bundle 598.17 kB.
- **Backend dependency:**
  - Existing students still have `pass2word`. They need resetting; admins can now do that
    from the edit form.
  - The server should reject empty or weak passwords.
  - Self-service profile and password changes need endpoints.

## P0-04 — Schedule analytics counts real classes only

- **What changed:**
  - The tab, renamed "Week in numbers", is built from `summariseWeek` /
    `busiestAndQuietest`. Per day it shows classes, cancellations, instructors teaching and
    teaching hours, all counted from the loaded sessions.
  - The busiest day and the quietest day with classes are computed, and an empty week says
    so.
  - Removed: the hard-coded per-day figures, the "19 Sessions" / "15 Free" headlines, the
    floor of 4 instructors, the "9 hours × every instructor" capacity and free-slot columns,
    and the emojis.
  - The tab is now staff-only (`isStaff`), so students no longer see it.
- **Why:** finding C-05. On any day without sessions the tab showed invented numbers, to
  students too.
- **Decision:** capacity is not estimated here. It's an availability question, and the
  availability views answer it from declared hours.
- **Files:** `core/utils/week-summary.utils.ts` (+ spec);
  `features/schedule/components/schedule-analytics/schedule-analytics.component.ts`;
  `features/schedule/schedule.component.html`.
- **Validation:** 11 files / 93 tests pass (5 new); build passes; initial bundle 596.34 kB.

## P0-05 — Calendar dates are local dates

- **What changed:** new `core/utils/date.utils.ts` provides `toIsoDate`, `toIsoMonth`,
  `todayIsoDate` and `fromIsoDate`. `toIsoDate` moved there from `availability.utils.ts`
  (no other file imported it from the old place). Every `toISOString().slice/split`
  used as a calendar date was replaced, 13 sites in all: Sales trial dates and search start,
  availability defaults and summary month, group dates and the hold default, the standalone
  session date, the time-off range, and both session edit forms. Those two forms also read
  the date input as local midnight instead of UTC.
- **Why:** finding C-07. East of UTC, local midnight is the previous UTC day. Confirmed on
  this machine (Egypt Standard Time): before the fix, a Saturday hold offered
  **Friday 2026-11-27** as its next trial date.
- **Files:** `core/utils/date.utils.ts` (+ spec), `core/utils/availability.utils.ts`,
  `features/sales/sales.component.ts` (+ new spec), and the availability, groups, group
  detail, schedule, standalone-session dialog, session panel and session detail
  components.
- **Validation:** 13 files / 101 tests pass (8 new). The Sales test fails against the old
  code with exactly that Friday. Build passes.
- **Remaining:** the certificate dialog keeps its own correct helper (`localDateInputToIso`);
  merging it is F-08 tidy-up.

## P0-06 — Group detail stops changing things nobody asked it to

- **What changed (group detail, plus the groups list where noted):**
  - **Location:** no more "MOA" default (four places); the field starts empty.
  - **Course removal:** the curriculum tab's trash button no longer drops a saved course
    silently. It opens the existing Remove Course dialog, which lists the classes and
    registers that go with it, and the row leaves the list only after the server confirms.
    Rows added in the same edit and not yet saved still remove directly. The button now has
    an accessible name.
  - **End date (group detail and the groups list):** editing no longer requires an end date,
    which is display-only and derived from the last class. A group with no classes yet sends
    `endDate: null`, and `UpdateGroupPayload.endDate` is now typed `string | null`. Creating
    a group still asks for one.
  - **Garbled text:** 38 double-encoded lines restored (bullets, dashes, "·", "…", emojis)
    in group detail, `courses.component.html`, the standalone-session dialog and the
    `lms.service.ts` section comments. Fragments cut off part-way were dropped.
  - **Fake columns:** "Attendance" and "Progress" columns removed from the group's student
    table. They printed "Enrolled"/"Active" for every child and sorted on fields the API
    doesn't send.
  - **Course-sessions dialog:** shows a real first–last date range instead of
    `[object Object] - [object Object]`.
  - **Tidy-up:** removed the unused `RouterLink` import, the build's only Angular warning.
- **Why:** finding C-08, and the group-detail items in the audit's Admin/Operations section.
- **Files:** `features/groups/group-detail/group-detail.component.{ts,html}` (+ new spec),
  `features/groups/groups.component.ts`, `core/interfaces/Group.ts`,
  `core/services/lms.service.ts` (comments only), `features/courses/courses.component.html`,
  `features/schedule/components/create-standalone-session-dialog/…html`.
- **Validation:**
  - 14 files / 104 tests pass (3 new: no invented location, saving without an end date, a
    saved course goes to the removal dialog). Build passes with no Angular warnings;
    initial bundle 595.71 kB.
  - The "fails on the old code" check could not run here: with the old component restored,
    the new template binding no longer compiles. The old behaviour each test targets is
    visible in the diff.
- **Backend to verify:** the server accepts `endDate: null` on `PUT /groups/{id}`. It returns
  null for these groups, so the field should be nullable; if it isn't, the save is refused
  with a 400 and nothing is written, which is no worse than the blocked form.

## P0-07 — Destructive actions ask first; cancelling always asks why

- **What changed:**
  - **Shared confirmation:** `ConfirmService.ask()` returns a promise, and
    `ConfirmHostComponent` draws it once in the main layout using `p-dialog`. The safe
    button comes first and has focus. Escape or the close icon counts as "no", and a second
    question answers the first with "no".
  - **Sales:** cancelling the release-reason prompt no longer releases the hold. Removing a
    candidate asks first, and its icon button now has an accessible name.
  - **Session edit forms (panel and page):** saving a status of "Cancelled" on a running
    class opens the cancel dialog, which asks the cause and whether to shift, instead of
    filing the cancellation through the plain update. The rule lives in
    `isNewCancellation` (`cancellation.utils.ts`).
  - **Groups list:** "Move forward", "Generate N", "Mark completed" and "Set to N" are
    Admin-only (they call Admin-only endpoints) and ask first. Other roles see "Open".
- **Why:** finding C-09. The app had no shared confirmation pattern.
- **Decision:** this was first built on PrimeNG's `ConfirmDialog`, which pushed the initial
  bundle to 602.11 kB, over the 600 kB warning budget. A stats diff showed +5.5 kB of Angular
  core code pulled in by that one component. Rebuilt on `p-dialog`, which the app already
  uses, the bundle is back to 595.71 kB and the budget is unchanged.
- **Files:** `core/services/confirm.service.ts` (+ spec),
  `shared/components/confirm-host/confirm-host.component.ts` (+ render spec),
  `shared/layouts/main-layout/*`, `core/utils/cancellation.utils.ts` (+ spec),
  `features/sales/sales.component.{ts,html}` (+ spec),
  `features/groups/groups.component.{ts,html}`,
  `features/schedule/session-detail-panel/session-detail-panel.component.ts` (+ spec),
  `features/sessions/session-detail/session-detail.component.ts`.
- **Validation:** 16 files / 113 tests pass (9 new, including a render test of the dialog).
  Build passes with no warnings; initial bundle 595.71 kB.
- **Remaining:** `prompt()` for the release reason stays until W-01. Other destructive
  actions already had their own dialogs; moving them onto `ConfirmService` is D-03.
- **Note for CI (F-06):** `prettier --check` flags every file Git checks out with CRLF
  (`core.autocrlf=true` vs `endOfLine: lf`). It's a line-ending artefact, not formatting.
  Fix with a `.gitattributes` `* text=auto eol=lf`, or check with `--end-of-line auto`.

## P0-08 — Monthly report edits are no longer lost on release or navigation

- **What changed:**
  - "Release to parents" is disabled while there are unsaved edits, with a tooltip, and
    `release()` refuses as a backstop.
  - New reusable `unsavedChangesGuard` (`core/guards/unsaved-changes.guard.ts`, with a
    `HasUnsavedChanges` interface), added to the `evaluations/:studentId/:groupId` route. It
    asks "Leave without saving?" through `ConfirmService`. The report editor also warns on
    `beforeunload` (tab close or reload).
- **Why:** finding C-10. Releasing applied the stored copy over the screen and wiped
  anything typed since the last save, and nothing warned before leaving the editor.
- **Decision:** block rather than auto-save before release. Auto-save would mean choosing
  `save(true)` or `save(false)` for a report already sent to operations, and how the server
  treats each in that state isn't verified. Admins save ("Send to operations"), then
  release.
- **Files:** `core/guards/unsaved-changes.guard.ts` (+ spec), `app.routes.ts`,
  `features/evaluations/evaluation-detail/evaluation-detail.component.{ts,html}`.
- **Validation:** 17 files / 116 tests pass (3 new, guard). Build passes; initial bundle
  596.47 kB. The release block has no component test: it needs a full report fixture, and
  the rule is a direct guard plus a disabled button.
- **Remaining:** the register on `/sessions/:id` can lose unsaved marks the same way. The
  guard can be reused there (W-02).

## P0-09 — The outstanding-work window always has a way out

- **What changed:**
  - **Late registers for non-admins:** the window no longer offers "Mark the register",
    which opened a page locked for them. It says operations will fill the register in, and
    keeps "It didn't happen". Admins, who can take late registers, still get the button.
  - **"Close for now":** appears when everything left is out of the person's hands. It snoozes
    the window (`OperationsService.snoozed`) until reload or sign-out, and new actionable
    work brings it back.
  - **"Sign out":** always in the window's footer, since the window covers the sidebar.
  - **Wording:** the footer no longer promises that an instructor can take a register
    "however late it is". The panel uses `100dvh` so the footer stays on screen on phones.
- **Why:** finding C-06. An instructor with a late register was sent to a locked page, and
  any navigation brought the window back. The only way out was to claim a class that
  happened did not, and sign-out sat underneath the window.
- **Decision (yours):** frontend-only. The server rule is unchanged.
- **Files:** `shared/components/outstanding-work/outstanding-work.component.{ts,html,scss}`
  (+ new spec), `core/services/operations.service.ts`.
- **Validation:** 18 files / 121 tests pass (5 new, rendered). Against the old component the
  three trap tests fail and the two unchanged behaviours pass. Build passes.
- **Follow-up for you (backend question):** the window's original wording and the server's
  `late` flag ("it will be recorded as taken late") suggest the server _accepts_ late
  registers from the teaching instructor. The session page's lock dates from August, three
  months before the window. If the server does accept them, the lock is stale, and unlocking
  it for the teaching instructor (`isLocked` in `session-detail.component.ts`) would let the
  window work as first designed.
- **Remaining:** the window is still not a proper modal for keyboard users (focus is not
  moved into it or kept there) — A-02. Sign-out logic now exists in three places — F-01.

## P0-10 — Students no longer see the class list; no register copies in the browser

- **What changed:**
  - **Session page (`/sessions/:id`):** the attendance stats, class list and register
    controls show only to Admin and Instructor (`isStaff`). A student sees "Your attendance"
    with their own mark, or "Not marked yet".
  - **Attendance cache:** registers are no longer copied into `lms_attendance_*` in
    `localStorage` or merged back on load. `purgeLegacyAttendanceCache` deletes existing
    copies once at startup (in `AppComponent`'s `afterNextRender`, browser only). The
    Settings "Clear Cache" control, now pointless, is removed.
- **Why:** finding C-12 / S-6.
  - Students saw every classmate's name, email and mark, with active Save buttons.
  - The cache held student ids and marks indefinitely and survived sign-out.
  - Its only visible effect was to bring back students who had left the group as
    "Student #id" rows, which the next save then filed marks for.
- **Files:** `features/sessions/session-detail/session-detail.component.{ts,html}`
  (+ new spec), `core/utils/legacy-storage.utils.ts` (+ spec), `app.component.ts`,
  `features/settings/settings.component.ts`.
- **Validation:** 20 files / 124 tests pass (3 new). Against the old page the student test
  fails: the student saw a classmate's name and email. The instructor test passes on both
  versions. Build passes.
- **Backend dependency:** confirm the server refuses attendance writes from students and
  limits what `GET /Schedule/sessions/{id}` returns to them. Hiding it here is presentation
  only.

## P0-11 — The API address is set at build time

- **What changed:**
  - New `src/environments/environment.ts` (production) and `environment.development.ts`,
    swapped in through `fileReplacements` in the `development` configuration of
    `angular.json`. Each holds `apiUrl` and `allowApiUrlOverride`.
  - New `core/config/api-url.ts` `resolveApiUrl()` is the single source, used by both
    `LmsService` and the auth interceptor; each used to hard-code the address and read
    `lms_api_url` separately. In a build that doesn't allow overrides it ignores and removes
    a saved address.
  - `LmsService.setApiUrl` does nothing in production. Settings shows the address read-only
    there and keeps the editor for development builds.
- **Why:** finding C-11 / S-2. Any role could change the API address at runtime in
  production, and the sign-in form and every token followed it.
- **Verified in the built bundle:** the production output contains
  `{production:!0, apiUrl:"https://mv-api.inite.tech/api", allowApiUrlOverride:!1}`.
- **Files:** `src/environments/*` (new), `angular.json`, `core/config/api-url.ts` (+ spec),
  `core/services/lms.service.ts`, `core/interceptors/auth.interceptor.ts`,
  `features/settings/settings.component.ts`.
- **Validation:** 21 files / 128 tests pass (4 new); production build passes; initial bundle
  596.83 kB.
- **Effect on users:** anyone whose production browser had a saved override now talks to
  the built-in API. That's the point, but say so if anyone relied on it for testing; they
  should use a development build.
- **Later (deployment):** to serve several environments from one Docker image, swap this
  for a runtime `config.json` served by nginx. Not needed while there is one API.

## SSR-01 — Unused server-side rendering removed

- **Confirmed unused before deleting:**
  - `angular.json` has no `server`, `ssr`, `outputMode` or `prerender` option, and the
    build produces only `browser/` with an empty `prerendered-routes.json`.
  - Both deployment targets are static: Docker → nginx (`.do/app.yaml`) and `vercel.json`.
  - Nothing outside the SSR files imports `@angular/ssr`, `@angular/platform-server` or
    `express`, and `tsconfig.server.json` isn't referenced by `tsconfig.json`.
  - The `serve:ssr:lms-platform` script pointed at a `server.mjs` the build never produced.
- **What changed:**
  - Deleted `src/server.ts`, `src/main.server.ts`, `src/app/app.config.server.ts`,
    `src/app/app.routes.server.ts` and `tsconfig.server.json`, plus the `serve:ssr` script.
  - `npm uninstall` removed `@angular/ssr`, `@angular/platform-server`, `express` and
    `@types/express`. The lockfile change is removals plus 66 `"dev": true` flags (express
    and friends remain for the dev server); no versions changed.
  - The SSR note in `AGENTS.md` now says the app is client-side only. Its platform-check
    advice stays, so SSR can come back without breakage.
- **Decision (yours):** delete once confirmed unused.
- **Validation:** build output and initial bundle unchanged (596.83 kB), which confirms none
  of it shipped. 21 files / 128 tests pass.
- **Effect on security:** production `npm audit` went from 16 advisories (1 critical) to
  11 (none critical). The critical `proxy-addr` came in through `express`.
- **Left alone:** the Dockerfile's `index.csr.html` copy step and nginx's
  `try_files … /index.csr.html` are harmless SSR-era leftovers; tidy them with R-01.
- **Recommended next (R-03):** the remaining production advisories are against the
  installed Angular 21.2.x itself, including an i18n XSS and a sanitizer bypass through host
  bindings. The current `^21.2.0` ranges already allow 21.2.26, so a patch update within the
  ranges, with a full test and build pass, should clear most of them.

## R-03 — Angular and tooling patched within 21.2.x (moved ahead of Phase 1)

- **What changed:**
  - Angular framework packages 21.2.17 → 21.2.26; `@angular/build` / `@angular/cli`
    21.2.15 → 21.2.31. Patch updates within range for Tailwind 4.3.5, PostCSS 8.5.33,
    PrimeNG 21.1.10, Vitest 4.1.12 and tslib 2.9.1, plus `npm audit fix` without `--force`.
  - Removed the unused `@angular/animations` (F-05). It pinned `@angular/core` to exactly
    21.2.17 and blocked the update.
  - Angular minimums in `package.json` raised to the patched versions (still `^21.2.x`).
  - To re-resolve the pinned Angular set, only the `@angular/*` lockfile entries were
    dropped and resolved again, not the whole lockfile.
  - Prettier was deliberately left at 3.8: a minor bump can reformat files and bury real
    changes.
- **Why:** after SSR-01, the 11 remaining production advisories were against Angular itself
  (i18n XSS, sanitizer bypass through host bindings, router DoS, HttpTransferCache).
- **Result:** `npm audit --omit=dev` finds **0 vulnerabilities** (16 at the audit). All
  dependencies: 17 low/moderate, all in build or dev tooling (esbuild, glob, minimatch;
  52 at the audit).
- **Lockfile review:** 113 versions changed, 37 added, 4 removed. Two major jumps
  (`@hono/node-server`, `content-disposition`) are both inside `@angular/cli`'s MCP SDK,
  dev-only, and chosen by the CLI.
- **Validation:** 21 files / 128 tests pass; production build clean; initial bundle
  596.93 kB.

## F-06 — Line endings, linting and CI

- **What changed:**
  - **Line endings:** `.gitattributes` keeps text files LF in every checkout (repository
    content was already LF). `prettier --check .` now passes across the whole repo; two
    drifted source files were reformatted, and two generated docs artefacts are in
    `.prettierignore`.
  - **ESLint 9** (flat config, `eslint.config.js`): `@eslint/js` + `typescript-eslint` +
    `angular-eslint` 21.4, with template and accessibility rules. **0 errors, 200
    warnings.** Each warning rule is known debt tied to a task: `no-explicit-any` (F-08),
    label association and keyboard support (A-03/A-04), old `*ngIf` (F-05). Each becomes an
    error when its task is done.
  - **Fixed to reach 0 errors:**
    - 21 unused imports and variables;
    - 3 ternaries used as statements;
    - `NotificationService` constructor injection changed to `inject()`;
    - an output named `close` (a DOM event name) renamed to `closed`;
    - an empty interface changed to a type alias.
  - **Deleted:** the dead `user-id.interceptor.ts` (moved forward from F-05).
  - **Rule options:** `!= null` is allowed in templates (deliberate null-or-undefined
    check). PrimeNG's `label` input counts as button content. The confirm dialog's
    `autofocus` on the safe button is allowed explicitly, with the reason.
  - **Scripts:** `lint` and `test:ci`.
  - **CI** (`.github/workflows/ci.yml`): Node 22 → `npm ci` → format check → lint → tests →
    production build, on every push and pull request.
- **Validation:** the same steps run locally all pass: lint 0 errors; 21 files / 128 tests;
  build clean at 596.89 kB.
- **Not verified:** the workflow hasn't run on GitHub; it runs on the first push.

## F-02 — One source of truth for permissions

- **What changed:**
  - **Guard:** `roleGuard` now denies a route with no roles; before, it let everyone in.
  - **`canAccessPath(role, path)`** in `app-navigation.config.ts`, plus
    `AuthService.canAccess(path)`: whether a role may open a path, read from
    `ROUTE_PERMISSIONS`. Unknown paths are refused.
  - **Command palette:**
    - its menu is built with `getMenuItemsForRole`, the same table as the sidebar, replacing
      its own hard-coded list (which sent Sales and students to refused pages, used different
      labels, and kept Settings admin-only);
    - students and groups load only for roles that can open them (`canAccess`);
    - a student result opens that student's page instead of the list.
  - **Links gated with `canAccess`:**
    - group detail: the instructor name, student names and the "view" icon are plain text
      for roles that can't open those pages (instructors used to land on "Access denied");
    - the schedule panel's "Take / View Attendance" link is hidden from students.
- **Why:** findings on fail-open guard and scattered role checks (audit §5 "Roles").
- **Tests (T-02, done here):** a guard spec (allow, deny, deny when no roles, signed-out
  redirect). A navigation spec checks that every route behind `roleGuard` has a
  `ROUTE_PERMISSIONS` entry with matching roles, that `canAccessPath` works for every path
  form, and that no role's menu offers a page that role would be refused.
- **Files:** `core/config/app-navigation.config.ts` (+ spec), `core/guards/role.guard.ts`
  (+ spec), `core/services/auth.service.ts`,
  `shared/components/command-palette/command-palette.component.ts`, group detail and
  schedule panel components (+ spec mocks).
- **Validation:** 23 files / 139 tests pass (11 new); lint 0 errors; build clean at
  597.01 kB.
- **Remaining:** component-level `isAdmin()` checks for _actions_ (as opposed to page
  access) stay as they are. They gate server-side admin operations, not routes.

## F-03 — The latest request wins

- **What changed:**
  - New `core/utils/latest-request.ts`: `latestRequest()` returns a `LatestRequest` whose
    `latest()` operator cancels the previous request of the same kind when a new one starts,
    and cancels on destroy.
  - **Applied to:**
    - schedule week and instructor loads;
    - availability's three per-instructor loads;
    - the session syllabus;
    - monthly reports by month;
    - history filters;
    - activity-log filters and paging;
    - register-compliance months;
    - the Sales slot search;
    - the main load on group, student and instructor detail.
  - The three detail pages' `paramMap` subscriptions now end with the page
    (`takeUntilDestroyed`). They used to stay subscribed after leaving.
- **Why:** finding C-14. Changing week, month or filter quickly let an older, slower
  response land last and overwrite the newer one.
- **Decision:** an operator inserted before each existing `.subscribe` rather than rewriting
  each screen as a stream. Callbacks and loading flags are unchanged, so the diff at each
  site is one line.
- **Files:** `core/utils/latest-request.ts` (+ spec, including the out-of-order case) and the
  eleven components above.
- **Validation:** 24 files / 142 tests pass; tsc clean for the app and specs; lint 0 errors;
  build clean at 597.01 kB.
- **Remaining:** typed search boxes don't debounce. Correctness is covered; fewer requests
  while typing is PF-04.

## F-04 — Consistent error handling

- **What changed:**
  - **Duplicate toasts:** 35 component toasts that repeated the error interceptor's message
    were removed; the interceptor already shows the server's own message. 22 `err`
    parameters left unused were caught by the new lint step and fixed. Validation, PDF,
    clipboard and logic messages were kept (21).
  - **Failures no longer look like empty data:** new shared `app-load-error`, a "Try again"
    state with `role="alert"`, used on:
    - group, student and instructor detail, which were blank on failure;
    - register compliance ("No classes were taught in …");
    - monthly reports ("Nothing to report on …");
    - Sales held slots and pipeline ("Nothing held yet" / "Nobody in the pipeline").

    My Learning and the student home page say the record couldn't be loaded, where they
    said "You are not in a group yet".

  - **Global `ErrorHandler`** (`core/errors/app-error-handler.ts`): logs every uncaught
    error and shows one notice per 5 s at most. It ignores `HttpErrorResponse`, which the
    interceptor reports. It's the hook for monitoring (R-02).

- **Why:** audit §5 Reliability and code quality; `AGENTS.md` forbids duplicate toasts.
- **Mistake caught on the way:** the scripted removal of the group-detail 409 `else` branch
  also removed the `if`'s closing brace. Found on review, fixed, and confirmed by the type
  check.
- **Validation:** 26 files / 146 tests pass (handler spec; a rendered instructor-detail test
  that a failed load shows the error state and "Try again" reloads the same id); lint 0
  errors; build clean at 597.51 kB.

## F-05 — Dead code and unused dependencies removed

Everything below was checked as unused before deletion.

- **Files:** `features/home/*` (never routed or imported), `shared/layouts/auth-layout/*`
  (never used). `core/interceptors/user-id.interceptor.ts` went earlier, in F-06.
- **Packages:** `ngx-toastr` (imported nowhere). `@angular/animations` went earlier, in R-03.
- **Group detail:**
  - three dialogs that nothing could open: Student Details (no opener), Delete Student and
    Edit Total Sessions (their openers had no callers);
  - the session-number override, whose opener had no caller and whose dialog wasn't in the
    template;
  - 25 members only those used. A script removed only members referenced nowhere else,
    re-checking after each pass.
- **Schedule:** the cancel-and-shift modal (opener never called) and its 8 members.
- **Dashboard styles:** 36 rule blocks for 36 class names used in no template or script,
  dynamic class bindings included (22.6 kB → 17.4 kB of source).
- **Templates:** all old `*ngIf`/`*ngFor` converted with Angular's own migration
  (`@angular/core:control-flow`). It also dropped `CommonModule` where unused; the build
  with `strictTemplates` confirms nothing needed was removed. `prefer-control-flow` is now
  a lint error.
- **Validation:** lint 0 errors (warnings 200 → 170); 26 files / 146 tests pass; build clean
  at 597.51 kB.

## F-07 — One school week; instructors matched by id

- **What changed:**
  - **School week:** new `core/utils/week.utils.ts` holds `SCHOOL_WEEK_STARTS_ON = 6`
    (Saturday), `startOfSchoolWeek` and `isSameSchoolWeek`. They replace:
    - the schedule's two Saturday calculations;
    - the session editors' Monday-based `getMonday` / `isSameWeek` (panel and page);
    - the attendance list's Sunday-based "this week".
  - **Instructor matching:**
    - by id in the schedule load filter, the attendance filter and all three matrices;
    - the weekly view's filter holds a name, so it uses an exact, case-insensitive match.

    All of these used to match by substring, so "Ali" matched "Alia".

- **Decision (made for you, easy to change):** the school week starts on **Saturday**, as
  the schedule has always shown it. Change `SCHOOL_WEEK_STARTS_ON` to switch it everywhere.
- **Why:** audit §5 Business logic. Moving a class from Saturday to the Monday of the same
  school week used to start the "future week" cancel-and-shift flow.
- **Validation:** 28 files / 151 tests pass (6 new). The Ali/Alia test fails against the
  old weekly view. Lint 0 errors; build clean.

## F-08 (+ T-03) — The API service encodes its queries and says what it returns

- **What changed:**
  - **Request tests first (T-03):** `lms.service.spec.ts` pins the exact method and URL
    (with query) of every query-building endpoint, written against the old hand-built
    strings.
  - **`HttpParams`:** all 16 hand-built query strings now go through one `query()` helper
    on top of `HttpParams`, so values are encoded. Each method keeps its own skip rules
    (`includeInactive=false` is still sent). The request tests pass unchanged, so the
    server gets exactly the same URLs.
  - **Encoding bug fixed:** a value containing `&` or a space used to split the query and
    invent parameters. A test now covers it; it failed on the old code.
  - **Types:**
    - `Observable<any>` is gone: the two generate endpoints return `{ message?: string }`
      (their callers read it), and the bulk register returns `unknown`;
    - the duplicate `BulkAttendanceItem` interface now comes from `interfaces/Attendance`,
      re-exported for existing imports.
- **Decision:** splitting `LmsService` into per-domain services is deferred to F-09. Done
  now it would touch every consumer without changing behaviour; it belongs with breaking up
  the large components that use it.
- **Validation:** 29 files / 158 tests pass (7 new); lint 0 errors; build clean at
  597.09 kB.

## F-01 — One sign-out routine; other tabs follow

- **What changed:**
  - **`SessionService`** (`core/services/session.service.ts`):
    - `signOut()` tells the server (`POST /auth/logout`), signs out locally and goes to
      `/login`. The sidebar, the "Access denied" page and the outstanding-work window all use
      it, replacing three copies.
    - It **watches the signed-in state**: whenever it turns off, for any reason, it empties
      the notification bell and the outstanding-work state. That covers the interceptor's
      session-expiry path, which used to leave both filled in for the next person.
    - **Cross-tab:** a `storage` listener. Another tab signing out signs this one out too,
      and another tab signing in as a different user reloads this one rather than mix two
      people's permissions.
  - `AUTH_STORAGE_KEY` is exported from `AuthService`. Unused injections and the unused
    `roleIcon` were removed from the sidebar and the unauthorized page.
- **Design note:** the first version had the interceptor call `SessionService`. That pulled
  the bell and operations services into the startup bundle (601.24 kB, over budget) and
  needed two sign-out paths. Watching the signed-in state instead leaves the interceptor
  unchanged and starts `SessionService` from the lazily loaded main layout. The bundle is
  back to 597.10 kB.
- **Held back (backend):** the access token still lives in `localStorage` (S-4). Moving it
  into memory relies on the refresh cookie to restore a session after reload, and I can't
  confirm from here that the cookie is `HttpOnly; Secure; SameSite` and sent cross-site.
  Confirm that and it's a small change.
- **Validation:** 30 files / 163 tests pass (5 new for `SessionService`; the window test was
  updated); lint 0 errors; build clean at 597.10 kB. One run had test workers killed by
  low machine memory (environmental); the rerun was clean.

## F-10 — `AGENTS.md` and README describe the project as it is

- **`AGENTS.md`:**
  - **Removed (wrong):** the `localStorage` fallbacks claim, the missing `progress` and
    `resources` features, the `auth-layout`, "defaults to the OS preference" (it defaults
    to light), the `@theme` claim, and a hex colour in the example that broke the
    document's own rule.
  - **Added:**
    - the real folder layout, environments, ESLint and CI;
    - the single permission table (deny by default) and `canAccess`, plus
      `unsavedChangesGuard`;
    - `HttpParams`, `latestRequest`, `app-load-error`, `ConfirmService`, `SessionService`;
    - the date and school-week utilities;
    - the commands `lint` and `test:ci`, and the Windows drive-letter note;
    - a rule that the checks stay green and fixes come with a failing-first test.
- **README:** replaced the CLI boilerplate with requirements, getting started, checks,
  deployment and links to the docs.

## Phase 1 audit

- **Checks, from a clean tree:** format ✔; lint 0 errors (167 warnings, all tracked debt);
  31 test files / 166 tests ✔; production build ✔ at 597.22 kB (budget 600); production
  `npm audit` finds 0 vulnerabilities.
- **Independent review** of the whole Phase 1 diff, by a reviewer given the code but not
  my reasoning: **no High or Medium problems.** It checked all 35 toast removals against
  the interceptor and `SILENT_STATUSES`, every deleted member, the control-flow migration,
  all 16 query rewrites, every `latestRequest` site, the permission table, `SessionService`
  and the week and id changes.
- **Acted on:**
  - the session page redirected silently when the API answered with an empty body; it now
    says "That class could not be found";
  - when a request never reaches the server (status 0) the interceptor now says "Could not
    reach the server…" instead of "Something went wrong" (`errorMessage`, with tests).
- **Accepted as intended:** Settings no longer appears in the production command palette,
  matching the sidebar, which already hid it there.
- **For the backend to confirm:** that `ScheduleSession.instructorId` is always set, since
  filters now match by id.
- **Environment note:** with low free memory, the full test run can lose workers to
  out-of-memory. Running by folder (`ng test --include 'src/app/core/**/*.spec.ts'`, etc.)
  works. CI on Linux is unaffected.
- **Phase 1 held back, by design:** F-09 (break up large components) waits for Phase 7's
  workflow tests. The token-in-memory part of F-01 waits for the backend's confirmation
  of the refresh cookie.

## D-01 — Colour tokens are Tailwind theme values; `dark:` follows the app's switch

- **What changed (`src/styles.css`):**
  - **Theme:** the light token block is a Tailwind `@theme static` block. Every token still
    exists as the same CSS variable, so all existing `var(--color-…)` uses keep working, and
    each one is now also a utility: `bg-surface`, `text-text-muted`, `border-border`, etc.
    The dark values stay plain CSS outside Tailwind's layers, so they still win.
  - **`dark:`:** `@custom-variant dark` ties the 28 `dark:` classes to `data-theme="dark"`.
    They used to follow the operating system, so an app in light mode on a dark OS showed
    dark-mode colours in places.
  - **Radius tokens:** `--radius-control` (10 px), `--radius-card` (16 px) and
    `--radius-pill`, giving `rounded-card` and friends.
  - **Font stack:** starts with `system-ui`. The `'Inter'` it used to name was never loaded,
    so screens already fell back to the system face.
  - **Cleanup:** removed `--color-role-badge-bg/-text`, which were defined twice in light
    mode (the second pair won).
- **Verified in the built CSS:** each token is emitted once for light (theme layer) and once
  for dark; `dark:` rules compile to `:where([data-theme=dark], [data-theme=dark] *)`.
- **Cost:** +2.5 kB raw (+0.1 kB compressed). Each `dark:` rule now carries its own
  `:where(…)` selector instead of sitting in one `@media` block. Initial bundle 599.69 kB,
  just under the 600 kB warning; D-05 replaces those palette classes and should win it back.
- **Validation:** format ✔; lint 0 errors; 31 files / 166 tests ✔ (run in batches; this
  machine is short of memory); build ✔.

## PF-05 (moved ahead) — The API client leaves the first download

- **What changed:** `AuthService.login()` now posts to `${resolveApiUrl()}/auth/login`
  itself, with `HttpClient`, instead of calling `LmsService.login()`, which is removed.
  `AuthService` is needed at startup by the route guards, so its dependency on `LmsService`
  put the whole API client (11.4 kB) and the slot-search helper in the initial bundle.
  Nothing else at startup imports `LmsService`.
- **Result:** initial bundle 601.59 kB → **589.81 kB**. That was 1.59 kB over the 600 kB
  budget with D-02's preset in place; it's now about 10 kB under.
- **Test:** `auth.service.spec.ts` checks login sends the same request (POST, cookies,
  body) and stores the user.
- **Validation:** 32 files / 167 tests ✔; lint 0 errors; format ✔; build ✔.

## D-02 — PrimeNG in the brand colours; off the deprecated theme package

- **What changed:**
  - **Preset:** new `core/config/prime-preset.ts` `LmsPreset`, i.e. Aura with:
    - the primary button colours (`color`, `contrastColor`, `hoverColor`, `activeColor`)
      bound to `var(--color-primary*)`, for light and dark;
    - a primary 50–950 tint scale running through the brand's own values, used for focus
      rings, selected rows and highlighted options.

    Stock Aura's primary was emerald, so PrimeNG buttons, focus rings, selections and
    checkboxes were green beside the navy brand.

  - **Package:** `@primeng/themes` (deprecated) is replaced by `@primeuix/themes` 2.0.3. It's
    the package `@primeng/themes` was wrapping, at the same version.
  - **No `definePreset()`:** the preset is built with plain object spreads. The helper's
    merge utilities cost 2.5 kB of startup code for three nested overrides.

- **Cost:** the new package's Aura entry is about 1.35 kB larger than the wrapper's, plus
  0.55 kB for the preset. That's why PF-05 was moved ahead.
- **Not yet verified visually:** PrimeNG controls will look navy/blue instead of green.
  It's checked in the Phase 2 audit.
- **Validation:** 32 files / 167 tests ✔; lint 0 errors; build ✔ at 589.81 kB.

## D-04 + D-05 — Dialogs fit phones; components use tokens, not colours

- **D-04, dialogs on phones** (`src/styles.css`, ≤ 640 px): every PrimeNG dialog becomes a
  full-width sheet along the bottom, with top corners rounded, `max-height: 92dvh` (the
  visible height) and the footer clear of the home indicator. One scoped rule instead of
  51 template edits; `!important` overrides the dialogs' inline widths.
- **D-05, palette classes:** all **328 Tailwind palette classes (99 distinct) in 19 files**
  were replaced with token utilities by a script with a reviewed mapping:
  - **Hue → meaning:** red/rose → `error`, amber/orange/yellow → `warning`, green/emerald/
    teal → `success`, blue/sky/indigo → `info`, violet/purple → `session-group`, grey/slate
    → the neutral text, border and surface tokens.
  - **Shade → token:** pale tints → `*-background` (keeping any opacity), mid → base,
    dark text → `*-foreground`, pale borders → base at 25 %.
  - **Solid fills** behind white text → new `--color-{error,success,warning,info}-solid`
    tokens, each ≥ 5:1 against white. The plain error red is 3.8:1. On hover, solid fills
    go to 85 % so the hover still shows.
  - **The 49 `dark:` palette classes were removed:** the tokens already switch with the
    theme.
- **D-05, literal colours:** all **44 literal colour values in 15 component files** became
  tokens:
  - white text on fills → `--color-primary-content`;
  - tinted shadows and focus rings → `color-mix()` from their token;
  - the sidebar's blue → its `--color-sidebar-item-active` token;
  - the notification badge → `--color-error-solid` (white on it is now readable);
  - a hover wash that was invisible on the light sidebar → `--color-sidebar-item-hover`;
  - `var(--x, #fallback)` fallbacks removed;
  - the mobile backdrop → a new `--color-scrim` token.

  Only neutral black shadows remain, which `AGENTS.md` allows.

- **Checked in the build:**
  - all 51 token classes the conversion introduced exist in the compiled CSS (Tailwind
    drops unknown classes silently);
  - token classes compile to live `var(--color-…)` references, so they follow dark mode.
    The one exception: Tailwind folds the value into arbitrary _shadow_ classes, so the
    login button's tinted shadow keeps its light tint in dark mode. Cosmetic.
- **Result:** initial bundle 589.81 → **583.33 kB**.
- **Not verified visually:** colours stay in the same families, but I can't sign in to look
  at the pages. They're checked against a running build in the Phase 2 audit.
- **Validation:** 32 files / 167 tests ✔; lint 0 errors; format ✔; build ✔.

## Phase 2 audit

- **Checks:** format ✔; lint 0 errors; 32 files / 171 tests ✔ (run in batches; machine short
  of memory); production build ✔ at 583.49 kB.
- **Visual check against a running build.**
  - **Method:** a development build served on localhost by a small static server, driven by
    headless Chrome over the DevTools protocol with a throwaway profile. The Chrome extension
    wasn't connected, and two dev servers already held ports 4200/4300 and weren't touched.
  - **Safety:** to see signed-in screens without signing in, the browser was given a
    placeholder admin user and pointed at an unreachable API (`http://127.0.0.1:9/api`).
    No request left the machine, and every load failed fast, which showed the error states.
  - **Looked at:** login light/dark, groups light/dark, the student dialog on desktop and
    phone, and the Sales pipeline in dark.
- **Confirmed working:** tokens in both themes, the brand shell, dark mode across the shell,
  the phone bottom-sheet dialog, the new password field, and `app-load-error` in dark.
- **Found and fixed:**
  1. **Toast storm:** one failed page load stacked ~10 identical "Failed to fetch" toasts.
     The interceptor now shows an identical message once per 4 s (`RepeatFilter`, tested).
  2. **Unreachable-server message hidden:** `fetch` failures carry the browser's own
     "Failed to fetch", and `errorMessage` preferred any message it found. Status 0 is now
     checked first (tested).
  3. **Desktop dialogs nearly full-width:** five components (students, student detail,
     instructors, instructor detail, the session panel) forced `max-width: 95vw !important`
     on every dialog, overriding each dialog's own `max-width`. This dates from when those
     pages were added. Removed; the "Add Student" dialog is back to 520 px.
  4. **Failed loads shown as empty lists** on Groups, Students, Instructors, Courses and
     Attendance (missed in F-04). They now show `app-load-error` with "Try again".
  5. **Login:** the logo was invisible in light mode (`bg-linear-to- br` typo), and the
     login error's colour class had a stray `]`. Both predate this work. Fixed.
- **Re-checked visually after the fixes:** login logo, groups error state with no toast
  stack, desktop dialog width.

## W-01 — Sales: no browser prompts, no double actions, own records first

- **What changed:**
  - **`ConfirmService.askText()`:** the shared dialog with an optional labelled text box
    (`input: { label, placeholder, required }`). It returns the trimmed text, or `null` when
    the person backs out, and the go-ahead stays disabled until a required box has text.
    It replaces the last two `window.prompt()` calls: the Sales release reason, and the
    Availability change reason (where a too-short reason used to be dropped silently and
    now gets a warning).
  - **Per-item busy state in Sales:** extend, release, trial outcome, status change and
    remove each claim their item for the length of the request, and that item's buttons
    are disabled meanwhile. Before, each extra click on "Extend" added another 14 days.
  - **Mine / Everyone's:** the Sales page loads holds and candidates with
    `mineOnly: true` for a salesperson and `false` for Admin, with a visible toggle
    (`aria-pressed`). It matches the Sales dashboard, which already showed each
    salesperson their own, and keeps families' phone numbers to the person dealing with
    them by default. Nothing is out of reach: one click shows everyone's.
- **Validation:** 33 files / 175 tests ✔ (new: extend fires once under triple-click; the
  release dialog's cancel stops; text box returns trimmed text, required gating, and its
  label). Lint 0 errors; build ✔ at 583.65 kB.
- **Backend to confirm:** that `mineOnly` filters on the server. The frontend can only ask.

## W-02 — Instructors see their own availability; the register asks before it is lost

- **What changed:**
  - **Availability matrix:** an instructor (who can't pick another instructor) sees their
    own week. The matrix used to fall through to the first instructor in the list, so an
    instructor saw a colleague's availability as if it were theirs (audit H5). The test
    fails against the old code.
  - **Register guard:** `SessionDetailComponent` implements `HasUnsavedChanges`, and
    `sessions/:id` has `unsavedChangesGuard`. Leaving with marks typed but not saved asks
    first, and closing or reloading the tab gets the browser's warning. Same guard as the
    monthly reports (P0-08).
- **Deferred to Phase 4 (mobile):** a "Today" view for instructors and taking the register
  inline from the session list. These are new features best designed with the phone layout
  in mind.
- **Validation:** 34 files / 178 tests ✔ (3 new); lint 0 errors; build ✔.

## W-03 — Bulk student actions finish, report, and touch only what is on screen

- **What changed:**
  - **`runBulk()`** (`core/utils/bulk.utils.ts`, tested): runs one request per item,
    4 at a time, never stops at the first failure, and answers with `succeeded` and
    `failed`. It replaces `forkJoin`, which gave up at the first error, left the page
    unreloaded and said nothing about which students were done.
  - **Bulk assign and bulk delete:**
    - always reload the list;
    - all succeeded → success message and the selection clears;
    - some failed → "8 of 10 students deleted. Not done: Omar, … — still selected, to try
      again", with only the failures left selected.
  - **Only what is visible:** bulk actions and every count in the bulk UI use
    `selectedVisible`, the selected students the current filters show. A selection kept
    across filter changes used to let "Delete 3 students" delete students no longer on
    screen.
  - **Phone preserved:** bulk assign sends each student's phone back unchanged. It used to
    leave it out of a replace-style update (audit item; server behaviour unverified).
- **Not done (backend):**
  - true bulk endpoints (one request instead of N);
  - a per-group sessions endpoint, so group pages stop loading the whole timetable.
- **Validation:** 35 files / 181 tests ✔ (new: `runBulk`; a deletion that acts only on
  visible rows and keeps the refused one selected). Lint 0 errors; build ✔ at 584.00 kB.

## W-04 — Students see every group they are in; staff views stay with staff

- **What changed:**
  - **My Learning:** progress and certificate rows cover every current group
    (`courses` flat-maps over `groups()`). It used to take `groups()[0]` only, so a student
    learning two things saw one, and couldn't reach the second certificate. The header names
    every group and instructor.
  - **Student home:** one progress panel per current group (`activeCourses`), plus the same
    header line.
  - **Schedule:** the Schedule Matrix, Daily Availability and Instructor Availability views
    are staff-only, like "Week in numbers". The availability data behind them is refused to
    students, so they only ever showed students empty grids. (The schedule already avoided
    requesting it for students.)
- **Validation:** 36 files / 182 tests ✔ (new: a student in two groups, plus one they left,
  sees exactly the two current groups' courses). Lint 0 errors; build ✔.

## W-05 — Monthly reports list: per-row actions; "save them all" holds its month

- **What changed:**
  - **Release / withdraw:** tracked per report (`releasing` is a set, `isReleasing(id)`).
    One id used to be shared by every row, so starting a second re-enabled the first
    row's buttons and allowed a double release.
  - **"Save them all":** takes the rows and the month once at the start, and stops if the
    page is left (a `DestroyRef` flag). It used to read the live month for each report, so
    changing month mid-run fetched the rest from the new month and mixed two months' PDFs.
    It also kept downloading in the background after the person left.
- **Validation:** 37 files / 183 tests ✔. The new test switches month mid-run and expects
  every report from the original month; it fails against the old code. Lint 0 errors;
  build ✔.

## W-06 — The dashboard asks only for what the role sees

- **What changed:** `DashboardComponent.ngOnInit` loads its four instructor-view requests
  (two schedule fetches, courses, attendance summary) only for the instructor view. Admin,
  Sales and Students each see their own overview component, which loads its own data.
  The four requests used to go out for every role and be discarded, and a refused one
  showed an error on that person's home page.
- **Validation:** 38 files / 187 tests ✔ (new: an instructor triggers the loads; Admin,
  Sales and Student send none). Lint 0 errors.
- **W-07 (certificates issued and recorded on the server):** not done. It needs a backend
  endpoint to record an issued certificate; the frontend only builds the PDF. Recorded as a
  backend dependency.

## Phase 3 audit

- **Checks:** format ✔; lint 0 errors (167 warnings, unchanged); 38 files / 190 tests ✔
  (run in batches); production build ✔ at 583.99 kB; production `npm audit` 0.
- **Visual check** (same localhost setup as the Phase 2 audit): the Sales scope toggle
  ("Everyone's" for Admin), and the release-slot dialog with its text box, on desktop
  (light) and as a phone sheet (dark). Both looked right.
  - For Phase 6: in dark mode the red action button has white text on a light red, which is
    low contrast.
- **Independent review** of the Phase 3 diff. Fixed, each with a test that fails without the
  fix:
  1. **Certificate named the wrong group (High, from W-04).** My Learning lists every
     group's courses, but the certificate still took the first group's name, id (in the
     serial) and weekly rate. Each course row now carries its own group.
  2. **"Leave without saving?" after deleting a class.** Marks typed before the delete
     triggered the new guard on the way out, and "Stay" kept a page for a class that no
     longer exists. A successful delete now clears the unsaved state.
  3. **Signing out with an unsaved register asked after the sign-out.** By then nothing can
     be saved, and "Stay" left a signed-out person on the page. The guard now lets the
     navigation through once nobody is signed in. Leaving the page, or closing the tab
     (`beforeunload`), still asks. A deliberate sign-out does not ask first; that needs a
     confirm step in the sign-out button, left for Phase 6 (A-02).
- **Fixed without a test:**
  - **Sales Mine/Everyone's could show the wrong list:** a fast double toggle let the
    older answer land last. Holds and candidates loads now go through `latestRequest()`,
    as AGENTS.md asks for filter-driven loads.
  - **Students: hidden selections were unreachable.** Once the filters hid every selected
    student, the toolbar vanished, and with it "Clear Selection". A later bulk action then
    cleared the hidden ones too. The toolbar now shows while anything is selected and says
    how many are hidden. The bulk buttons show only when some are visible. A bulk action
    unselects only what it finished, so failures and hidden students stay selected (the
    existing test was updated to match).
  - **The text box in the confirm dialog** (release slot, propose week) now gets the
    focus, so the reason can be typed at once. Plain confirmations still open on the safe
    button. Checked in the browser.
- **Reviewed, nothing found:** the confirm host (resets between questions, resolves once,
  trims, null on cancel), Sales busy guards (always released), renamed members, the session
  guard with the outstanding-work window, dashboard role branches, students with no group
  or a group with no course, evaluations, and the availability matrix.
- **Unconfirmed, left as is:** bulk assign sends `email: ''` for a student without an email,
  as before this work. Whether the server accepts that is a backend question.

## M-01 — The phone menu behaves like a drawer

- **What changed** (`shared/layouts/main-layout`, `shared/components/sidebar`):
  - **No flash.** The layout knows it is on a phone before its first render. It used to
    start open and close after rendering, so every page load on a phone flashed the menu
    across the screen.
  - **Out of reach when closed.** A closed drawer is off screen and now `inert`, so Tab no
    longer walks through a dozen invisible links. Its edge toggle no longer peeks out over
    the page.
  - **Modal when open.** The page behind it is `inert`. Focus moves into the drawer (its
    close button, now labelled "Close navigation menu"). Escape or the backdrop closes it
    and returns focus to the menu button, which now has `aria-expanded`.
  - **Crossing the breakpoint** (rotating a tablet, resizing): a column on the wide side, a
    closed drawer on the narrow side.
  - **Heights use `100dvh`,** with a `100vh` fallback, in the shell, the sidebar and the
    "Access denied" page. On phones, `100vh` reaches under the browser's address bar and
    hid the sidebar's sign-out row.
  - **Safe areas.** `viewport-fit=cover` is set. The phone header, the drawer and the page
    content keep clear of the notch and the home indicator. The insets are 0 on devices
    without them.
- **Validation:** new `main-layout.component.spec.ts`, 4 tests: starts closed and inert;
  open makes the page inert; Escape closes and returns focus; nothing inert on wide
  screens. Checked in headless Chrome at 390 × 844: closed is inert with no toggle showing;
  opening moves focus to "Close navigation menu" and makes the page inert; Escape returns
  focus to "Open navigation menu". On desktop nothing is inert.

## M-02 — Pages fit a phone

- **Method:** every page loaded at 320 px in headless Chrome. A script listed any element
  reaching past the screen's edge. The shell clips sideways overflow, so too-wide content is
  cut off, not scrollable, and the page width alone shows nothing. The session page, the
  group page and the groups list were also loaded with made-up data: the screenshot script
  can now answer API calls on a localhost-only path with fixed JSON, so nothing leaves the
  machine.
- **Grids:** nine `minmax(Npx, 1fr)` columns of 180 px or more become `minmax(min(Npx,
100%), 1fr)`. They overflowed a 320 px phone, where the content is about 288 px wide.
- **Session register on phones:** a card per student instead of a six-column table that
  scrolled sideways with the status buttons off screen. Name and status sit on top, Task
  and Assignment under them, and the four status buttons fill the bottom row at 48 px with
  their words under the icons (a touch screen has no tooltip). CSS only, below 640 px;
  desktop is unchanged. The buttons gained `aria-label` ("Mark Sara Ahmed late") and
  `aria-pressed`.
  - **Bug fixed on every screen size:** the selected status button was never highlighted.
    `&--active` nested in `&--present` compiled to `.status-btn--present--active`, a class
    nothing sets.
- **Group page:** the header (breadcrumb and four actions) stacks and wraps. In one row it
  squeezed the group's name to a word a line and pushed "Promote" and the rest off screen.
  The course and student section headers wrap too, and cards use 16 px padding on phones.
- **Groups list:** the status tabs scroll sideways when they don't fit ("Archived" was cut
  off at 320 px). They are now `type="button"` with `aria-pressed`.
- **Filters on phones:**
  - **Attendance:** the search stays, and the dropdowns and chips fold behind a "Filters and
    sorting" button with a dot when any is on. The list now starts at 390 px down instead of 577.
  - **Monthly reports:** the five tallies are one row of chips that scrolls sideways, not
    three rows of cards. The fields fill the width. The list starts at 468 px, not 676.
    Tallies have `aria-pressed`.
- **Failed loads shown as empty** (found by the sweep, missed in F-04):
  - **History:** said "No group course history records found."
  - **Schedule:** said "No instructors found — add instructor accounts", and a failed week
    looked empty.

  Both now show `app-load-error` with a retry. Schedule's request now passes its query
  through `HttpParams` instead of building the string.

- **Test fix:** the Phase 3 test for deleting a class navigated to `/schedule`, which its
  router did not know. Vitest reported an unhandled error and exited non-zero, so CI would
  have failed. My filtered output hid it. The spec now has the route, and test runs are
  checked by exit code.
- **Validation:** new `history.component.spec.ts` and `schedule.component.spec.ts` (a failed
  load is a failure, not "none"). All batches pass, exit 0: 41 files / 196 tests. Lint 0
  errors. Screenshots at 320 and 390 px: no overflow on any page; the register, group page,
  Attendance and Monthly reports checked by eye.

## M-03 — Touch targets, and nothing only on hover

- **Touch sizes** (`src/styles.css`, for `(pointer: coarse)` only; desktop with a mouse is
  unchanged):
  - **Buttons, selects and inputs** in the page and in dialogs are at least 40 px. A survey
    at 390 px with touch emulation found most controls drawn 24–31 px tall (text-xs with
    small padding) and some under 24 px: the group page's "Groups" breadcrumb and "Edit"
    at 16 px, the students search at 16 px.
  - **Checkboxes** are 20 px.
  - **Exceptions:** buttons placed inside a field (`.absolute`, such as "clear search")
    keep their size, and `.touch-compact` opts out. Icons inside fields are re-centred for
    the taller inputs.
  - **Sales checkbox labels** are 40 px tall on touch, so the whole label is the target.
  - **After:** no control under 24 px on the eight pages surveyed (register, group page,
    groups, attendance, sales, students, schedule, monthly reports). The one left at
    24–31 px is an inline breadcrumb link.
- **Hover-only:** four "Open →" hints on clickable cards (attendance sessions, groups,
  weekly schedule ×2) were `opacity-0` until hovered, so touch users never saw them. They
  now also show on touch screens (`pointer-coarse:`) and on keyboard focus. Nothing was
  unreachable; the cards are clickable all over.
- **Groups list on phones:** the five filter dropdowns fold behind "Filters", with a dot
  when any is on, as on Attendance. The groups now start on the first screen.
- **Size budget:** the phone register styles moved to `session-register.phone.scss`, a
  second stylesheet on the same component. With them, `session-detail.component.scss` went
  653 bytes over the 24 kB per-stylesheet warning budget. The bytes shipped are the same;
  splitting the component (F-09) is the real fix.
- **Validation:** lint 0 errors, format ✔, production build ✔ (585.23 kB initial, no budget
  warnings). Before/after survey and screenshots as above.

## Phase 4 audit

- **Checks:** format ✔; lint 0 errors (167 warnings, unchanged). Every test batch exits 0:
  41 files / 199 tests. One run hit the machine's out-of-memory limit and passed when run
  again. Production build ✔ at 585.51 kB with no budget warnings; production `npm audit` 0.
- **Visual check on a touch phone** (touch emulation, so `pointer: coarse` applies): the
  student dialog, Sales, Schedule in dark mode, the dark drawer, toasts.
  - **Fixed: dark phone header.** "Mindvalley" and the menu icon were the primary navy on
    near-black. A new token, `--color-brand-text`, is the primary colour in light mode and
    the ordinary text colour in dark mode; the header uses it.
  - **Fixed: toasts on phones** sat in the corner over the menu button. They now sit under
    the header, across the width. `top` needs `!important` because PrimeNG sets it inline.
  - **For Phase 6 (A-04 contrast):** the primary colour is used as text 101 times, which is
    unreadable in dark mode. Schedule's outline buttons are one case; the red action buttons
    noted in the Phase 3 audit are another. Moving these to `--color-brand-text` needs a
    page-by-page look, so it belongs with the contrast work.
- **Independent review** of the Phase 4 diff. Fixed:
  1. **Search icons moved up on touch screens (High).** In Tailwind 4,
     `-translate-y-1/2` uses the `translate` property. The re-centring rule added a
     `transform` on top, so icons already centred moved up twice. It now uses `translate`
     and skips icons already centred. Measured on courses, groups and history: 0 px off
     centre.
  2. **Focus lost after choosing a page from the drawer.** The tapped link went inert, and
     focus dropped to `<body>`. Closing the drawer onto a page now focuses `<main>`
     (`tabindex="-1"`), including when the item is the page already open. Tested.
  3. **One Escape closed two things.** The layout now listens on `window`, after
     `document`. The notifications panel claims the key with `preventDefault()`. The drawer
     closes only when the focus is in it, so a dialog or the command palette over it keeps
     its Escape. Tested.
  4. **The drawer stayed open over a new page** reached from a notification. Any
     navigation now closes it, with the same focus handling.
  5. **Resizing to phone width with the focus in the sidebar** dropped it to `<body>`; it
     now goes to the menu button.
  6. **The page scrolled behind the open drawer.** `html.drawer-open` stops that. It is
     removed when the layout is destroyed, so signing out from the drawer cannot leave the
     login page unscrollable. Tested.
- **Accepted as designed:** on touch, PrimeNG selects (whose trigger has `role="button"`)
  and the two 28 px delete buttons on the group page grow to 40 px. That is the point of
  the rule.
- **Reviewed, nothing found:** SSR guards, the desktop toggle, schedule `HttpParams` (same
  parameters as before) and its failure flags, history flags, the register CSS (desktop
  unchanged), the grids, and spec clean-up.

## PF-01 — Nothing loaded before it is needed

- **Command palette:** students, groups and courses are fetched the first time it opens,
  once per session. They used to be fetched for everyone the moment they signed in (three
  requests, one of them every student), whether or not Ctrl+K was ever pressed. A failure
  there showed an error toast on whatever page had just opened. The pages are listed at
  once, with no request. New `command-palette.component.spec.ts`.
- **Add-session dialog (Schedule):** created when opened, by a plain `@if`. It loaded every
  student and instructor on each visit to the schedule. It now starts fresh each time it
  opens.
- **Groups list:** asks for classes from now on (`getSchedule(new Date())`). It only counts
  upcoming classes, but downloaded every class ever scheduled.
- **Settings health check:** asks for one minute of timetable. It downloaded the whole
  timetable, so the "latency" it reported was mostly download time.
- **Tried and dropped: `@defer`** for the add-session and certificate dialogs. It added
  6.4 kB to the initial bundle (Angular's defer runtime), 585.5 → 591.9 kB, and saved
  10 kB in the lazy Schedule chunk. The certificate dialog's code was already in a chunk
  shared by the group and student pages, and its data already loads on open.
- **Left unbounded, as backend dependencies:**
  - The group page's session feed needs a per-group query. `/Schedule/history` takes
    `groupId`, but nothing here confirms it returns the same set, future classes
    included.
  - Attendance's "All time" list needs paging.
- **Validation:** lint 0 errors; build 585.51 kB initial (unchanged).

## PF-02 — OnPush

- **What changed:** 43 of 46 components use `ChangeDetectionStrategy.OnPush`. The lint
  rule `prefer-on-push-component-change-detection` is now an error (off in specs), and
  AGENTS.md states the convention.
- **Why it is safe here:** the app is zoneless. An `OnPush` component re-renders when a
  signal it reads changes, an input changes, or one of its own template events fires. The
  risk is template state changed any other way. Two scans (scripts kept out of the repo):
  1. **Plain fields written in async callbacks** (`subscribe`, `then`, timers, listeners):
     found in three components only.
  2. **Objects changed in place**, in callbacks or handlers: none. State is replaced, not
     mutated.
- **Left on Default, each with a comment saying why:** Groups (`formName` set from a
  server suggestion), History (`promoting`, `showPromoteModal`), Settings (`apiUrl`).
  Converting those fields to signals brings them in.
- **Clock-based display** (`new Date()` in 53 places) was not live before either. A
  zoneless app runs change detection only when something notifies it, so this changes
  nothing that worked.
- **Validation:** all batches exit 0 (42 files / 200 tests). Lint 0 errors. Clicked through
  in a development build with sample data. Each result below appeared on screen:
  - the register: mark a student, and the badge and button state change;
  - the group page: "Edit Group" opens with the name filled in;
  - Sales: Mine/Everyone's switches;
  - the command palette: Ctrl+K opens it and typing filters;
  - Monthly reports: tally selection;
  - Groups: status tabs filter;
  - Students: selection shows the toolbar;
  - the phone drawer opens and closes.

## PF-03 — Matrices: cells from an index, and every booked hour counted

- **New `core/utils/session-slots.utils.ts`** (tested): `hoursCovered`, `sessionEnd`,
  `isCancelledSession`, `slotKey`, and `indexSessionsBySlot`. The index maps (instructor,
  day, hour) to the class there. It is built once in a `computed` per change of the
  sessions, instead of each cell searching every session on each render. The week matrix
  searched 7 days × 13 hours per render, and did it twice more for its booked and free
  counts.
- **Booked hours were wrong**, in all three matrices:
  - A class was matched only to the hour it starts in, so the second hour of a 90-minute
    class showed as free in both availability views. That is the view Sales reads to find
    a slot. Every hour a class overlaps is now booked: 10:00–11:30 takes 10 and 11.
  - A cancelled class still booked its hour in both availability views, though the week's
    hours total already left it out. It no longer books anything there.
  - The schedule matrix still shows cancelled classes, since it is the timetable. The hours
    a class runs on into show a "continues" button that opens it, where they showed "—"
    like a free hour.
- **Also:** the schedule matrix header counted the "All instructors" option ("3
  Instructors" for two).
- **Validation:** new `session-slots.utils.spec.ts` (5 tests), plus a matrix test for a
  90-minute class and a cancelled one. Lint 0 errors, warnings unchanged at 167; the new
  cell is a `<button>`. Checked in the browser with sample classes:
  - 10:00–11:30 shows at 10 and continues at 11;
  - a cancelled 15:00 class leaves 15:00 available;
  - "7 Free · 2 Booked" per instructor.

## PF-04 — Reference-data cache

- **New `core/services/reference-cache.service.ts`:** `ReferenceCache` and
  `referenceCacheInterceptor`, both tested. Topics (and the courses and levels read from
  the same `/topics`), the two instructor lists and rooms now go through it. Before, each
  page fetched them again: `/topics` alone from ten places.
- **Rules:**
  - Lists are kept for five minutes.
  - A failed request is not kept; the next caller asks again.
  - Each caller gets its own copy of the list, so one page sorting it cannot reorder
    another's.
  - Keys include the API address.
- **Cleared:**
  - **After any write to the same resource** (topics, users or instructors, rooms), by
    the interceptor whether the write worked or not. A new write method is covered
    without a change here.
  - **On sign-out**, through `SessionService`.
  - **When the API address changes.**
- **Validation:** 6 new tests:
  - one request for several callers;
  - separate copies;
  - a failure is not kept;
  - a list expires after five minutes;
  - a write clears only what it touches;
  - the interceptor clears on writes and not on reads.

  All batches exit 0 (44 files / 212 tests). In the browser, five page moves between
  Groups and Courses fetched `/topics` and `/instructors` once each. Lint 0 errors; build
  586.46 kB initial.

## Phase 5 audit

- **Checks:** format ✔; lint 0 errors (167 warnings, unchanged). All batches exit 0:
  45 files / 214 tests. Production build ✔ at 586.58 kB initial; production `npm audit` 0.
- **Runtime sweep:** every page loaded with sample data in a development build, with
  uncaught exceptions and `console.error` logged. None.
  - **Fixed: the admin home's failure state.** It was one grey line ("The figures could not
    be loaded.") with no heading and no way to retry. It now has its heading and
    `app-load-error` with "Try again" (new `school-overview.component.spec.ts`).
- **Independent review** of the Phase 5 diff. Fixed:
  1. **New or edited topics, levels and rooms did not appear after saving (High, from
     PF-04).** The interceptor cleared the cache in `finalize`, which runs after the
     caller's success handler. Pages reload the list there, and got the old one. It now
     clears as the response arrives, before the caller sees it. A test reproduces it: a
     reload inside the success handler gets the new list. In the browser, creating a topic
     now fetches `/topics` again.
  2. **A failed request could remove a newer cache entry** under the same key. It now
     removes only its own.
  3. **"Scheduled Sessions" on the week matrix counted booked hours** after PF-03, so three
     90-minute classes read as 6. It counts classes again.
  4. **A class starting before the grid's first hour** (07:30–09:00) showed only
     "continues" at 08:00. Its card now shows in the first visible hour.
  5. **Groups, History and Settings were left on Default under `OnPush` parents.** They
     refreshed only when something else redrew. Now all three are `OnPush`, so all 46
     components are:
     - **History:** `promoting` and `showPromoteModal` are signals.
     - **Groups:** calls `markForCheck()` where a server name suggestion sets `formName`.
     - **Settings:** already safe, since its callback also sets a signal the template
       reads.

     Checked in the browser: History's promote dialog opens; Settings shows its address.

- **Accepted:**
  - The add-session dialog no longer animates closed, and its date and time start fresh on
    each open.
  - A class crossing midnight is booked only to 23:00 of its first day; the grids run
    08–20.
  - The groups list's `from = now` query assumes the server sets no default end date.
    That is a backend question, recorded with the others.

## A-01 — Page titles, a skip link, the current page marked

- **Page titles.** Every route has a `title`. A `TitleStrategy`
  (`core/services/page-title.strategy.ts`) adds the app name: "Schedule · Mindvalley".
  - Every page used to be "LmsPlatform", in the tab, the history list and a screen reader.
  - `index.html` now says "Mindvalley" until the first route sets its own title.
  - Detail pages carry a general name ("Student", "Group"), not the record's name.
- **Skip link.** "Skip to main content" is the first thing Tab reaches. It shows only
  once focused, and moves the focus to `<main>`.
  - It handles the click itself rather than jumping to `#main-content`: the router would
    take the changed address for a navigation.
  - From the open phone drawer, it closes the drawer first.
- **The new page is read out.** A polite live region, outside the part made inert under
  the drawer, names the page after each change of path.
  - Not for the first page, which the browser reads itself.
  - Not for a filter written to the query string.
- **The focus no longer drops to `<body>`.** A link inside a page ("Open", a row) goes
  with its page, and the next Tab started again from the top. When the focus is lost
  like that, `<main>` gets it. A sidebar link keeps it.
- **`aria-current="page"`** on the active sidebar link and the profile link.
- **Validation:** 7 new tests:
  - every page route has a title;
  - the title format;
  - the title follows the route;
  - the page is announced, but not the first or a query change;
  - the focus is rescued, or kept on a sidebar link;
  - the skip link comes first and moves the focus.

## A-02 — The hand-built modals behave as modals; sign-out asks about unsaved work

- **`appModal` directive** (`shared/directives/modal.directive.ts`), on the three modals
  not built with PrimeNG. It does what `p-dialog` does:
  - announces the panel as a dialog (`role="dialog"`, `aria-modal`);
  - moves the focus in when it opens, to the first control or, with
    `appModalFocus="panel"`, to the panel;
  - keeps Tab and Shift+Tab inside;
  - emits `appModalEscape` on Escape, unless something inside claimed the key;
  - gives the focus back to what had it when it closes.
- **Where it is used:**
  - **Outstanding-work window:** the focus starts on the panel, so the heading and the
    reason are read before any button. Still no Escape: it is meant to be in the way.
    Before, Tab walked out of it into the page behind.
  - **Command palette:** the focus now leaves when the palette closes and goes back to
    where it was. The 50 ms `setTimeout` focus is gone. The search box has a name.
    Escape works from the results too, not only from the search box.
  - **Dashboard "sessions" modal:** it had no Escape and no dialog role, and its close
    button had no name. All three are fixed.
  - **Both backdrops:** they close on a click on the backdrop itself (a target check)
    rather than through `stopPropagation`. The lint exception for the backdrop's click is
    scoped and explained: from the keyboard, Escape is the way out.
- **Sign-out with unsaved work.** The leave-page guard lets everything through once nobody
  is signed in, so the sidebar's Logout silently dropped a half-marked register. Now:
  - the shell's outlet tells `SessionService` which page is open;
  - `askToSignOut()` asks first ("Sign out without saving?") when that page reports
    unsaved work. The sidebar uses it.
  - The outstanding-work window keeps a direct sign-out. A confirm would open under its
    scrim, and the person would be stuck.
  - `hasUnsavedWork()` is shared with the guard.
- **Validation:** 8 new tests:
  - directive: role, focus on opening (both ways), the Tab wrap, Escape and a claimed
    Escape, focus back on closing;
  - sign-out: asks and respects the answer, and does not ask for a closed page;
  - layout: the outlet reports the open page.

  In headless Chrome, with real key presses:
  - **Palette:** Shift+Tab wraps to its last result. Escape closes it and puts the focus
    back on the sidebar link that opened it.
  - **Outstanding-work window:** keeps the focus through four Tabs.
  - **Skip link:** the first Tab stop. Enter moves the focus to `<main>`, and the next Tab
    is inside the page.

- **Found, not changed:** PrimeNG puts a fixed `autofocus` on each toast's close button.
  Browsers act on that once per page load, when nothing has the focus. So an error toast
  during the first load, before any click or key press, takes the focus. It is narrow, and
  the error gets read out, so it is not patched around.

## A-03 — Clickable boxes become links and buttons; sortable headers say how they sort

- **Cards that open a page are links now** (`routerLink`), not `div`s with a click handler.
  - Before, Tab passed them by, and Enter, middle-click and "open in new tab" did
    nothing.
  - **Schedule:** the weekly cards (all three densities), the daily grid's card and its
    "continues" hour, and the week matrix's cells. Every one led to
    `/sessions/:id` through the parent anyway, so the three `sessionSelected` outputs
    and the parent's handler are gone.
  - **Attendance:** session cards.
  - **History:** the group name, a link inside the heading (and in `--color-brand-text`,
    readable in dark mode).
  - **Students:** the name, in both the cards and the table. The avatar is the same link,
    kept out of the Tab order and hidden from screen readers, so nothing is said twice.
- **Groups cards** have Edit and Delete inside, and a link cannot hold buttons.
  - The group's name is the link. Its `::after` is stretched over the card, so a click
    anywhere still opens the group.
  - The buttons sit above it, and have names ("Edit Blue Whales").
  - The focus ring is drawn round the card.
  - The `stopPropagation` wrapper is gone.
- **Monthly Reports rows:** the student's name is the link. A click elsewhere on the row is
  still a shortcut, and ignores clicks on the link or a button, so nothing navigates
  twice.
- **Pick-one lists** in the group page (student to add, course to add) are
  `<button aria-pressed>`. Their inner `div`/`p` became `span` so the markup is valid
  inside a button.
- **Courses' topic header:**
  - The chevron is the toggle. It now has a name ("Levels of Python"), `aria-expanded`,
    and `aria-controls` while the levels are shown.
  - A click on the title stays a mouse shortcut, with the lint exception scoped and
    explained.
- **Sortable headers** (Students, Instructors, group page students):
  - **Before:** clickable `<th>`s, sorted by mouse only; the arrow icon was the only sign
    of the order.
  - **Now:** a button fills each header, and the `<th>` has `aria-sort`
    (`core/utils/sort.utils.ts`).
  - The group page's sort icons lacked the `pi` class and never showed. They show now.
- **Focus rings:** checked every place that turns the outline off. No button or link loses
  its ring. The text fields show focus with a border instead, except the palette's search
  box, where the caret shows and it is the only field.
- **Lint:** the 32 keyboard warnings are gone (167 → 127; the rest are labels for A-04 and
  `any`).
- **Validation:** 5 new tests:
  - `ariaSortFor`;
  - Students headers: `aria-sort`, and sorting from their button; the name is a link;
  - the weekly card is a link;
  - the daily grid links both the class and its "continues" hour.

  In the browser:
  - **Groups:** a click at the bottom of a card lands on its link, and the Edit button
    stays on top.
  - **Students:** the Email header sorts.
  - **Schedule:** the card renders as before, as a link.

## A-04 — Labels, names, announced errors, status in words, contrast

- **Every label is tied to its field** (85 lint warnings, now 0):
  - **Scripted:** each `<label>` above a field got a matching `for` and `id`, named from
    the field's model and prefixed with the file name. PrimeNG controls take `inputId`,
    so the label reaches the real input.
  - **Fields inside loops:** the id includes `$index`, bound with `[id]` and
    `[attr.for]`.
  - **Labels over things that are not fields** became captions: the derived end date,
    session status.
  - **Labels over a set of choices** became named groups (`role="group"` or
    `radiogroup` with `aria-labelledby`): session type, hold duration, who to notify,
    the cancellation reason, assigned students.
  - **Groups' weekly slots:** each row is a named group ("Weekly slot 2"), and its day,
    start and end fields have names. They had none.
  - **Certificate dialog:** the label already wraps its field; lint cannot see the field
    inside an `@if`, so that rule is disabled for the one line, with the reason.
- **Lint rules promoted:** the label and keyboard rules (A-03, A-04) are errors again.
- **Icon-only buttons have names** (33): "Edit Sara Ahmed", "Remove Mona Adel from the
  group", "Clear the search", "Stop editing", and so on. A `title` was their only name, and
  some had none.
  - **The register's task and assignment marks** say the student and the state: "Task,
    Sara Ahmed: did it".
  - **The trial Came / Did not come buttons** have `aria-pressed`.
- **The chosen option is no longer marked by colour alone:** session type, hold mode,
  cancellation reason and the trial buttons carry `aria-pressed`.
- **Icon-only flags have words:** "Attended their trial", "Did not turn up", "Has a parent
  summary" and "Has parent copy" are now screen-reader text, not only a hover title.
- **Today in the weekly view** was shown by colour only. It now also says "(today)" to
  screen readers, in all three layouts.
- **Errors are read out.** On the login page:
  - each field is tied to its message (`aria-invalid`, `aria-describedby`);
  - submitting with mistakes puts the focus on the first one;
  - a failed sign-in is a `role="alert"`.
- **Contrast** (measured from the tokens, both themes):
  - **Dark mode:** primary-coloured text (about 100 uses, Tailwind and SCSS) moves to
    `--color-brand-text`. That is the same colour in light mode and the ordinary text
    colour in dark mode, where primary was 1.6:1 on the surface. The one exception is
    the white button on the students' bulk toolbar, which keeps primary text.
  - **Status colours used as text** (red, green, amber; about 100 uses) move to their
    `-foreground` tokens. As text, red was 3.8:1, green 2.5:1 and amber 2.1:1 on white.
  - **White text on a red fill** moves to `--color-error-solid` (5.6:1), instead of the
    lighter red: 3.8:1 in light mode, 2.6:1 in dark. This covers the confirm dialog's
    danger button, Groups' Delete, the register's Absent, and Attendance and Schedule
    badges.
  - **Muted grey (light mode)** goes from #6b7280 to #5f6673: now 4.6:1 or better on
    every light background, where it was 3.9:1 on `background-alt`.
  - **Left alone:** secondary, and the green and amber foregrounds, on the beige
    `background-alt` measure 4.1 to 4.3:1. They are brand colours, used there only for
    small chips.
- **Validation:**
  - 2 new login tests: a field is tied to its error and gets the focus; a failed sign-in
    is an alert.
  - All batches exit 0: 50 files / 236 tests.
  - Lint: 0 errors, 42 warnings, all `no-explicit-any` (F-08).
  - Build 588.22 kB initial.

## Phase 6 audit

- **Checks:**
  - format ✔;
  - lint 0 errors, 42 warnings, all `no-explicit-any` (F-08);
  - all batches exit 0: 51 files / 237 tests;
  - production build ✔ at 588.22 kB initial.
- **Runtime sweep:** all 19 pages in dark mode with sample data, plus the Create Group and
  Add Session dialogs. No uncaught exceptions or `console.error`. A light-mode look at
  the session page and Attendance.
- **Found in the sweep, fixed: Create Group started a new group as status 0.**
  - That is not a status: the API's statuses run from Running = 1.
  - The Status box showed blank, and unless someone picked one, the form sent 0.
  - New groups now start as Running.
  - New `groups.component.spec.ts` fails without the fix.
  - This was left over from the Phase 0 status fix, which covered editing but not
    creating.
- **Independent review** of the Phase 6 diff. Fixed:
  1. **Timeline cards lost their box (Medium, from A-03).** The card became an `<a>`
     with no display class, so its background, accent border, padding and conflict
     colouring drew as thin inline fragments. It is `block` again. In the browser it
     measures 181×62 again.
  2. **A group card's "(2 over Room 4)" note lost its explanation** under the stretched
     link. It sits above the link now, as Edit and Delete do.
  3. **`<label for>` does not name a PrimeNG Select.** `inputId` lands on a
     `<span role="combobox">`, which a label cannot name, and the span's
     `aria-label` (the chosen option) wins anyway.
     - All seven Selects now get `ariaLabelledBy` pointing at their label's `id`. Two
       of them were labelled before this phase.
     - In the browser, the instructor box is named "Select Instructor".
  4. **The group form's End Date label pointed at nothing when editing:** in that mode
     the date is shown, not typed. Its `for` is bound only while there is a field.
- **Checked and held up:**
  - the modal directive's focus, Tab and Escape, including against the drawer's Escape
    handler;
  - the page announcement and focus rescue;
  - the sign-out question and the outlet wiring;
  - the removed outputs, which nothing still used;
  - every new link goes to the same place as before;
  - every `aria-labelledby` and `aria-describedby` target exists;
  - no colour token lands on a fill of its own hue.
- **Known, not changed:**
  - PrimeNG's toast close button takes the focus on an error during the first page load.
  - Secondary, and the green and amber foregrounds, on `background-alt` measure 4.1 to
    4.3:1.

## KPI-01 — Instructor KPIs (built ahead of the backend)

- **What was asked for:** each instructor's month in three indicators, plus an overall
  percentage:
  - monthly reports submitted by the last day of the month;
  - registers taken on time (within 24 hours);
  - classes kept: 100% minus the share they cancelled themselves.

  Admins can adjust the figures, approve the month, and send a report to the owner.

- **The user's decisions:**
  - the overall score is weighted, with weights admins set;
  - an adjustment needs a reason, and the calculated figure is kept;
  - the month is a calendar month, and review opens on the 29th;
  - approval waits until the month has ended, then freezes the figures;
  - reports go to the owner as a PDF for one instructor or for everyone, as a CSV, or by
    email from the server;
  - instructors see their own approved months;
  - bands are words as well as colours, with cut-offs admins set.
- **Backend:** none of this can be stored yet, and the backend is not ours to change. So:
  - **The contract** is in `docs/instructor-kpis.api.md`: endpoints, shapes, and the exact
    calculation rules. The server computes every figure, so the page, the PDF and the CSV
    cannot disagree with it.
  - **The switch:** the screens are built and tested against that contract, and switched
    off in production with `environment.features.instructorKpis`. It is on in
    development.
  - **What "off" means:** a new `feature` field in `ROUTE_PERMISSIONS`. While the feature
    is off, its pages are in no menu and their routes refuse.
- **Admin page** (`/instructor-kpis`):
  - **The table:** one row per instructor. Each figure has the line it was counted from
    ("8 of 10 on time (1 late, 1 missing)"). The overall score has its band as a word.
    "No data" for an instructor with nothing to measure, rather than 100%.
  - **The month banner:**
    - in progress until the 28th;
    - from the 29th, the review is open and adjusting is allowed;
    - from the 1st, the month can be approved;
    - once approved, it is frozen, and can be reopened with a reason.
  - **Adjusting:** a dialog with the calculated figure on show. The new figure must be
    0–100 to one decimal. The reason must be at least 10 characters, not counting spaces
    at either end. An adjustment can be removed.
  - **Settings:** weights (whole numbers adding up to 100), band cut-offs (Excellent above
    Good), and the owner's email.
  - **Reports:**
    - a CSV with a byte-order mark, so Excel reads Arabic names. Fields are quoted, and a
      leading `=` is defused so the file cannot run a formula;
    - a PDF of everyone (a summary table, then a page each);
    - a PDF of one instructor, with their last six months;
    - "Send to owner", which posts the same PDF to the server to email.
  - **On every PDF:** "NOT YET APPROVED" on an open month, and every adjustment with the
    figure it replaced, who made it and why.
- **Instructor page** (`/my-kpis`): their approved months only. The latest is shown in
  full, with any adjustment and its reason; the year before it is a table.
- **No new dependencies:** jsPDF was already in use, loaded on demand. `query()` in
  `lms.service.ts` is exported for the new `KpiService`.
- **Validation:**
  - 37 new tests: the helpers, the CSV, the PDF content, the service's URLs and bodies,
    the feature switch both ways, and the page.
  - The page tests cover the approval and adjusting windows on a fake clock, the frozen
    approved month, adjusting, the missing owner address, and a failed load.
  - Also the two dialogs' validation and the instructor's page.
  - All batches exit 0: 58 files / 268 tests. Lint 0 errors. Build 589.76 kB initial.
  - In headless Chrome with sample data shaped to the contract, light and dark: the table,
    the banner in each phase, the adjust dialog, and the instructor page. Both PDFs were
    downloaded and read.
  - That check fixed three things: an adjustment note overlapping the line above it in
    the PDF, the summary's band column overlapping Overall, and adjusting being offered
    before the 29th.

## T-04 — Workflow tests around the busiest pages

- **Coverage before:** the register, the monthly report, the group page and sales were the
  most-used and the largest components. Their tests covered side issues, not the daily
  job, or there were none (the report editor).
- **New tests:**
  - **The register** (`session-register.spec.ts`, 7 tests), through the page's own
    buttons:
    - the whole class goes in one request once everyone is marked;
    - task marks are carried;
    - a half-marked register is refused and filtered to who is left;
    - a refused save keeps the marks and the unsaved state;
    - the 24-hour window applies to instructors, not to operations;
    - no register is taken before the class.
  - **The monthly report** (7 tests):
    - not sent to operations with a rating missing;
    - a draft is saved as shown, with an emptied name falling back to the record's;
    - clicking the same star takes it back;
    - no release over unsaved edits;
    - locked for instructors once released, open to operations.
  - **The group page** (7 tests):
    - only students are offered to add, and the chosen one is added to this group;
    - removing a student;
    - a week with no class is refused, and a blank location is left out;
    - pausing by count (at least one), until a date, or with no end, which is not
      reported as missing substitutes.
  - **Sales** (8 tests):
    - holding an hour;
    - a full room keeps the dialog open with the server's reason;
    - no hold without a course;
    - turning a hold into a group requires a level;
    - adding a family to the pipeline, with blanks sent as nothing;
    - a name needs two letters;
    - editing updates the one opened.
- **Fixed with a test: a failed report load was a dead end.** The page said "could not be
  opened" with no way to try again. It now shows `app-load-error` with a retry.
- **Recorded, not changed:** adding a student sends `PUT /users/{id}` with one `groupId`,
  but a student can be in several groups. Whether that adds a group or replaces the
  others is the server's to answer; it is listed with the backend questions.

## T-05 — End-to-end tests with Playwright and axe

- **Dependencies (dev only, approved):** `@playwright/test` and `@axe-core/playwright`.
  - Playwright drives the installed Chrome (`channel: 'chrome'`), so no browser is
    downloaded. GitHub's Ubuntu runners have Chrome.
  - Production `npm audit`: 0. The dev findings (20 moderate or low) all come from the
    Angular CLI's tooling and were there before.
- **Setup** (`playwright.config.ts`, `e2e/`):
  - The development build is served as files by `e2e/support/serve.mjs`: localhost only,
    nothing outside the build folder, every route answered with `index.html` as nginx
    does. Not `ng serve`: a test once met the dev server mid-rebuild.
  - **API:** every call to the API host is answered from `e2e/support/fixtures.ts`, an
    unknown endpoint gets a 404, and any other request leaving the machine is aborted.
  - **Signing in:** the stored session is put in place before the app starts.
  - **Failures:** any uncaught page error fails the test.
  - **axe** checks for WCAG 2.1 A and AA; a serious or critical finding fails the test.
  - **Two projects:** desktop at 1366×900, and a phone (Pixel 7 size, touch).
- **Tests** (43 run, 7 skipped as meant for the other size):
  - 14 pages across Admin and Instructor: each has its own title, loads, and passes axe;
  - signing in: the page passes axe, a correct sign-in lands on the overview with the
    right request body, and a refused one is read out with the fields marked;
  - the register taken end to end, with the request body checked;
  - the skip link on desktop, the drawer on a phone, and no sideways scroll on five pages
    at phone width.
- **What axe found, all fixed:**
  - **Visible text missing from the accessible name** (WCAG 2.5.3):
    - **Sidebar profile link:** now named by screen-reader text, as the initials and
      name it shows could not both go in an `aria-label`.
    - **"Logout"** (named "Sign out"): it now says "Sign out", on the "Access denied"
      page too.
    - **The clock switch** ("24h", named "Switch to the 12-hour clock"): now "24h clock,
      switch to 12h".
    - **Schedule's Clocks changed, Notify Instructors and Add Session:** each name now
      starts with its visible label.
    - **Sales' day buttons** ("Sat", named "Saturday"): the full name is now
      screen-reader text.
  - **Selects with no name:** Attendance's group, instructor and sort filters; Students'
    risk and renewal filters.
  - **The instructor's Overview had no `<h1>`.** It has one now. Its Today / Week / Month
    toggle has `aria-pressed`: the choice was shown by colour alone.
  - **Contrast:**
    - **Sidebar:** the active item was white on #3b82f6 (3.7:1) and is now #2d63bb
      (5.8:1). The role badge text was 3.6:1 and is now 5:1.
    - **Register:** the avatars and status buttons were white on light green, red and
      amber (2.1–3.8:1) and now use the `*-solid` shades.
    - **Toasts:** the text uses the `-foreground` shades. PrimeNG's error red was 4.4:1.
    - **Sales:** a hint at 70% opacity was 3:1; it is now full strength.
    - **Light-theme tokens darkened slightly:**
      - secondary #3e6db5 to #3a66aa;
      - success-foreground #027a48 to #027545;
      - warning-foreground #b54708 to #ae4408.

      This clears the 4.1–4.3:1 left over from A-04, as text on the tints and on
      `background-alt`. The dark theme is unchanged.

  - **Sign-in button:** it was disabled while the form was invalid, so pressing it did
    nothing and said nothing. The focus-the-first-error added in A-04 could not be
    reached. It is now disabled only while signing in.

- **CI:** a second job, `e2e`, runs `npm run e2e` with the runner's Chrome and keeps the
  traces of any failure.
- **Validation:**
  - unit tests: all batches exit 0, 62 files / 297 tests;
  - end-to-end: 43 passed, 0 failed;
  - lint: 0 errors;
  - build: 590.17 kB initial.

## Phase 7 audit (T-04, T-05)

- **Independent review** of the Phase 7 diff found no high-severity problems. Six findings,
  all fixed:
  1. **An API call with no fixture did not fail an end-to-end test (Medium).** The page
     showed an error toast and the test passed, so axe was checking pages that had half
     failed to load. The toast-colour fix in T-05 had been measured on exactly those
     toasts.
     - `e2e/support/test.ts` now checks after every test: no uncaught page error, and no
       unanswered API call.
     - "Loaded" now means the network is idle and there is no error toast. Before, it
       meant no "Loading" text, which other spinners got past.
     - Nine missing fixtures added: the session syllabus, group history, availability,
       time off, workload, register compliance, sales holds and candidates, and the
       attendance summary.
  2. **The register's end-to-end class belonged to another instructor.** It now belongs
     to the one signed in, as in real use.
  3. **Clock- and date-dependent tests:** the KPI month and the class's times are now
     worked out when each test runs, not when the file loads or from fixed fixture
     dates.
  4. **The test server could die on a malformed address.** Every request now gets an
     answer.
  5. **Docs out of step:** AGENTS.md and PrimeNG's 500 shade now carry the new
     secondary, #3a66aa.
  6. **Dark mode was never checked by axe.** Every page now also runs in dark mode at
     the desktop size. Fixed from that:
     - The sidebar's active item in dark mode was white on #3b82f6 (3.7:1). It is now
       #2d63bb, as in light.
     - **White text on secondary fills** (active tabs, pills, toggles, buttons) was 3.3:1
       in dark mode. It now uses `--color-secondary-content`, which the design already
       had (white in light, dark ink in dark) but no component used. 25 places, plus two
       filter buttons whose colour is bound.
     - **Dark secondary as text** on its own tint was 4.1:1. It goes from #5a8fd6 to
       #6a9be0 (4.7:1).
     - **PrimeNG's outlined and text buttons** in dark mode drew their label in the
       primary navy on near-black (1.8:1). The preset now gives those two variants
       `--color-brand-text`.
     - **The register's "not marked" avatar** was white on the muted grey (2.6:1). It now
       uses the new `--color-muted-solid`.
- **Validation:**
  - end-to-end: 60 passed (15 of them dark), 0 failed;
  - unit tests: all batches exit 0, 62 files / 297 tests;
  - lint: 0 errors;
  - build: 590.88 kB initial.
- **The user's decisions, for the phases ahead:**
  - Phase 8: design the app icon here.
  - Phase 9: choose the monitoring setup here.
  - PDFs: instructor and student names are always in English, so no Arabic font is
    needed.

## PWA-01 to PWA-03 — An installable app

- **F-09 is skipped for now**, at the user's request. The split stays on the roadmap.
- **The app icon** (`public/icons/icon.svg`), designed here at the user's request. It is an
  original mark:
  - a navy tile in the app's primary colour;
  - a bold white "M" drawn as two peaks and a valley ("Mind Valley");
  - a green and a purple leaf sprouting in the valley, a nod to the school's own colours
    without copying its logo.
- **Rendered with the installed Chrome:**
  - 192 and 512 px;
  - a 512 maskable one (full-bleed tile, the drawing inside the central 80%);
  - a 180 px Apple touch icon;
  - a 32 px favicon, also wrapped as `favicon.ico`.

  The sign-in card and the sidebar now show this icon instead of a stock
  graduation-cap glyph.

- **Manifest** (`public/manifest.webmanifest`): name, short name, standalone display,
  start URL, theme and background colours, and the icons. `index.html` links it, along
  with the SVG icon, the Apple icon, a theme colour and a description.
- **Service worker:** Angular's (`@angular/service-worker`, pinned to the core version;
  production `npm audit` 0), configured in `ngsw-config.json`.
  - **It keeps the app's own files only:** the shell prefetched, images and fonts on
    first use. There is no `dataGroups`, so nothing from the API is ever cached: the data
    is about children and devices are shared.
  - **Registration:** production builds only, after the page has loaded.
  - **No client library:** `PwaService` drives the worker with the browser's own APIs: a
    message listener for `VERSION_READY`, and a `CHECK_FOR_UPDATES` message every six
    hours for tabs left open all day. Angular's client would have added to the first
    download.
- **Notices** (`app-pwa-status`, over every page, the sign-in page included, in a polite
  live region):
  - **offline:** "nothing can be saved until you're back";
  - **a new version is ready**, with a Reload button. Unsaved work is still guarded by the
    page's own `beforeunload`.
- **Install:** the browser's install offer is held back, and an "Install app" button
  shows in the sidebar footer while it lasts.
- **Servers:** `index.html`, `ngsw.json`, `ngsw-worker.js` and the manifest are sent with
  `Cache-Control: no-cache` in `nginx.conf` and `vercel.json`. Otherwise the worker could
  not see a new release. `nginx.conf` also drops the `index.csr.html` fallback left from
  the removed SSR.
- **PWA-04** (a read-only offline week for instructors) is not done. It would mean
  keeping children's data on devices, and needs a security sign-off first.
- **Validation:**
  - **5 new unit tests:**
    - offline and online;
    - the install offer is kept and used once;
    - no worker in a development build;
    - the worker is registered, `VERSION_READY` raises the notice, and the six-hourly
      check is sent;
    - the status bar.
  - **2 new end-to-end tests:** the manifest and all its icons load; the offline notice
    comes and goes.
  - **The production build in Chrome:**
    - the worker takes control;
    - with the network cut, the app still opens and says it is offline;
    - 86 cached entries, none from the API;
    - a simulated release (`index.html` and its hash in `ngsw.json` changed) raises the
      update bar, and Reload runs the new release.
  - **Checks:**
    - unit tests: all batches exit 0, 63 files / 302 tests;
    - end-to-end: 64 passed;
    - lint: 0 errors;
    - build: 594.38 kB initial (budget 600).

## Phase 8 audit

- **Independent review** of the PWA commit, checked against Angular 21.2's
  `ngsw-worker.js`. It confirmed:
  - **The protocol:** `VERSION_READY` is posted once the new version is fully
    downloaded, `CHECK_FOR_UPDATES` is the right request, and a plain reload starts
    the new version (no `ACTIVATE_UPDATE` needed);
  - **Caching:** nothing from the cross-origin API is cached;
  - **Servers:** the nginx and Vercel headers work;
  - **Manifest:** the maskable icon sits inside its safe zone.
- **Four findings, all fixed:**
  1. **The bars could cover a phone dialog's buttons (Medium).** At z-index 1500 they
     sat over PrimeNG's dialogs (1100), which are bottom sheets on phones, and over the
     drawer's footer. A teacher could find Save unreachable, with Reload, which drops the
     dialog, the only way out.
     - The bars now sit beneath the drawer and dialogs (990).
     - The update bar has "Later".
     - The code comment now says which pages actually guard typed work: the register and
       the monthly report.
  2. **The worker's "this version is broken" message (`UNRECOVERABLE_STATE`) was
     ignored.** It now raises "The app needs a reload to keep working properly".
  3. **The six-hourly check went nowhere in a tab opened with a hard reload.** Such a
     tab has no controller, so the check now goes to the registered worker.
  4. **The worker is never exercised in CI**, as the end-to-end tests use the
     development build.
     - Playwright now blocks service workers, so a production-build test could not slip
       past the API fixtures.
     - The worker itself stays checked by the unit tests and by hand on the production
       build.
- **Validation:**
  - 2 more unit tests: a broken version asks for a reload; the update check goes to the
    registered worker; Later.
  - The production build checked again in Chrome: the worker takes control, the app
    opens offline, 84 cached entries with none from the API, and a simulated release
    shows the bar (now with Later) and Reload runs it.
  - **Checks:**
    - unit tests: all batches exit 0, 63 files / 303 tests;
    - end-to-end: 64 passed;
    - lint: 0 errors;
    - build: 595.15 kB initial.

## R-01 — Security headers, caching and compression

- **One header file** (`nginx-security-headers.conf`) is included in every nginx
  `location`, because a location with an `add_header` of its own drops the server's. The
  headers:
  - **Content-Security-Policy:** no inline script, no `eval`, requests to the site and
    the API only, no framing, no plugins. Styles may be inline, because PrimeNG sets them
    at runtime.
  - **HSTS**, `X-Frame-Options: DENY`, `nosniff`, `strict-origin-when-cross-origin`, and
    a permissions policy that turns off the camera, microphone, location, payment and
    USB.
- **Production build:** it no longer inlines critical CSS. The loader for it was an
  inline `onload` handler, which the policy refuses. The stylesheet now loads as an
  ordinary link.
- **Caching:**
  - hashed files (`*-HASH.js|css`, `media/`) are kept a year, as immutable;
  - icons and artwork a day;
  - the shell and the service worker's files are never cached;
  - gzip for text.
- **Vercel** sends the same headers and caching.
- **Dockerfile:**
  - Node 22, as CI uses;
  - no Playwright browser download;
  - the header file copied in;
  - the `index.csr.html` step left from the removed SSR is gone;
  - a health check added.
- **Proof:**
  - **The end-to-end server now sends these headers,** so all 68 end-to-end tests run
    under the production policy, and the test fixture fails on any refusal.
  - **`e2e/deploy-config.spec.ts`** checks:
    - Vercel's headers equal nginx's;
    - `connect-src` names the production API host;
    - pages are served with the policy.
  - **A KPI PDF downloads under the policy** (`e2e/pdf.spec.ts`), so jsPDF needs no
    `eval`.
  - **The production build in Chrome under these headers:** seven pages with no
    violations. A planted inline script was refused and reported, so the check catches
    what it should.

## R-02 — Error monitoring

- **Choice (left to us by the user):** no third-party service and no new dependency.
  Errors nobody caught go to the school's own server, to `POST /client-errors`
  (`docs/client-errors.api.md`).
- **Off by default:** `environment.errorReportUrl` is `null` until that endpoint exists.
- **`ErrorReporter`** is called by `AppErrorHandler`.
  - It skips failed requests: the server has those.
  - `provideBrowserGlobalErrorListeners()` now sends errors outside Angular (failed
    promises, script errors) to the handler too.
- **A report holds** the message, a trimmed stack, the page path with ids masked and no
  query, the build (from `main-HASH.js`), the role, the browser and the time.
  - Nothing personal: no names, emails, ids or typed text.
  - The same error is sent once a page load, at most 20 in all.
  - It goes by `sendBeacon`, without credentials, falling back to `fetch` with
    `keepalive`.
- **6 new tests:**
  - nothing is sent without an address;
  - a report's content, with ids masked and the search text gone;
  - the same error once, and the cap;
  - a failed promise unwrapped;
  - `maskIds`;
  - the handler reports what nobody caught, but not failed requests.

## R-04 — Deployment

- **`docs/deployment.md`**, for whoever deploys:
  - the two targets (Docker with nginx preferred, or Vercel);
  - a checklist before a release;
  - how to build and run;
  - what to check after a release, including the headers and the update notice;
  - rolling back, including retiring the service worker with Angular's
    `safety-worker.js`;
  - monitoring and uptime;
  - the policy in short.
- **Validation:**
  - unit tests: all batches exit 0, 64 files / 309 tests;
  - end-to-end: 68 passed, all under the policy;
  - lint: 0 errors;
  - build: 597.25 kB initial, 2.75 kB under the 600 kB budget, with the error reporter
    and global listeners about 2 kB of that. The next change to the first download
    should make room first.

## Phase 9 audit

- **Independent review** of the Phase 9 commit. It confirmed:
  - **nginx:** location precedence against the real build's file names, the `include`
    path, and that the fallback route gets the headers and `no-cache`;
  - **The policy:** nothing in the app needs what it forbids (jsPDF has no `eval`,
    PDF assets come from the same origin, downloads are blob links).
- **Six findings, all fixed:**
  1. **Errors outside Angular no longer failed end-to-end tests.** The global listeners
     mark them handled, so Playwright's `pageerror` never fires; they only reach
     `AppErrorHandler`, which logs them.
     - The fixture now fails on any console error, except the browser's own note of a
       failed request.
     - All 69 tests still pass, so no page was logging errors behind a toast.
  2. **Errors the app did not cause** reached the person and would be reported: a
     browser extension's script ("Script error."), the ResizeObserver loop notice, and
     error events with no error behind them. They are now logged as warnings only.
  3. **`sendBeacon` sends credentials.** It always does, despite the comment. Reports
     would have carried the API's cookies, tying them to a person. In Firefox and
     Safari a report could also be lost without trace: the browser makes a credentialed
     preflight, which the documented CORS settings refuse, and the beacon has already
     answered "sent".
     - Reports now go by `fetch` with `keepalive` and `credentials: 'omit'`.
     - The contract says so, and that the server must not allow credentials.
  4. **The policy check was weaker than claimed.** The end-to-end tests use the
     development build, which never inlines critical CSS, and the header check reads
     the same file the test server sends.
     - `deploy-config.spec.ts` now checks that production keeps critical-CSS inlining
       off.
     - `docs/deployment.md` says exactly what the tests cover. nginx itself is not run
       by any test: check it with `curl -I` after a change.
  5. **The Docker health check** used `localhost`, which can resolve to `::1` first,
     while nginx listens on IPv4 only. It now uses `127.0.0.1`.
  6. **A failure inside the reporter cost the person the error message.** Reporting is
     now guarded.
- **Also:** `favicon.ico` now gets the one-day caching rule.
- **Validation:**
  - 3 new or changed tests: errors not ours are quiet; the message survives a reporter
    failure; reports go without credentials.
  - **Checks:**
    - unit tests: all batches exit 0, 64 files / 311 tests;
    - end-to-end: 69 passed;
    - lint: 0 errors;
    - build: 597.48 kB initial.

## Backend answers, and what changed because of them

The backend session read the backend's source and answered the open questions
(`docs/backend-requests.md` records every answer). Two meant the frontend was wrong.

- **The register's 24-hour lock is gone (S-2).**
  - **What the server does:** it lets the instructor who taught a class take its
    register however late; `AttendanceService.WhyCannotEditAsync` has no time check.
    The window is only measured, as "late", and the backend's own comments name the old
    lock as the reason 112 classes had no register.
  - **What the frontend did:** it still locked instructors out after a day. That copied
    the lock the server had dropped, so late registers could only ever be filled in by
    operations.
  - **This reverses a Phase 0 decision,** taken when the server was believed to refuse
    late registers. The outstanding-work window's way out ("It didn't happen") stays.
  - **Session page:** the register is for operations, or the instructor who taught this
    class, however late, as the server decides. After the window it is marked "Late: it
    is recorded as a late register". Another instructor gets no buttons; the server
    would refuse them.
  - **Outstanding-work window:** a late register is the instructor's to take: "Mark the
    register" as well as "It didn't happen". The window stays until it is done.
  - **Tests:** the specs that asserted the lock now assert the opposite. A new one checks
    an instructor who did not teach the class gets no buttons.
- **A group with no end date yet could not be saved (Q-2).** The server refuses
  `endDate: null` with a 400, since `EndDate` is a non-nullable `DateOnly`. The Phase 0
  fix that sent null was wrong against the real server.
  - Both group forms now send the start date when there is no end, as the backend
    advised; it works the end out from the classes.
  - The test now asserts the start date is sent.
- **Recorded, not changed here:**
  - **Q-6:** a blank email on `PUT /users/{id}` clears the stored one. Every frontend
    caller already sends it back; the backend is raising a patch-semantics fix.
  - **Q-5:** `GET /schedule?from=` alone is unbounded. The Groups list needs every
    remaining class to count them, so the fix is server paging (B-6), not a cap.
  - **S-3:** there is no forced-reset mechanism for `pass2word` students.
  - **S-4:** the cookies are `SameSite=None`.
- **Answered, nothing to do:**
  - **Q-1:** a `groupId` on `PUT /users/{id}` adds a group, never replaces.
  - **Q-3:** "Mine" is filtered on the server.
  - **Q-4:** an instructor id of 0 is already treated as none.
  - **S-1:** student writes are refused on the server.
- **Validation:**
  - unit tests: all batches exit 0, 64 files / 311 tests;
  - end-to-end: 69 passed;
  - lint: 0 errors.

## Phone numbers kept on the group page (Q-6, follow-up)

- **What the backend confirmed:** `PUT /users/{id}` clears every field it is not sent:
  email, phone, and an instructor's weekly capacity. The phone is the one way to reach a
  family.
- **Where phones were being wiped:** the group page's two calls sent no phone, so adding
  a student to a group, or editing one from it, cleared the family's number.
  - **"Add student"** now sends the phone from the student list.
  - **"Edit student"** first reads the student's details, since the group's list carries
    no phone, and sends the stored phone back.
- **Checked, already safe:** the other callers already round-trip the fields: the
  students page edit and bulk assign, the student page edit, and the instructor form
  (with its weekly capacity).
- **The real fix is the server's:** patch semantics, B-8 in `docs/backend-requests.md`.
  Until then, any new caller of `updateUser` must send every stored field back.
- **Validation:** 2 tests, both failing without the change:
  - "add student" sends the phone;
  - "edit student" reads the student and sends the phone back.

## One group's classes, and the Groups list's count (B-5)

- **Backend** (branch `feat/schedule-bounds-and-group-filter`, not merged yet):
  - `GET /schedule` takes an optional `groupId`. It narrows what the user may see and never
    widens it: the role scoping still applies.
  - Each group carries `upcomingSessions`: its scheduled classes from now on. Cancelled and
    completed ones are not counted, nor past ones still marked scheduled.
- **Group page:** asks for its own classes only. It still filters the answer, so an older
  server that ignores `groupId` gives the same result.
- **Groups list:** used to download every future class of every group, on every load, to
  count what each group had left. It now uses `upcomingSessions`, and fetches the
  timetable only when a group lacks it (an older server). A group with nothing scheduled
  still shows what its courses have left, as before.
- **End-to-end:** the offline test now waits for the page to finish loading before the
  connection drops. A lazy chunk still on its way failed to load and failed the test about
  one run in six; 20 runs in a row now pass.
- **Validation:**
  - unit tests: 2 for the Groups list (server count with no timetable fetch; the fallback
    fetch) and 1 for the group page (`groupId` sent);
  - end-to-end: 69 passed;
  - lint: 0 errors; build 597.48 kB of the 600 kB budget;
  - backend: 293 tests pass, 2 new for the count.

## The Sessions page, a week or a month at a time (B-6)

- **Before:** the Sessions (attendance) page opened on "All Time". It downloaded every
  class the school had ever had and filtered them in the browser, a list that grew every
  week.
- **Now** (the user's choice of three options):
  - it opens on **this school week** (Saturday to Friday);
  - **Today** and **This week** are as before;
  - **Month** shows a stepper (previous month, its name, next month) and asks for that
    month only;
  - "All Time" is gone.
  - Filters, counts and search work as before, within the dates on show.
  - Each view asks the server for its own dates, through `latestRequest()`, so a quick
    step through months cannot show an older answer.
  - **Reset Filters** goes back to this week.
- **No backend change:** `GET /schedule` already takes `from` and `to`.
- **Validation:**
  - unit tests: 6 new. The range for today, a school week, and a month across a year
    end. The page asks for this week and steps back a month, and 2 of them fail with the
    old unbounded request. Classes outside the dates on show are left out. 65 files /
    322 tests pass.
  - end-to-end: a new test checks the request is bounded, the month stepper, and axe on
    both sizes. 71 passed.
  - lint: 0 errors.
  - build: 597.49 kB of the 600 kB budget.

## Instructor KPIs on the server (B-1), and switched on

- **Backend** (branch `feat/instructor-kpis`, cc476e8): the ten endpoints of
  `docs/instructor-kpis.api.md`.
  - The figures reuse the rules already in use: `ReportingMonth` for who is owed a report,
    and the register compliance query for registers. The KPI page and those pages count
    the same things.
  - Four new tables, from an additive migration.
  - 73 new tests: the rules, what may happen when, and the activity log lines. 366 backend
    tests pass.
  - Every query was checked to translate to SQL. There is no database here, so the
    endpoints have not been run against one.
- **Found while building it:** counted as the compliance report counts it, a class still
  inside its 24-hour register window was "never taken". Approved on the 1st, a month would
  have frozen its last evening's classes that way for good. Now:
  - registers count only once their window has closed;
  - approval opens on the 2nd. The page says so, and says why on the 1st ("Last registers
    still open").
- **Switched on** in production (`environment.ts`), on its own branch, to merge only once
  the backend is live.
- The "As built" section of the contract records what the server decided where the
  contract left room.

## Error reports reach the school's server (B-2)

- **Backend** (branch `feat/client-errors`):
  - `POST /client-errors`, as the contract says, and `POST /client-errors/csp` for what
    the browser refuses under the policy, in both shapes browsers send.
  - Everything is cleaned again on arrival (query strings, email addresses, ids in
    paths), and neither the user nor the address is stored.
  - Rate-limited for each address. Kept 90 days.
  - One in-app note to the admins on evenings with new errors.
  - 13 new tests; 379 backend tests pass. The queries were checked to translate to SQL.
    There is no database here to run them against.
- **Frontend** (branch `feat/client-errors-on`):
  - `errorReportUrl` is set in production. The development build stays `null`, so
    developers' errors stay out.
  - The policy reports refusals: `report-to` with `Reporting-Endpoints`, and
    `report-uri`. Both are in `nginx-security-headers.conf` and `vercel.json`.
  - The `Reporting-Endpoints` value has double quotes in it, so nginx takes it in single
    quotes. `e2e/deploy-config.spec.ts` and `e2e/support/serve.mjs` now read either
    quote. A new check makes sure the policy, the header and `errorReportUrl` name the
    same API.
  - The notification list knows the new "ClientErrors" kind. It also knows the two
    session-claim kinds the server already sent, which had no icon.

## Notifications on the phone, for the rest of the system

- **Backend**: two new kinds, `ReportsDue` and `KpiReportSent`, and
  `SessionScheduled` now reaches a phone as well as an inbox. A class added to a
  timetable is one message per instructor rather than one per class, which is
  what the volume argument against pushing it used to be about.
- **Backend**: `MonthlyReportChase` — from the 25th to the end of the month, each
  evening, whoever still owes monthly reports is asked, and the admins get the
  same list once. The figures come from `IKpiRepository.GetFiguresAsync`, the same
  source the KPI page is scored from, so what somebody is chased for and what
  they are measured on cannot disagree.
- **Backend**: sending a month's KPI report to the owner now tells the admins and
  the sender that it left. `POST /kpis/months/{month}/send` carries the caller.
- **Frontend**: the notification list knows the five kinds the server had already
  started sending — the three register ones, plus the two above — and
  `notificationIcon()` falls back to a bell for a kind this build has not heard
  of. Reading the map directly gave `undefined`, which renders as a blank where
  every other row has a glyph; that is the second time a kind has shipped looking
  broken that way, hence the fallback rather than another five entries.

## The owner's KPI report: this month, and why

- **This month only.** The six-month trend table is gone from the PDF, and the
  sheet no longer fetches history to build it. The owner is sent this to answer
  "how did November go"; six columns of percentages answered a different
  question and crowded out what the figures were counted from.
- **The arithmetic is on the page.** Each indicator now prints the points it put
  into the overall — "14.6 of 40 points" — so the sheet says where a score was
  lost. `contributions()` renormalises the weights exactly as
  `InstructorKpis.Overall` does on the server, so the parts always add up to the
  headline; a month with an unmeasured indicator says so in a line.
- **Meters** under each figure, with the Good and Excellent cut-offs marked, so
  80% can be seen as near or far from where it needed to be. Band verdicts are
  filled chips rather than coloured text, and never colour alone.
- **The all-instructors page** leads with the school: average, how many were
  measured, how many need attention, then the three indicators counted across
  everyone (not averaged, so a two-class instructor does not weigh as much as a
  forty-class one). The table is ranked worst first.
- **"The month in words"** spells each figure out in a sentence, for an owner who
  reads the page rather than scans it.
- Found by rendering it and looking: a month with nothing to measure printed
  "0 of 100 points" under a headline showing a dash. It now says "nothing to
  measure".

## The reports page opens on the month being chased

- **What changed:** the month box on `/evaluations` defaults to the previous month
  until the 25th, and to the current month from the 25th to the end of it. The
  turnover day is `REPORTING_MONTH_FROM_DAY` in `core/utils/date.utils.ts`, which
  matches `MonthlyReportChase.FromDay` on the server. The detail page's fallback
  for an address typed by hand uses the same helper.
- **Why:** the 25th is the day the server starts reminding instructors about this
  month's reports, and the deadline is the end of the same month. Everybody
  arriving on the page in those last days landed on the month already finished and
  had to change the box before they could write anything.
- **Files:** `core/utils/date.utils.ts` (+ spec);
  `features/evaluations/evaluations.component.ts` (+ spec);
  `features/evaluations/evaluation-detail/evaluation-detail.component.ts`.
- **Validation:** 65 files / 340 tests pass (7 new; the two page tests fail against
  the old default). Lint 0 errors, build passes.

## Putting a cancelled class back on

- **What changed:** a cancelled class shows a green **Put this class back on** button on
  the session page, next to Edit and Delete, and the same action inside the edit form's
  status field. The register's locked message says "Cancelled session — put it back on to
  take the register". `restoreSession()` asks through `ConfirmService` and then sends the
  status alone. The old ghost **Undo** is now **Never mind**, and only appears where it
  means that: a live class somebody is about to cancel.
- **Why:** the way back existed but nobody could find it. It was a faint ghost button
  inside the edit form, beside a solid red "Cancel this class", in a box whose words were
  about cancelling — the identical box shown when arming a cancellation, because both
  states were the single signal `editStatus === 'Cancelled'`. A new `wasCancelled()` tells
  the two apart.
- **Restores to Scheduled, not Completed,** on purpose: taking the register is what
  completes a class, and the server only does that for a Scheduled one
  (`AttendanceService.CompleteSessionIfScheduledAsync`). So restore → take the register →
  the server marks it complete and advances the course.
- **What it does not undo:** a cancellation that shifted the schedule also moved every
  later class a week and created a replacement. The confirmation says so; restoring alone
  leaves the duplicate.
- **Files:** `features/sessions/session-detail/session-detail.component.{ts,html,scss}`;
  `features/schedule/session-detail-panel/session-detail-panel.component.{ts,html}` (+ spec);
  new `e2e/cancelled-session.spec.ts`.
- **Validation:** 65 files / 344 tests pass (4 new); 4 e2e pass at both sizes, axe clean;
  lint 0 errors, build passes. Screenshotted in both themes before calling it done — which
  is how the register's locked message got its pointer.

## A reason instead of a report

- **What changed:** an instructor can say there is not going to be a report for a child and
  why — **No report** on the month's list, **No report needed** on the report itself, both
  through `ConfirmService.askText()` so the reason is required. The row then reads **No
  report needed** with the reason quoted under it, and the month counts as answered: the
  KPI's report figures treat anything that is not a draft as handed in, so nobody is chased
  for a report that should not exist. Operations sees the reason on the row and can throw it
  out with **Ask for it** / **Ask for it after all**, which puts the child back as a draft
  and notifies the instructor.
- **Why:** a child who stopped coming in week one has nothing to report on, and the choice
  was between fourteen invented scores and a hole in the month that somebody chases every
  week. A sentence is the honest answer, and it is the one operations actually wants.
- **How it comes off:** writing the report is the only control needed —
  `MonthlyEvaluationService.SaveAsync` clears the reason when it saves over an excused
  month. `ClearExcuse` also clears `SubmittedAt`, which stood in for a hand-in date;
  leaving it would have the month's figures still counting a dismissed reason as answered.
- **Not released, and not drawn:** an excused month refuses `release` (there is no report to
  send) and is left out of "save all as PDF", because its page would be blanks.
- **Backend:** `EvaluationStatus.Excused = 4`; `MonthlyEvaluation.ExcuseReason/ExcusedAt/
ExcusedBy`; `POST /evaluations/excuse` (instructor or admin) and
  `POST /evaluations/{id}/dismiss-excuse` (admin); migration `AddEvaluationExcuse`.
  8 new service tests, 487 pass.
- **Files:** `core/interfaces/MonthlyEvaluation.ts`, `core/services/lms.service.ts`,
  `features/evaluations/evaluations.component.{ts,html,scss}` (+ spec),
  `features/evaluations/evaluation-detail/evaluation-detail.component.{ts,html,scss}` (+ spec).
- **Validation:** 65 files / 358 tests pass (14 new); lint 0 errors, build passes.

## The rota reads straight, and a class can be called off from a phone

- **What changed:** two unrelated things on operations' own screens.
  - The rota grid takes a `<colgroup>` and `table-layout: fixed`, with a width on the
    name column only, so the seven days share what is left in equal columns. The name
    column's `text-align: left` is now written `.grid .grid__who`.
  - A mobile schedule card shows a cancel icon for an admin. It raises
    `cancelRequested`; the schedule page opens the same `app-cancel-session-dialog` the
    class's own page uses, and reloads the week on success.
- **Why:** the rota's columns were sized by their own longest word -- WEDNESDAY wide,
  SUNDAY narrow -- so the ticks sat under nothing in particular, and every name was
  centred: `.grid th` is one class plus one element, which beat `.grid__who` on
  specificity. The cancel icon is for the morning phone call, where four taps into a
  class's page is three too many.
- **Not a shortcut past the question:** the icon opens the shared dialog, so the cause
  and the reason are still asked for, and whether the rest of the course moves back a
  week is still a choice. A cancelled or already-taught class has no icon, and the
  server refuses anybody but an admin regardless of what the screen offers.
- **Files:** `features/operations/operations-rota/operations-rota.component.{html,scss}`;
  `features/schedule/weekly-schedule/weekly-schedule.component.{ts,html}` (+ spec);
  `features/schedule/schedule.component.{ts,html}`.
- **Validation:** 65 files / 363 tests pass (5 new); format and lint clean (0 errors),
  production build passes.

## Running the frontend tests

`npm run test:ci` (or `ng test`). Not `npx vitest` — the `@angular/build:unit-test`
builder is what calls `TestBed.initTestEnvironment()`, so running Vitest directly
fails every TestBed spec with "Need to call TestBed.initTestEnvironment() first".
Together with the upper-case drive rule in AGENTS.md §6, that accounts for both
ways the suite appears to be broken when it is not. 65 files, 344 tests pass.

## A child can be taken off the group from the session page

- **What changed:** the register on a session page carries a "Remove" control per child for
  operations, which asks first and then ends the group membership
  (`LmsService.removeStudentFromGroup`, already in the service). The row is dropped from
  `records()` rather than by reloading the page.
- **Why:** asked for directly. A child who has stopped coming is noticed while the register is
  being taken, and until now that meant leaving the session page, finding the group and doing
  it there.
- **Files:** `features/sessions/session-detail/session-detail.component.{ts,html}`;
  new `session-register.remove.scss`; `session-register.phone.scss` (a `remove` grid area at
  the foot of the phone card); new `session-remove-student.spec.ts`.
- **Decisions:**
  - **Not reloading after the removal.** An operator part-way through a register would
    otherwise lose every mark typed for everybody else. Removing the one row keeps the rest,
    and `isDirty` is deliberately left alone so the page still reads as unsaved.
  - **Not gated on `isAttendanceDisabled`.** Admin plus a group is the whole condition: the
    class is usually already over by the time anyone notices. A class with no group (a trial
    or a makeup) hangs its students off the session itself, so there is no membership to end
    and the column is absent.
  - **Wording says what the server does.** `GroupStudent.LeftAt` is set rather than the row
    deleted, so attendance, reports and certificates survive; "remove" reads like a deletion,
    so the confirmation says plainly that nothing recorded is lost.
  - **Styles in their own sheet.** `session-detail.component.scss` was already 571 bytes over
    the 24 kB component-style budget before this change; adding to it made that worse, so the
    new rules sit beside it as `session-register.phone.scss` already does. The overage is back
    to exactly where it was.
- **Validation:** 67 files / 372 tests pass (6 new); format and lint clean (0 errors);
  production build passes, initial bundle 598.63 kB.

## A paused group's classes read as "On hold", not "Cancelled"

- **What changed:** `isOnHold` in `core/utils/cancellation.utils.ts` is the one rule: a class is
  on hold when it is cancelled _and_ its group's status is `Stopped`. The week's card shows
  "On hold" with a pause icon on a muted pill and a grey left accent instead of the red
  "Cancelled"; the panel and the session page head their note "Off because the group is on
  hold". The recorded reason stays on show in every case. Needs `groupStatus` on the session
  payload (backend `c0d494f`).
- **Why:** reported against PB-044, which is on hold with twelve weekly classes still on the
  schedule. Putting a group on hold cancels everything it has booked, on purpose, so a term's
  pause read as a term of cancellations.
- **Files:** `core/utils/cancellation.utils.ts` (+ spec); `core/interfaces/ScheduleSession.ts`;
  `features/schedule/weekly-schedule/weekly-schedule.component.ts` (+ spec);
  `features/schedule/session-detail-panel/session-detail-panel.component.{ts,html,scss}`;
  `features/sessions/session-detail/session-detail.component.{ts,html}`; the overflow sheet
  `session-register.remove.scss` renamed `session-detail.extras.scss`, which now holds both it
  and the muted note.
- **Decisions:**
  - **The label changes, the status does not.** The class is still `Cancelled` on the server and
    still refuses a register. This is only what it is called.
  - **The reason survives.** PB-044's classes say "Holiday / Vacation Break", so a class can be
    both on a paused group and off for a holiday. The note renders even where the group is on
    hold and no reason was recorded.
  - **`Archived` is excluded.** An archived group is retired, not paused; "on hold" would
    promise it was coming back.
  - **One shared predicate**, so the card, the panel and the page cannot drift. The two
    availability matrices already skip cancelled classes, so they needed nothing.
- **Validation:** 67 files / 380 tests pass (8 new); format and lint clean (0 errors);
  production build passes, initial bundle 598.69 kB.
- **Remaining:** schedule analytics still counts a paused group's classes as cancellations,
  which flatters nothing but distorts the figure. Left alone: whether a pause counts as a
  cancellation in the statistics is a decision, not a bug.

## 12 December 2026 — a hold stops filling the timetable with cancellations

- **What changed (backend-led):** putting a group on hold used to cancel every class ahead of
  it. It now deletes the ones nothing has happened to and cancels only those that carry a
  register, an instructor's claim, an evaluation or a trial booking. Resuming regenerates the
  course from its progress, so the deleted weeks come back. Frontend change is one word: the
  stopped-group toast says classes were "taken off the timetable" rather than "called off",
  since some of them no longer exist to be called off. `cancelledCount` now reports both.
- **Why:** a group held for two months grew eight cancelled classes nobody cancelled, and
  resuming laid the course out again on top of them. That is how one course came to hold three
  rows for the same session number.
- **Files:** `features/groups/group-detail/group-detail.component.ts`. Backend: `LMS.Core/
SessionHold.cs` (new, + tests), `IGroupRepository`, `GroupRepository`, `GroupService`.
- **Validation:** 67 files / 380 tests pass; format and lint clean (0 errors); production build
  passes. Backend 502 tests pass (7 new).

## 14 December 2026 — a class with no group can change who is on it

- **What changed:** a trial, recap or make-up has no group to read a roll from, so its
  attendance rows _are_ the roll. Operations can now add and remove children on the session
  page after the class is created. A child added sits at the new `Pending` status — on the
  roll, unmarked — and can be taken off again freely; once somebody has marked them the
  removal is refused, in the page and again on the server.
- **Why:** the roll was fixed at creation. The only way to add somebody afterwards was to mark
  them present, which recorded a class still days away as already attended by everyone on it.
- **Files:** `core/services/lms.service.ts` (two calls);
  `features/sessions/session-detail/session-detail.component.{ts,html}`;
  `session-detail.extras.scss` (the roll bar); new `session-standalone-roll.spec.ts` (10 tests);
  `getStudents` stubbed in the three existing session-detail specs. Backend: `AttendanceStatus.
Pending`, `LMS.Core/StandaloneRoll.cs` (+13 tests), two endpoints under
  `Schedule/sessions/{id}/students`.
- **Decisions:**
  - **Pending is a place on the roll, not a mark.** Everything asking whether a register has
    been taken ignores it, so a trial whose children are all pending is still chased — and such
    a class now reports a roll size, where it used to report zero and was never asked about.
  - **A marked child stays.** The mark is the only record of whether a child was in a room on a
    day. The page says so without a round trip; the server refuses it too.
  - **A class belonging to a group refuses both.** Its roll is the group's, and adding here
    would put a child in one class and not the next.
  - **Typed marks survive an add.** The roster merges rather than rebuilds, so adding a child
    to a half-taken register does not drop what was typed.
- **Validation:** 68 files / 390 tests pass (10 new); format and lint clean (0 errors);
  production build passes. Backend 515 tests pass (13 new).

## 15 December 2026 — The student picker fits a phone, and Remove says its own name

- **What changed:** a select's list, which hangs off `<body>`, is capped at the width of the
  screen and wraps a long option instead of widening to it. The two Remove buttons on the
  register now read "Remove X from the group" / "…from this class" to their accessible name.
- **Why:** reported from a phone: the list of children to add ran off the screen, so the
  names at the end of it could not be read. The list takes its width from its own longest
  option rather than from the field it belongs to, and a child's full name runs to four or
  five words — at 360 px the list started 11 px off the left edge of the screen. Separately,
  the Remove buttons shipped in `c1c4c59` and `d2783f9` carried an accessible name ("Take X
  off the group") that did not contain their visible text ("Remove"), which is the axe rule
  `label-content-name-mismatch` (serious). That failed five end-to-end tests on `main` —
  CI does not run them, so it went out unnoticed.
- **Files:** `src/styles.css` (one rule, beside the other phone-wide PrimeNG overrides);
  `features/sessions/session-detail/session-detail.component.html` (two `aria-label`s, and
  the two specs that assert them); `e2e/register.spec.ts` (new test).
- **Decision:** fixed globally rather than on this one select. Every `appendTo="body"` select
  in the app — students, groups, student detail — has the same defect for the same reason,
  and a name long enough to trigger it is ordinary here.
- **Validation:** the new end-to-end test fails against the old CSS (list at x = −11.2) and
  passes with it. 77 end-to-end tests pass across desktop and phone (0 failures, down from 5);
  68 files / 390 unit tests pass; format and lint clean (0 errors); production build passes.
- **Remaining:** the e2e suite is not part of CI (`ci.yml` runs format, lint, unit tests and
  the build), which is why an axe regression reached `main`. Worth adding.

## 15 December 2026 — A class the server keeps is no longer hidden

- **What changed:** both places that delete a class — the schedule's session panel and the
  session page — now read which of the two things the server did. A real delete is unchanged.
  A class the server kept and called off instead stays on the timetable, is shown as
  Cancelled, and the person who pressed Delete is told so in those words rather than being
  congratulated on a deletion that did not happen. The rule is one tested helper,
  `core/utils/session-delete.utils.ts`.
- **Why:** the server does not always delete. A class whose register has been taken is kept
  and cancelled, and says so (200 with a message, against 204 for a real delete). Both pages
  ignored the difference, said "Session deleted successfully", and took the class off the
  screen — so it came back on the next load. On 14 December a recap was "deleted" twice for
  this reason, four hours apart by two different people, and sat on the timetable as a
  cancelled class beside the real one until it was removed by hand.
- **Files:** new `core/utils/session-delete.utils.{ts,spec.ts}` (5 tests);
  `features/schedule/session-detail-panel/session-detail-panel.component.ts`;
  `features/sessions/session-detail/session-detail.component.ts`; new
  `session-delete-kept.spec.ts` (2 tests).
- **Decision:** the server's rule is kept. A register is the only record of who was in a room
  on a day, so a class that has one is not thrown away — the fix is to say that plainly, not
  to force the delete through.
- **Validation:** the new page test fails against the old code (it navigated away) and passes
  with it. 70 files / 397 tests pass (7 new); 77 end-to-end tests pass; format and lint clean
  (0 errors); production build passes.
- **Remaining:** what made that recap undeletable in the first place is that creating a class
  with no group wrote everyone down as Present. That is fixed in backend `d961209` (children
  go on as Pending, which is not a register) but **is not deployed**: until it is, every
  standalone class in production is undeletable from the moment it is created.

## 15 December 2026 — Several students at once, created and enrolled

- **What changed:** two batch paths replace the one-at-a-time forms.
  - **Adding to a group**: the group's Add Students list is now a tick list — tick several, or
    "Tick all N" for whatever the search is showing — and sends one request to the new
    `POST /groups/{id}/students`. It no longer goes through a whole-record user update.
  - **Creating**: a new shared form, `shared/components/create-students`, takes a row per
    child (name, phone, email, group), each row carrying its own group so one intake can be
    split between two. It is on the Students page as "Add Several", and inside a group as
    "Create New Students", where the group is fixed and the column is dropped. Only the name
    is required.
- **Why:** a school takes in a class, not a child. Enrolling eight children meant reopening a
  form eight times, retyping the group each time and waiting for a page reload between them.
  Adding to a group was worse than slow: it sent a full user update, which replaces the whole
  record, so the phone had to be read back and resent or the family's one contact number was
  cleared.
- **Files:** new `shared/components/create-students/*` (+ spec, 9 tests);
  `core/services/lms.service.ts` and `core/interfaces/User.ts` (two calls, two types);
  `features/students/students.component.{ts,html}`;
  `features/groups/group-detail/group-detail.component.{ts,html}` (+ its workflows spec);
  new `e2e/create-students.spec.ts`. Backend: `LMS.Core/StudentIntake.cs` (+18 tests),
  `POST /students/batch` and `POST /groups/{id}/students`.
- **Decisions:**
  - **The batch is checked whole before anything is written.** Half a class enrolled, with no
    way to tell which half, is worse than a refusal naming the rows to fix — so one bad row
    stops all of them, and the message says which row and what to change.
  - **The refusal is shown beside the rows**, not only in a toast that slides away while a
    thirty-row form is being read.
  - **A child already on the group is not an error.** Two people picking the same child is
    ordinary; they are left as they are and the count reported is what actually changed.
  - **Rows are built in `ngOnInit`, not the constructor**, or the inputs are not set yet and
    every row starts in no group even when the form was opened from inside one.
- **Validation:** 71 files / 409 tests pass (9 new); 81 end-to-end tests pass (4 new); format
  and lint clean (0 errors); production build passes.
- **Also fixed, found by the new tests:** the Students toolbar did not wrap, so with a second
  button the last one sat off the side of the screen at 1366 px; the student checkboxes had no
  accessible name (critical, axe `label`); and a dialog's close button had none either
  (critical, axe `button-name`) — named on the two new dialogs here. **Remaining:** the other
  ~51 dialogs in the app still need `closeAriaLabel`. The page sweep never caught any of this
  because it does not open dialogs and its student list is empty.

## 15 December 2026 — One student picker, used in both places

- **What changed:** the tick list from the group's Add Students modal is now a shared
  component, `shared/components/student-picker`, and a class with no group uses the same one.
  On the session page the dropdown is gone: **Add students to this class** opens the list, and
  several children can go on at once in one request. Each row carries the child's name, the
  email that tells two Omars apart, **the group they are already in**, and a tick; the search
  reads all three.
- **Why:** asked for directly — the session page's dropdown showed a bare name, so there was
  no way to tell two children with the same first name apart, and it took one child at a time.
  Keeping one component rather than two copies of the markup means the next change to either
  happens once.
- **Files:** new `shared/components/student-picker/*` (+ spec, 9 tests);
  `features/groups/group-detail/group-detail.component.{ts,html}` (the search, the ticks and
  the tick-all moved out of it into the picker);
  `features/sessions/session-detail/session-detail.component.{ts,html}`; specs updated in
  both features; `e2e/create-students.spec.ts`.
- **Decisions:**
  - **The host owns the list and who is already in; the picker owns the search and the ticks.**
    A group passes its current roll, a class passes the children already on it, and neither
    has to repeat the filtering.
  - **The session roll went from one at a time to several at once.** The endpoint already took
    a list; only the page was sending one.
  - **The group dropdown's overflow test moved** to a select that still exists. It was written
    against the session page's `p-select`, which this change removes. Re-checked that it still
    fails with the `styles.css` rule taken out (list at x = −4.8).
- **Validation:** 72 files / 420 tests pass (9 new); 81 end-to-end tests pass; format and lint
  clean (0 errors); production build passes.

## Instructor hours no longer hide a week thinned by cancellations

- **What changed:** the workload DTO carries `cancelledSessionsThisWeek` /
  `cancelledHoursThisWeek`, and the team workload card now shows two figures side by side —
  "Normal total" (the week at full strength = going-ahead + called-off) and "This week" (what
  is actually going ahead) — plus an "Xh called off this week (N classes)" note when a week
  has cancellations. Previously `scheduledHours` / `sessionsThisWeek` silently dropped
  cancelled classes, so a thinned week read as spare capacity.
- **Why:** a week emptied by a paused group, a holiday or an instructor off sick made the
  booked figure fall, so a planner read it as spare capacity and piled on work. Seen in
  production: an instructor showing 1.5h booked with 3.0h called off the same week.
- **Files (frontend):** `core/interfaces/InstructorWorkload.ts`;
  `features/instructors/instructors.component.html`.
- **Files (backend):** new `LMS.Core/WeekLoad.cs` (+ `WeekLoadTests`, 5 tests) splits a
  week into going-ahead vs called-off; `DTOs/Instructors/InstructorWorkloadDto.cs`;
  `Repositories/InstructorRepository.GetWorkloadAsync` now fetches cancelled sessions too
  instead of filtering them out.
- **Validation:** backend 538 tests pass (5 new); frontend 420 tests / 72 files pass;
  format clean, lint 0 errors, production build passes.

## Moving a class and every one after it now moves the group's weekly time

- **What changed:** the "apply to all remaining sessions" edit sends `updateGroupSchedule`,
  the name the server reads, and the box beneath it ("Also change the group's weekly time")
  starts ticked. The backend (`WeeklySlots.SlotOf`, `SessionService.ApplyForwardAsync`) now
  moves only the slot the class came from, in Cairo time.
- **Why:** operations move a class forward taking it to move the group. The page sent
  `updateWeeklySchedule`, which the server ignored, so the weekly slot kept its old time and
  the next course was generated at it. PY-099's new course came out at 7:30 PM on
  8 December though the group had met at 6:00 since October. Had the flag ever arrived, the
  server would have replaced every slot with one, written in UTC.
- **Files:** `core/interfaces/ScheduleSession.ts`;
  `features/sessions/session-detail/session-detail.component.{ts,html}`;
  `session-apply-forward.spec.ts` (new).
- **Remaining:** groups already out of step with their classes need their weekly time
  setting once.

## Review fixes, December 2026: security

- **What changed:** the auth interceptor sends the token (and `withCredentials`) only to the
  API (`isApiRequest()`, matched on the `resolveApiUrl()` base), and tries a refresh only for
  an API 401. A refresh answered with 429 keeps the session and fails just that request with
  the server's message. Sign-out takes the device off push (`DELETE /push/subscriptions`,
  silent, 5 s limit) before the session ends. A tab adopts the token another tab refreshed
  for the same person instead of refreshing with a rotated-out one. `returnUrl` is followed
  only when it is an in-app path (`safeReturnUrl()`), on the login page and in the guest
  guard. Login failures are said as they are: 429 "Too many attempts", the server's lockout
  message, connection and server errors told apart from a wrong password.
- **Why:** the token went to any host the app called; a stale tab could sign the other out;
  sign-out left the device receiving the last person's notices; `?returnUrl=//evil.test`
  was followed after signing in; the new rate limit would have signed people out.
- **Files:** `core/interceptors/auth.interceptor.ts`, `core/utils/return-url.utils.ts` (new),
  `core/guards/guest.guard.ts`, `features/auth/login/login.component.ts`,
  `core/services/{session,auth,push}.service.ts`, with specs.
- **Validation:** unit specs for each case, each failing without its fix.

## Review fixes: background requests and outstanding work

- **What changed:** a `SILENT_REQUEST` context token (`silentRequest()`) that the error
  interceptor honours. The bell's poll, its mark-read, the outstanding-work count and the
  push removal use it. The bell and outstanding work drop answers that arrive after sign-out
  or for somebody else; outstanding work goes through `latestRequest()`, is asked for
  Admin/Instructor only, at most every 30 s on navigation, and straight after a register is
  saved.
- **Why:** background requests toasted errors nobody had asked about, and outstanding work
  was fetched on every navigation for every role.
- **Files:** `core/interceptors/{silent-statuses.token,error-interceptor}.ts`,
  `core/services/{notification-center,operations}.service.ts`,
  `shared/components/outstanding-work/*`, with specs.

## Review fixes: the class page and the schedule

- **What changed:** the class page follows its route parameter, keeps the Reset baseline
  current after a save, a roll merge or a removal, and shows a retry instead of leaving for
  the schedule when it cannot load. The register opens 30 minutes before the class, as the
  server now enforces, and opens by itself while the page is open. A refused delete (409:
  a taught class with a register) leaves the page, the panel and the groups page where they
  were. The schedule loads the instructor list for staff only, sends `instructorId` through
  `LmsService` for an admin's filter only, reads `?sessionId` once and clears it, loads time
  off for the visible week and says when it failed. The timeline lists 07:00 to 22:00 and
  stretches to any class outside it. The panel's effect no longer wipes edits when the
  instructor list arrives, and its link opens `/sessions/:id`.
- **Files:** `features/sessions/session-detail/*`, `features/schedule/**`,
  `core/utils/attendance.utils.ts` (`registerNotYetOpen`), with specs.

## Review fixes: groups and students

- **What changed:** pickers read `GET /groups/options` (cached). "Add to group" on the
  students page is one `POST /groups/{id}/students` and needs a group. The Edit Student
  group field says what it does: stays, leaves (`removeStudentFromGroup`) or also joins
  another group; the pre-edit GET is gone. Group writes set the page from their answer
  instead of reloading. The class list is bounded (8 weeks back, 12 ahead, with "earlier" and
  "later"). The groups page no longer downloads the timetable to count classes, says when a
  group was created without classes, and does not leave the spinner on. `Group` now
  describes the list row (no `students`, `defaultInstructorEmail`, `warning`);
  `GroupDetail` and `CreatedGroup` carry them.
- **Files:** `core/interfaces/Group.ts`, `core/services/lms.service.ts`,
  `features/groups/**`, `features/students/**`, `shared/components/{create-students,command-palette}/*`,
  `e2e/support/fixtures.ts`, with specs.

## Review fixes: sales, availability and the instructor list

- **What changed:** sales rows are patched from the answer to extend, release and trial
  outcome; a failed search clears the old slots and says so. Availability asks for one
  instructor's classes, bounds time off (today to six months), shows failures with a retry,
  and shows "Off" when a non-admin may not see the leave type. `/instructors` is the one
  instructor list (`/schedule/instructors` is no longer called).
- **Files:** `features/sales/*`, `features/availability/*`, `core/interfaces/Availability.ts`,
  `core/services/{lms,certificate}.service.ts`, with specs.

## Review fixes: failed loads, latest answers and fewer requests

- **What changed:** a retry instead of an empty state on the instructor dashboard (figures
  show a dash), the sales desk, the student home page, My learning, the instructors page's
  teaching load, a course level's sessions and the monthly report's syllabus picker. The
  instructor dashboard asks once for a range covering the school week and the month.
  Instructor figures and a monthly report's syllabus level keep only the latest answer.
  `StudentRecordService` shares `/students/me` and the class write-ups between the student
  pages for five minutes, per person, and empties itself at sign-out. The history page sends
  its start date (90 days back) and offers "Show 90 days earlier" and a Since box. Register
  compliance counts the month from local midnight.
- **Files:** `features/dashboard/**`, `features/my-learning/*`, `features/instructors/**`,
  `features/courses/*`, `features/evaluations/evaluation-detail/*`, `features/history/*`,
  `core/services/student-record.service.ts` (new), `core/utils/date.utils.ts`
  (`monthBounds`), with specs.

## Review fixes: first load

- **What changed:** the PWA notices are imported after the first paint (`AppComponent`) instead
  of being in the first download. PwaService still starts at once.
- **Why:** the security fixes above must be in the first download and added about 1 kB, to
  599.56 kB of the 600 kB budget. Now 597.13 kB (it was 598.64 kB before the review). An
  `@defer` block was tried first and added 5 kB of runtime.
- **Files:** `app.component.ts` (+ spec).
- **Validation (whole review):** 86 files / 525 unit tests pass; 83 end-to-end tests pass
  (29 skipped, as before); format clean; lint 0 errors; production build passes.

## Clean-up pass, December 2026

- **Dead code removed:** seven uncalled `LmsService` methods (`getTopic`,
  `updateGroupCourseSessions`, `updateGroupCurrentSessionNumber`, `upsertCourseLevelSession`,
  `getSessionAttendance`, `createAttendance`, `updateAttendance`) and the interfaces only they
  used (`Enrollment.ts`, the attendance DTOs, course and syllabus payloads, four `User` fields,
  `GROUP_STATUS_LABELS`, `unmarkedCount`); the `instructorKpis` feature switch (the pages are
  on everywhere; the `features` mechanism stays for the next page built ahead of its
  endpoints); `purgeLegacyAttendanceCache`; unused component members across attendance,
  groups, history, instructors, the weekly schedule, the class page, the schedule, the
  certificate dialog, the student picker, the dashboard, unauthorized and the sidebar; and
  82 style rules no template uses. `kpi-test-data.ts` moved to `src/app/testing/`.
- **One copy instead of several:** `session-form.utils.ts` (the class edit form, its payloads,
  the restore question and the cancel messages, shared by the class page and the schedule
  panel); `initials()`; `isCancelledStatus()` for every "is this cancelled" check;
  `day-matrix.utils.ts` for the two one-day grids; `DISPLAY_LOCALE` / `displayDate()` for every
  displayed date, and the month helpers in `kpi.utils` reused by evaluations and register
  compliance; the dashboard's status counts. Role filters on `/instructors`, which lists
  instructors only, are gone.
- **Rules:** every destructive question but one goes through `ConfirmService.ask()` (courses,
  group detail, groups, instructor and student detail, students and bulk delete, the class page,
  the schedule panel). The instructors page's "Remove instructor" dialog stays hand-built: it
  offers Deactivate, Delete permanently or Cancel, which a yes/no question cannot. Palette
  colours (`text-white`, `bg-white/..`, `bg-black/60`, `color: white`, a `#fff` fallback) are
  tokens now; the new `--color-solid-content` is the text on the `*-solid` fills. The slot
  finder's query goes as `HttpParams`.
- **Accessibility:** the attendance TOMORROW badge was white on amber; it is on
  `--color-warning-solid` now. (Group detail's "Remove from Group" button is the shared
  dialog's danger button since the ConfirmService move.)
- **Speed:** schedule conflicts (`core/utils/schedule-conflicts.utils.ts`) are found per
  instructor by sorting and sweeping, not by comparing every pair by name; an instructor is
  matched by id, by name only when a session has no id. The weekly timeline reads each cell
  from a map built once. Rows being edited (availability windows, Manage Group courses and
  slots, Edit Schedule slots, a new group's slots) are tracked by a key that survives edits
  (`core/utils/row-keys.ts`) instead of `$index`.
- **Wording:** cancelling with "move the rest" moves each later class into the next one's slot,
  so the checkbox, the message and the put-back-on question say "back by one class", not
  "back a week".
- **Budget:** `session-detail.component.scss` is back under the 24 kB component-style budget
  (about 23.5 kB) by sharing the mark buttons' and footer buttons' rules.
- **Validation:** 90 files / 557 unit tests pass; 83 end-to-end tests pass (29 skipped, as
  before); format clean; lint 0 errors, 15 warnings (39 before); production build passes with
  no budget warning, initial total 588.89 kB (597.13 kB before).

## 19 December 2026: a group renamed for a new track is still found by its old name

- **What changed:** groups carry `formerNames` (oldest first) from `GET /groups`,
  `GET /groups/{id}` and `GET /groups/options`. It is optional on `Group` and `GroupSummary`,
  so an older backend that leaves it out still works. Where it shows up:
  - **Groups page:** the search also matches former names, and a renamed group's card shows
    "formerly WD-095" in small muted text under its name.
  - **Group page:** the header shows "Formerly WD-095, WD-090" under the name, newest first.
  - **Command palette:** a group's former names are part of its detail line
    ("Status: Running · formerly WD-095"), and that line is searched.
  - **Group dropdowns:** `GroupOption` has a new `formerNamesText` field, and every filtered
    group `p-select` uses `filterBy="label,formerNamesText"`. That covers group detail's Edit
    Student, student detail, the Students filter, Add to group and the student form, and both
    selects in create-students.
- **Why:** the owner's rule (backend `BUSINESS_RULES.md`, "Group names"): when a group's
  active course moves to another topic, the server renames the group for that topic (WD-095
  on Programming Basics becomes PB-040) and keeps the old name. Families and staff keep using
  the old name, so every group search has to find it.
- **Files:** new `core/utils/group-names.utils.ts` (+ spec: `matchesGroupName`,
  `formerNameMatch`, `formerlyLabel`, `formerNamesText`, and `toGroupOptions` carrying the
  names); `core/interfaces/Group.ts`; `features/groups/groups.component.{ts,html}` (+ spec);
  `features/groups/group-detail/group-detail.component.{ts,html}` (+ spec);
  `shared/components/command-palette/command-palette.component.ts` (+ spec);
  `shared/components/create-students/create-students.component.{ts,html}`;
  `features/students/students.component.html`;
  `features/students/student-detail/student-detail.component.html`;
  `e2e/support/fixtures.ts` (`formerNames` on every group, `['WD-095']` on the second group
  in the list); new `e2e/group-names.spec.ts`.
- **Decisions:**
  - **Former names are always shown on a card, not only when they matched.** It is one short
    muted line, and staff who know the old name recognise the group without searching.
  - **The student picker is left alone.** It still searches a child's current group name
    only.
- **Backend:** new `GroupFormerNames` table (migration `AddGroupFormerNames`), and
  `GroupNaming.RenameForTrack` decides the rename. Four production groups changed track before
  the rule existed (MA-099, PB-039, WD-083, WD-095). The migration does not rename them; the
  owner will decide.
- **Validation:** 91 files / 580 unit tests pass (20 new); 87 end-to-end tests pass (4 new,
  29 skipped as before); format clean; lint 0 errors, 15 warnings (unchanged); production
  build passes, initial total 589.12 kB.

## Next, Phase 0: clean-up before families come in (22 December 2026)

On the `next` branch, from [next-plan.md](next-plan.md).

- **No register for a class with nobody on it.** "Mark all as …" on an empty roll counted as a
  change, which enabled Save, and the empty register went through as a success. The server
  marked the class taught and nobody knew who came: AR-060 every Sunday from October to
  December, and 25 classes since October. The page now hides bulk marking and disables Save
  when the roll is empty. For an instructor the empty roll says "Nobody is on this class's
  roll, so there is no register to take. Ask operations to add the children to the group."
  The server refuses an empty register too (400).
- **Moving several children between groups (B-7).** The group page has **Move students**
  next to Add Student. Tick who is moving and choose the group, which can be found by a former
  name. One request (`POST /groups/{to}/students` with `fromGroupId`): they join and leave
  together, so a move cannot stop half-way.
- **Backend, same phase:** the nightly admin email tells forgotten registers apart from
  classes with nobody on the roll. It no longer drops a class at 30 days, so everything since
  `Attendance:EnforcedFrom` stays in it until marked or cancelled.
- **Files:** `features/sessions/session-detail/session-detail.component.{ts,html}`
  (+ `session-register.spec.ts`); `features/groups/group-detail/group-detail.component.{ts,html}`
  (+ spec); `core/services/lms.service.ts` (`moveStudentsToGroup`).
- **Validation:** 91 files / 583 unit tests pass (3 new); format clean; lint 0 errors,
  15 warnings (unchanged); production build passes, initial total 589.12 kB.

## Next, Phase 1: the family way in (22 December 2026)

On the `next` branch, from [next-plan.md](next-plan.md). Needs the backend's `next` at
`AddFamilyAccess` and `AddIssuedCertificates` or later.

- **Sign-in by student code.** The sign-in field is "Student code or email". A family types the
  child's code (`MV-48213`, with or without the prefix, dashes or spaces); staff keep their
  email. A student account cannot sign in until the family has set a password from an invite,
  which ends the shared `pass2word` (B-9).
- **Invites.** The student's page has a **Family access** card: the code, where the family is
  (not invited, invite sent, link expired, using the app), and **Invite family** / **Send a new
  link**. The link (`/activate#token`, built from the address the app is open at) comes with
  **Copy link**, **Copy message** and **Open in WhatsApp** (the number on record, read as +20
  when typed locally). Sending a new link to a family already in the app asks first. The
  Students list filters by family access and finds a child by code.
- **`/activate`.** Reads the token from after `#`, takes it off the address, shows the child's
  first name and code, and sets the password with the server's rules (8 characters or more, not
  `pass2word`, not the code). It then signs the family in.
- **No staff-typed passwords for students.** The student forms no longer have a password field;
  the server refuses one for a student and creates students without a password.
- **Change password (B-4)** on the profile page, for everyone. The server signs the device in
  afresh. A student's profile shows the student code instead of the user id.
- **My reports** (`/my-reports`, students only): the child's released monthly reports, each
  downloadable as the same PDF operations sees. Releasing a report now notifies the family too.
- **Certificates recorded (B-3, W-07).** The certificate dialog records each certificate on the
  server before it makes the PDF, and makes none if the server refuses. A family sees only
  certificates the school issued, drawn as the school printed them (same name, date and serial);
  My learning says "will be here once the school issues it" for one that is earned but not yet
  issued, and lists issued ones from groups the child has left.
- **Family home:** the newest report and the number of certificates.
- **Bug fixed on the way:** the student page's record had no phone number, so saving the edit
  form from that page sent the phone back empty and wiped it. The server now includes it.
- **Scoping audit (backend):** `StudentReachTests` lists every endpoint a student's token can
  reach, each read for what it returns; a new one fails the test until it is reviewed.
- **Files:** `features/auth/activate/*`, `features/auth/login/*`, `features/profile/*`
  (`change-password.component`), `features/my-reports/*`,
  `features/students/student-detail/family-access-card.component.*`,
  `features/students/{students,student-detail/student-detail}.component.*`,
  `features/my-learning/*`, `features/dashboard/student-home/*`,
  `shared/components/certificate-dialog/*`, `core/utils/{student-code,family-invite,certificate-record}.utils.ts`,
  `core/interfaces/{Family,Login,User,StudentDetails,Certificate}.ts`,
  `core/services/{auth,lms}.service.ts`, `core/config/app-navigation.config.ts`, `app.routes.ts`,
  `e2e/{login,pages}.spec.ts`, `e2e/support/fixtures.ts`.
- **Validation:** 99 files / 613 unit tests pass; format clean; lint 0 errors, 15 warnings
  (unchanged); production build passes, initial total 590.00 kB; e2e passes, now with the
  student's home, My learning, My reports and the invite page under axe.

## Next, Phase 2: instructor check-in (23 December 2026)

On the `next` branch, from [next-plan.md](next-plan.md). Needs the backend's `next` at
`AddCheckIns` or later.

- **Start and End.** The class page has a **Start and end** panel for the class's own
  instructor: Start opens 15 minutes before the class and closes at its end; End stays open an
  hour after. Each press reads the phone's location once (`LocationService`, behind a platform
  check) and sends it; the server answers inside or outside the branch and keeps no
  coordinates. Online classes skip the location and start from anywhere.
- **The admin's code.** When the location is refused, missing or outside, the panel says why
  and offers the six digits from the admin's screen, which confirm the Start. `/check-in`
  (instructors, "Start a Class" in the menu) lists the classes open now; the admin's QR opens it
  as `/check-in#482913`, which starts the one open class with the code, and takes the code off
  the address.
- **Punctuality** (`/punctuality`, admins): **Today** (who has started, who is late now,
  refreshed every minute), **Month** (late arrivals over arrivals, minutes lost, not started,
  not confirmed, excused, tight moves between branches, with the classes behind them), and the
  **Check-in code** with its QR for the front desk. An admin excuses a late start, with a
  reason, from the class page.
- **My KPIs** shows the instructor's own month, marked "not part of your score yet".
- **Rooms** take a check-in location (pasted from Google Maps) and radius.
- **QR codes** are drawn by `core/utils/qr-code.ts` (byte mode, level M, versions 1 to 10)
  rather than a new dependency; its spec checks the published Reed-Solomon, format and version
  values and reads each code back independently. They are always dark on light
  (`--color-qr-dark`, `--color-qr-light`), whatever the theme.
- **Security headers:** `Permissions-Policy` now allows `geolocation=(self)` in
  `nginx-security-headers.conf` and `vercel.json`.
- **Files:** `features/check-in/*`, `features/punctuality/*`, `shared/components/qr-code/*`,
  `core/utils/{qr-code,check-in.utils}.ts`, `core/services/location.service.ts`,
  `core/interfaces/{CheckIn,Availability}.ts`, `core/services/lms.service.ts`,
  `features/sessions/session-detail/*`, `features/my-kpis/*`, `features/availability/*`,
  `core/config/app-navigation.config.ts`, `app.routes.ts`, `styles.css`, `testing/check-in-test-data.ts`,
  `e2e/pages.spec.ts`, `e2e/support/fixtures.ts`.

## Next, Phase 3: the ledger (23 December 2026)

On the `next` branch, from [next-plan.md](next-plan.md). Needs the backend's `next` at
`AddLedger` or later. Admins only: nobody else sees money.

- **Payments** (`/payments`): **Overdue** (each level past its due date, longest first, with
  the family's phone), **Not recorded** (children in running groups on a level with nothing
  recorded), **Prices** (a price per topic and level, from a date; levels already sold keep
  theirs) and **Settings** (days a family has to pay after a level starts, editable).
- **A child's page** has a **Payments** card: what is owed and held as credit, each level with
  its agreed price, discount (with reason and who gave it), due date and status, and every
  payment. **Record payment** fills in the level still owing and what is left of it. **Add a
  level** takes today's price, a discount with a reason, or an opening balance for a level
  already under way. A payment is **reversed** with a reason, never edited; a level recorded by
  mistake is **cancelled** with a reason. Both stay on the record.
- **Receipts** as PDF (A5), numbered by the server; a reversed one prints as reversed.
- Statuses and credit come from the server (`Ledger.Position`), so the card, the overdue list
  and the evening message to admins ("1 family overdue") always agree.
- **Files:** `features/payments/*`, `core/services/{ledger,receipt-pdf}.service.ts`,
  `core/utils/{money.utils,receipt-pdf}.ts`, `core/interfaces/{Ledger,Notification}.ts`,
  `features/students/student-detail/*`, `core/config/app-navigation.config.ts`,
  `app.routes.ts`, `e2e/pages.spec.ts`, `e2e/support/fixtures.ts`.
- **Not built yet** (proposed in next-plan.md): charging families for cancellations beyond
  two per level, which waits on the owner agreeing how they are counted.

## Next, first test round (23 December 2026)

- **The school's own logo.** The sidebar, the sign-in page and the family's activate page show the tree-brain mark from
  the monthly report (`public/brand/mindvalley-mark.png`, cropped from `public/report/mindvalley-logo.png`) instead of
  the drawn "M" tile. The picture has a white ground, so it reads as a tile in both themes. The browser tab and the
  installed app's icons are unchanged.
- **A long name stays inside the sidebar.** `.user-info` had no `min-width: 0`, so a flex item would not shrink below
  its text and the name ran out past the edge. It now wraps to two lines, then ends in an ellipsis. An end-to-end test
  signs in with a long name and compares the two boxes.
- **Deleting a course takes its unused levels with it.** The server used to refuse any course that still had a level,
  with a message that did not say what to do. It now refuses only when a level is taught in a group or has children's
  payments recorded against it, and names the groups. List prices go with the level. The confirmation says the levels go too.
- **Starting prices.** A backend migration prices every level without one from 1 January 2026: 12 classes 5,200 EGP,
  10 classes 4,350, 8 classes 3,600. The trial course and Codeavour (20 classes) are left for an admin to price.

## Next, the gaps in Phases 1 and 3 (26 December 2026)

Needs the backend's `next` at `AddJoiningRecordsAndMovedFrom` or later.

- **Joining a group records the level.** The server does it wherever a child joins: the group page, a new student, an
  edited one, and a converted sale. It is charged at the list price from the child's first class. A child who was on
  the level before is left to a person, since the family may have paid already, so nobody in class today is charged by
  this. Changing group on the same level moves the record. Leaving takes it back, as does deleting the group or taking
  the level off it, while nothing was paid and the child is on no register.
- **Moving up offers the next level** (`app-level-offer`). After Promote, or after adding a course that starts at once,
  a dialog lists each child with nothing recorded: price, start date, seller, and a discount each. Last level's discount
  is shown with "Give it again", never given by itself. All are recorded or none.
- **A child's Payments card** shows the classes taught and left, by the group's own count, and who sold the level, with
  **Change**. The seller used to be whoever typed the level in; now it is chosen from sales and admins, and a converted
  sale names the salesperson who brought the family.
- **The family's home page** says "Moved from Saturday, January 2, 15:00" under a class moved on its own. A new weekly
  timetable is not a moved class and clears it.
- **New staff accounts** need a password of 8 characters or more. The server used to give one with none the old shared
  password.
- **Accessibility:** the close button on the payments dialogs had no name for screen readers.
- **Tests:** `level-offer.component.spec.ts`, `e2e/level-up.spec.ts`, and cases in the payments, group, home and
  instructors specs. The server's rules were also run against a throwaway Postgres, which found one the unit tests
  could not: a child moved once and then removed kept the charge.

## 26 December 2026: a class is named in words, with its own number

- **What changed:** "S1-L2-S13" is now "Level 2 · Session 3". It shows on the group page's
  class list (the "#" column is now "Session"), the attendance cards and the class page. The
  last two add the course's length: "Level 2 · Session 3 of 12". A class outside any group
  says "Trial class", "Make-up class" or "Recap class".
- **Why:** the code could not be read, and its number was wrong. It came from
  `currentSessionNumber`, the group's progress pointer, which is the same on every class of a
  group and one past the end once the level is finished. Every class of FL-001 said S13.
- **Also corrected, from the same wrong number:** the class page's "Session Progress" card and
  the "Session" column on the instructor page (which said "13/12").
- **Files:** `core/utils/session-code.utils.ts` (`getSessionLabel` replaces `getSessionCode`);
  the group detail, attendance, session detail and instructor detail pages; specs for the
  helper, the group page and the class page.
- **Left alone:** certificate serials keep their short code, so a reissued certificate keeps
  its number.
