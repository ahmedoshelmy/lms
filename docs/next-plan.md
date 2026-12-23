# The next version — plan

Written 22 December 2026, for review. It builds on
[student-portal-payments.plan.md](student-portal-payments.plan.md) (the owner meeting of 3 December) and
adds what has come up since. What is built and what is not is in [next-checklist.md](next-checklist.md).

**Decided on 22 December**

| Question                 | Decision                                                                                                          |
| :----------------------- | :---------------------------------------------------------------------------------------------------------------- |
| What goes on `next`      | The owner's three parts, plus instructor check-in, the register fixes and the old backend backlog (B-3, B-4, B-7) |
| What a family pays for   | **A level** (e.g. 12 classes)                                                                                     |
| Instalments              | **No.** One payment per level                                                                                     |
| A family's first sign-in | **A one-time link that operations sends on WhatsApp**                                                             |

Earlier decisions that still stand: one account per student; families sign in with a **student code**, and the
email is for contact only (siblings may share one); English only; reports are released from now on and families
see released reports only.

---

## How we work

- Everything is built on `next`, in both repos, with the backend pushed first. It is tested on
  https://mv-next.inite.tech against the copy of live data from 22 December.
- `next` sends no email or push notification, because the copy holds real families. An invite link is copied by
  hand, so the whole sign-in flow can be tested there without anything reaching a family.
- **Each phase ends with a release:** back up the live Supabase database, merge `next` into `main`, deploy, and
  check. A phase is not done until it is live.
- The checks stay green on every push: format, lint, tests and build, plus `dotnet test` on the backend.

## The phases at a glance

| Phase | What                             | Who sees it        | Size (working days) | Waits on                            |
| :---- | :------------------------------- | :----------------- | :------------------ | :---------------------------------- |
| 0     | Clean-up before families come in | Staff              | 2–3                 | Nothing                             |
| 1     | The family way in                | Families           | 9–11                | Four small decisions (§1)           |
| 2     | Instructor check-in              | Instructors, admin | 5–6                 | Branch locations, grace period (§2) |
| 3     | The ledger                       | Admin only         | 8–10                | The price list and money rules (§3) |
| 4     | Money in the portal              | Families           | 3–4                 | Phase 3's backfill checked          |
| 5     | The revenue dashboard            | Admin only         | 4–5                 | A month of Phase 3 data             |
| 6     | Seasonal themes                  | Everyone           | Not sized yet       | Nothing                             |

About 31–39 working days for Phases 0 to 5. Phase 2 needs nothing from Phase 1 and can run beside it if two people are
working.

---

## Phase 0 — Clean-up before families come in

A family signing in is a new auditor. Fix what they would find first.

**Build**

1. **Refuse an empty register.** Saving a register with nobody on it is accepted today: it writes nothing,
   marks the class taught, and the instructor sees a success. This has happened 25 times since October
   (AR-060 every week, MA-118, WD-091). The server will refuse it with "Nobody is on this class's roll. Ask
   operations to add the children", and the register page will say so instead of offering Save.
2. **Split the admin email.** "Classes still have no register" becomes two lists: registers someone forgot, and
   classes with nobody on the roll (for operations to fix or cancel). Of the 7 in the 21 December email, only
   1 was a forgotten register.
3. **Stop classes dropping out unnoticed.** A class more than 30 days old leaves the email whether or not it
   was ever marked. It will stay listed, on its own line, until it is marked or cancelled.
4. **Bulk student moves (B-7).** Add or move several children in one step, so empty rolls can be fixed
   quickly.

**Operations, alongside**

1. Fill the empty rolls (AR-060, and any the new email lists).
2. Start releasing monthly reports. 195 are waiting and 3 have ever been released.
3. Start recording each child's parent phone number: 18 of the 108 children on running groups have one.

**Done when** no class can be marked taught with nobody on it, and the admin email lists only things someone can
act on.

---

## Phase 1 — The family way in

**Build: server**

1. **Student codes.** Every student gets a short code that can't be guessed, such as `MV-48213`. Existing
   students get theirs in the migration. Operations can see and copy it.
2. **Sign-in by code.** One sign-in form: a code signs a student in, and an email signs staff in. Lockout after
   5 failures is already on.
