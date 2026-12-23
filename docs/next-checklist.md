# The next version — checklist

Checked against the code on 23 December 2026. The detail of each item is in [next-plan.md](next-plan.md).

"Done" means built, passing the automated checks and pushed to `next`. **Nothing here is on the live site yet,** and
nothing counts as finished until it has been tried on https://mv-next.inite.tech.

Key: `[x]` done · **PARTLY** and **NOT BUILT** are both unticked.

## Phase 0 — Clean-up before families come in

- [x] An empty register is refused, and the page says why
- [x] The admin email separates forgotten registers from classes with nobody on the roll
- [x] Old classes stay on that email until they are marked or cancelled
- [x] Several children can be moved to another group in one step

## Phase 1 — The family way in

- [x] A student code for every child, and sign-in by code
- [x] Invites: one-time link, 7 days, copy or open in WhatsApp, resend cancels the old link
- [x] The shared `pass2word` no longer opens any student account
- [x] Change password, for everyone
- [x] My reports, with PDFs (released reports only)
- [x] Certificates recorded on the server; families see only issued ones
- [x] Families are told when a class is cancelled or moved, and when a report is released
- [x] Every page and endpoint a student can reach was reviewed, with a test that guards new ones
- [x] Students list shows and filters families: not invited, invited, active
- [ ] Family home page — **PARTLY.** Next class, progress, attendance, latest report and certificates are there. It
      does not show that the next class was moved.
- [ ] Absence messages — **NEEDS A DECISION.** The plan recommended not telling families about absences at first. The
      app does tell them, in the app and by email, whenever a register is saved. That was there before this version.
- [ ] A new staff account saved without a password still gets `pass2word` on the server — **NOT FIXED.** The
      Instructors form marks the password as required, but the server does not insist.

## Phase 2 — Instructor check-in

- [x] Start and End on the class page, with a location check that stores yes or no only
- [x] "Start a Class" page listing the classes open now
- [x] The admin's code as a fallback: QR or six digits, changing every minute
- [x] Online classes start from anywhere
- [x] Late arrivals out of arrivals, and minutes lost, with a 10-minute grace period
- [x] Late starts excused with a reason
- [x] Moves between branches with too little time are flagged and left out of the instructor's figures
- [x] Today's view for admins: started, not started, late now
- [x] Shown on My KPIs, not counted in the score
- [ ] Try the QR code with a real phone camera — **NOT TESTED**
- [ ] Set each room's location (operations, in Availability → Rooms)
- [ ] Count punctuality toward the KPI score, after a month of figures — **NOT BUILT,** on purpose

## Phase 3 — The ledger (admins only)

- [x] Price list by topic and level, from a date
- [x] Starting prices: 12 classes 5,200 · 10 classes 4,350 · 8 classes 3,600
- [x] Record a level for a child, with a discount and its reason, or as an opening balance
- [x] Record payments; reverse a wrong one with a reason, never edit or delete
- [x] Overpayment kept as credit
- [x] Editable payment grace period (7 days to start)
- [x] Numbered PDF receipts
- [x] Overdue list, longest first, and one evening message to admins
- [x] A list of children whose level has nothing recorded
- [ ] Joining a group records the level and its charge by itself — **NOT BUILT.** An admin adds it by hand from the
      child's page; the "Not recorded" list shows who is missing.
- [ ] Moving up a level offers the next one, filled in — **NOT BUILT**
- [ ] Classes used and left on the child's Payments card — **NOT BUILT**
- [ ] Who sold the level — **PARTLY.** The admin who records it is stored as the seller; it cannot be chosen and is
      not shown.
- [ ] A price for Codeavour (20 classes) — **NEEDS A PRICE**
- [ ] Charge for family cancellations beyond 2 per level — **NEEDS THE OWNER'S APPROVAL** of the proposal
- [ ] Opening balances for current children (operations)

## Phase 4 — Money in the portal

- [ ] The family home page shows the level, classes left, and paid, due or overdue
- [ ] Payment history with receipts
- [ ] Messages: payment received, due in 7 days, overdue

## Phase 5 — The revenue dashboard (admins only)

- [ ] Collected this month, outstanding, overdue and collection rate, beside last month
- [ ] 12 months of collected and earned; new and continuing families
- [ ] By topic and level
- [ ] Owed by age, and the families to call today
- [ ] Expected next month
- [ ] Discounts given, as a share of list price

## Phase 6 — Seasonal themes (added 23 December 2026)

A look for the whole site that changes with the season, on top of light and dark.

- [ ] The theme system: seasonal colours and decoration kept in one place, readable in light and dark
- [ ] New Year
- [ ] Ramadan
- [ ] Eid al-Fitr
- [ ] Eid al-Adha
- [ ] Hijri New Year
- [ ] An admin page to turn a theme on, with start and end dates (Hijri dates depend on the moon, so an admin confirms
      them)
- [ ] Anyone can switch the decoration off on their own device, and it respects "reduce motion"

## Added while testing

- [x] The school's logo in the sidebar, on sign-in and on the invite page
- [x] A long name stays inside the sidebar
- [x] A course can be deleted together with levels nobody uses
- [ ] The school's logo on the browser tab and the installed app — **NOT CHANGED**

## Before going live

- [ ] You have tested it on the test site
- [ ] Back up the live database, then release
- [ ] Change the database password and the push-notification key; both are in the code history
- [ ] Make the pre-launch review page private
- [ ] Rename MA-099 → PY-104, WD-083 → PB-052, WD-095 → PB-053 on live (waiting for approval)
- [ ] Decide whether students may see the teaching links in the curriculum
- [ ] Decide which waiting reports to release, then invite five friendly families first