3. **Invites.** Operations presses **Invite** and gets a one-time link that lasts 7 days and works once.
   **Resend** cancels the old link. Opening the link lets the family set a password, after which they are
   signed in.
4. **Close the shared password.** A student account that has never been activated cannot sign in at all. This
   ends `pass2word` (B-9), which 69 students share today. Students have never used the LMS, so nobody is shut
   out.
5. **Change password (B-4)** for anyone signed in. A family that forgets theirs gets a new invite from
   operations; there is no reset by email.
6. **"My reports":** the child's released monthly reports and their PDFs. The endpoint never takes a student id
   from the address; the token decides whose reports come back.
7. **Certificates recorded on the server (B-3),** so a family sees only certificates the school has issued.
8. **Family notifications:** class cancelled or moved, and report released. These show in the app, by push, and
   by email where the email is real.
9. **A scoping audit with tests:** every endpoint a student can reach returns only that child's own data. No
   other child's name, mark or roll; no staff KPIs; no unreleased report.

**Build: app**

1. The sign-in page asks for a "Student code or email".
2. An activation page that sets the password. The link's token goes after `#`, so it never lands in a server
   log.
3. **Invite** and **Resend** on the student's page, with "Copy link" and "Open in WhatsApp" (the message is
   written for them). Plus a list of families: not invited, invited, active.
4. **The family home page,** most-asked first: next class (and whether it moved), "Session 7 of 12, Python
   Level 2", attendance this term, latest report, and certificates.
5. A "My reports" page and a "Change password" page.

**Roll-out**

1. Test the whole flow on `next` with copied accounts.
2. Release.
3. Invite five friendly families on live, then fix what they find.
4. Invite everyone.

**Decisions needed before it starts** (my recommendation in brackets)

- The 195 waiting reports: release the backlog, or start clean from December? (The owner's call. It is the
  first thing a family will ask about.)
- Tell a family when their child is marked absent? (Not at first; add it once families are using the app.)
- Code format. (`MV-` and five random digits.)
- How long a sign-in lasts on a family's phone. (90 days, the same as staff.)

**Done when** a family can be invited on WhatsApp, set a password, sign in with the code, and see only their own
child and that child's released reports. `pass2word` no longer opens any student account.

---

## Phase 2 — Instructor check-in

**Build**

1. **Start and End** on the instructor's Today view and on the class page. Start opens 15 minutes before the
   class. Each press records the time, whether the phone was inside the branch, and how accurate the location
   was. **It stores yes or no, never the coordinates,** and nothing is tracked between presses.
2. **Fair lateness figures:**
   - **Late arrival rate:** late arrivals ÷ arrivals. An arrival is the first class of the day, the first after
     a gap of more than 60 minutes, or the first at a different branch. Back-to-back classes in the same place
     are one arrival. Twenty classes over five days, late to the first each day, is 5 of 5, not 5 of 20.
   - **Minutes lost:** start delay past the grace period, added up over every class.
   - Bands: on time, late, very late.
3. **Excused lateness:** operations can excuse a late start with a reason (previous class overran, room not
   ready), and it drops out of both figures.
4. **Not the instructor's fault:** back-to-back classes at two branches are flagged to operations as a timetable
   problem and left out of the instructor's figures.
5. Both figures go in the instructor KPIs. **They show for a month before they count toward the score,** so the
   school can check them against what it knows.
6. An operations view of today: who has started, who hasn't, and who is late now.
7. The security headers allow location for the school's own site (`geolocation=(self)`, in nginx and Vercel).
   It is off for every site today.

**Decided** (22 December 2026)

- Grace period: **10 minutes.**
- Proof: **location first.** If the instructor thinks the location is wrong, they scan the admin's QR code
  (or type its six digits). The code changes every minute. Confirming an unconfirmed Start within 5 minutes
  keeps the first press's time; later, the confirmation's time counts.
- Branches: each room gets its own point and radius (default 150 m), set by an admin in Availability → Rooms,
  pasted from Google Maps. Until a room has one, Starts there are recorded but not confirmed.
- Online classes exist (some groups): **they start from anywhere.**

**Done when** each instructor's month shows late arrivals out of arrivals and minutes lost, with excused ones set
aside.

---

## Phase 3 — The ledger (admin only)

The model follows the decisions: a family buys **a level**, in **one payment**.

- **An enrolment:** a child, a level, the list price on that day, any discount with its reason and who gave it,
  the price agreed, and who sold it. Classes bought, used and left come from the same session counts the
  renewal list already uses, so the two never disagree.
- **A charge:** one per enrolment, the amount and when it is due.
- **A payment:** amount, date, method (cash, InstaPay, card, …), reference, and who recorded it. **Payments are
  never edited or deleted.** A mistake is reversed with a reason, by an admin, and the correct payment is
  recorded. Both stay visible.
- **Status is worked out, never stored:** paid, part-paid, due, overdue and by how many days.
- **A price list** by topic and level. A new price applies to new enrolments only.

**Build**

1. Enrolment, charge, payment and reversal, with the activity log recording who did what.
2. Joining a level creates its enrolment and charge, so no child is on a roll with nothing recorded. Moving up a
   level ("promote") offers the next enrolment, filled in.
3. Each child's balance page. A record-payment dialog. A list of everyone behind on payment, oldest first.
4. A nightly digest to admins: "6 families overdue, 2 new this week". One message, not six.
5. **Backfill:** each current family's level and what they have already paid, entered as an opening balance. Not
   years of history.

**Decided** (22 December 2026)

- Price list: **by topic and level**, not by branch.
- Discounts: **admins only**, always with a reason.
- Paying more than is owed: **kept as credit** on the child.
- Who sees money: **admins only** to start with.
- When a level is due: **a payment grace period, editable by an admin**, instead of "before the first class".
- A family leaving mid-level: **the level's payment covers it to the end of the level.** Nothing is refunded.
- Numbered receipts: yes.

**Proposed, for the owner's rule on family cancellations** (families pay for classes they cancel beyond 2 per
level). Children in one group are not all absent from the same class, so it is counted per child:

1. When a class is cancelled with the cause "Parents", operations ticks whose family asked (one tick in a class
   of one child; any number in a group). An absence the family asked for in advance can be marked the same way.
2. Each child's balance page counts these against their level: "2 of 2 allowed".
3. Beyond the allowance (2, editable), the page **suggests** an extra charge at the level's price per class.
   An admin approves or waives it, with a reason. Nothing is charged automatically.

**Done when** operations has recorded every payment in the system for a month, and the overdue list matches their
own records.

---

## Phase 4 — Money in the portal

Only once Phase 3's backfill has been checked. A family seeing "nothing paid" after paying cash in October is
worse than seeing nothing.

1. Home page: the level they are on, classes left, and paid, due or overdue.
2. Payment history with receipts.
3. Notifications: payment received, due in 7 days, overdue. (How often an overdue reminder repeats is the
   owner's call.)

**Done when** a family's balance in the app is the one the school would tell them on the phone.

---

## Phase 5 — The revenue dashboard (admin only)

1. Top row, each with last month beside it: collected this month, outstanding, overdue, and the share of what
   fell due that came in.
2. Collected per month over 12 months, with earned (the teaching delivered) as a second line. New money against
   continuing money.
3. By topic and level.
4. What is owed by age (0–30, 30–60, 60+ days), and the families to call today.
5. Expected next month: payments already due, plus levels about to finish.
6. Discount given, as a share of list price.

"Collected" is the headline. "Earned" and "outstanding" sit beside it rather than blended into one revenue figure.
The top row works from day one; the trend lines need a few months of data.

---

## Risks

- **The family contact details are the long pole.** 85 of 108 children have a placeholder email and 90 have no
  phone on record. WhatsApp invites work without either, but notifications by email don't.
- **The backfill is slow** and partly in people's heads. Keeping it to the current level with an opening balance
  makes it a week, not a project.
- **Money bugs cost trust fast.** Hence append-only payments, Phase 3 running inside the school before any family
  sees a balance, and the overdue list checked against operations' own records.
- **The `next` data goes stale.** It is a copy from 22 December. Before each phase's test round, decide whether to
  refresh it from live.
