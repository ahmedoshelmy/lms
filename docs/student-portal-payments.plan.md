# Student portal, payment tracking and revenue — plan

Written for the owner meeting on 3 December 2026. Nothing here is built yet.

Three parts, in the order they depend on each other:

1. **The student portal** — a family signs in and sees their child's learning.
2. **Payment tracking** — operations records money; the system works out who owes what.
3. **The revenue dashboard** — what the school earned, collected and is still owed.

Part 2 is the hard one. Part 1 is mostly already built. Part 3 is a reporting layer over Part
2 and cannot start before it.

---

## 1. Settled, and what is left for the owner

### Settled on 3 December

| Question                         | Decision                                                                                 |
| :------------------------------- | :--------------------------------------------------------------------------------------- |
| Students have never used the LMS | Expected. They are let in as part of this project                                        |
| Parent contact details           | Will be entered by the school. No longer the blocker                                     |
| Who logs in                      | **One account per student.** Mostly a parent will use it; the school does not mind which |
| Monthly reports                  | **Released from now on**, so the portal shows released reports only                      |
| Existing renewal and money code  | **Out of scope.** Subscriptions and payments are built fresh                             |
| Arabic                           | Not needed. English only                                                                 |

### For the owner

| Question                                 | Why it matters                                                      |
| :--------------------------------------- | :------------------------------------------------------------------ |
| What is sold: a level, a month, classes? | Decides the whole payment model. **Answer this one first**          |
| Price list: per topic, level, location?  | And whether a price rise reaches families mid-course                |
| Instalments                              | Most of the model's complexity lives here                           |
| Discounts: who may give one, how much    | Sibling, referral, hardship                                         |
| Refunds and credits                      | A family leaving mid-course; a class never made up                  |
| Deposits before enrolment                | If yes, money starts at the candidate, not the student              |
| Formal invoicing or tax requirements     | A numbered receipt is easy; Egyptian e-invoicing is its own project |
| What happens on late payment             | Reminders only, or does anything close?                             |
| Who may see money                        | Admin only, or operations too? Sales?                               |
| Costs as well as income                  | Income is a dashboard. Profit is a payroll project                  |
| The 146 unreleased reports               | Release the backlog, or start clean from December?                  |

Answers to the first three unblock the most work.

---

## 2. What the system says today

Read from the live database and the code on 3 December 2026.

**The size of the data-entry job.** Of 212 student records, 42 have an email that looks real;
126 are `@lms.test` and 41 `@lms.local`, both undeliverable. 28 of the ~99 children on a
running group's roll have a placeholder email and only 10 have a phone number. The school is
entering this data — the number is here so the effort is known: roughly 60 families to reach
for the active roll, more if dormant accounts are wanted too.

**The report backlog.** 146 reports sit at Submitted; three have ever been Released.
November: 41 written, 0 released. Releasing from now on is settled; what to do with those 146
is the owner's call, and it is the first thing a family will ask about.

**Money is greenfield.** No price, fee, invoice, payment, discount or currency field exists.
Nothing to migrate.

**One concern about building fresh.** `Renewal` already answers "is this child's course about
to run out" — two classes from the end, from live course progress — and sales acts on it
today. A subscription that answers the same question its own way will eventually disagree
with it, and then nobody knows which screen to trust. I will build the subscription
arithmetic fresh as asked, and keep it reading the same session counts underneath, so the two
can be reconciled later rather than quietly diverging.

### Two things that block sign-in and are worth fixing first

**a. A parent email cannot cover two siblings.** `Users.Email` has a unique index and sign-in
is a lookup by email (`AuthService.LoginAsync` → `FindByEmailAsync`). With one account per
student, two siblings on one parent email is a constraint violation — and one shared email is
already in the data. Three ways out:

1. **Sign in with a student code** rather than an email (my recommendation). Each child gets
   a short code, the parent's email is just contact detail, and nothing about uniqueness
   changes. It also sidesteps families with no email at all.
2. Allow the same email on several student accounts and have sign-in offer a child picker.
   Means relaxing the unique index and changing login — more work, and a password reset by
   email becomes ambiguous.
3. One account per family. Clean, but it contradicts "an account for each student".

**b. Account lockout is switched off.** The lockout check in `AuthService.LoginAsync` is
commented out, "disabled for testing environment". That is fine while only staff sign in. It
is not fine when ~100 family accounts exist with passwords parents chose. Turning it back on
is a few lines and belongs in Phase 1.

---

## 3. Part A — The student portal

### What exists today

A student account can already see, scoped by its own token:

- **My Learning** — course progress, attendance history, what each class covered, and a
  certificate they can download when earned.
- **Schedule** — their own classes and only theirs.
- **Courses**, **Overview**, and the notification bell with push.

So "progress, content and upcoming sessions" is largely **done**. Missing: a way in, their
monthly report, and money.

### What has to be built

| Piece                                      | Size   | Notes                                                        |
| :----------------------------------------- | :----- | :----------------------------------------------------------- |
| Sign-in that works for siblings (§2a)      | Small  | Student code, or a relaxed email rule                        |
| Account lockout back on (§2b)              | Tiny   | Before any family account exists                             |
| Invite and activation                      | Medium | Email or SMS one-time link → set a password                  |
| "My report" — the released monthly report  | Small  | The report and its PDF exist; this is a read-only view       |
| "My payments" — history, next due, overdue | Medium | Blocked on Part 2                                            |
| Subscription status on the home page       | Small  | From Part 2                                                  |
| Family notifications                       | Small  | Class moved/cancelled, report released, payment due/received |

### The flows

**Getting in (once per child)**

1. Operations confirms the parent's name, email and phone on the child's record.
2. Operations presses **Invite**. The server emails or texts a one-time link that expires.
3. The parent sets a password and lands on that child's home page.
4. Lost or expired: **Resend invite**. No password is ever read out over the phone.

**A normal visit.** Home shows, most-asked first:

1. **Next class** — when, where, with whom, and whether it has moved.
2. **Where they are** — "Session 7 of 12, Python Level 2", with attendance for the term.
3. **Subscription** — what they are enrolled on, how many classes are left, when it ends.
4. **Money** — next payment and its date, or **X overdue**, linking to the history.
5. **Latest report**, when released, with the PDF.
6. What is new since their last visit.

**Being told things.** Each needs a yes or no:

| Event                                           | Suggested                                     |
| :---------------------------------------------- | :-------------------------------------------- |
| A class is cancelled or moved                   | Yes — the one families actually need          |
| A register was taken and their child was absent | Ask. Reassuring, or noise                     |
| A monthly report is released                    | Yes                                           |
| A payment is recorded (a receipt)               | Yes                                           |
| A payment is due in a week, or is overdue       | Yes; how often it repeats is the owner's call |
| Their course is nearly finished                 | Yes                                           |

**What a family must never see** — cheaper to design in than to retrofit:

- Any other child: not a name, not a mark, not a class roll.
- An instructor's KPI, or anything about staff performance.
- A report that has not been released.
- Any figure that is not about their own child.

Every student-facing endpoint is scoped by the token, as `my-learning` and `schedule` already
are. The rule: **no student-facing endpoint ever takes a student id from the URL.**

---

## 4. Part B — Payment tracking

Built fresh, touching nothing that exists.

### The model

Money software goes wrong by editing history. So: three record types, one append-only.

**A subscription** — what a child is enrolled on and what it cost. The child, what they
bought (whichever unit the owner picks), when it starts, how long it runs in dates and in
classes, the price agreed, any discount with a reason, and who sold it. Its own arithmetic:
classes bought, classes used, classes left.

**A charge** — "this much is owed, by this date". One per subscription, or several where
there are instalments. Carries **the price as it was on the day** — never a pointer to a price
list that can change later.

**A payment** — "this much arrived". Amount, date, method, who recorded it, an optional
reference (an InstaPay reference, a receipt number), and which charge it is against. **Never
edited, never deleted.** A mistake is fixed by a reversal that points at the original, so the
history always explains itself. "Why does this family's balance say that" has to be answerable
a year later.

**Status is worked out, never stored.** Paid, part-paid, due, overdue and by how many days —
all derived from charges minus payments against today. Nothing to go stale, nothing to migrate
when a rule changes.

### The flows

**Recording a payment** (operations, several times a day)

1. Find the child. Their outstanding charges are listed with what is left on each.
2. Pick one; type the amount, the date, the method, a reference if there is one.
3. Save. The family gets a receipt; the balance moves immediately; the row goes in the ledger
   and in the activity log with who recorded it.
4. A payment can cover part of a charge, and a charge can be settled by several payments.
   Overpayment either errors or becomes credit — the owner's call.

**Fixing a mistake.** Find the payment, **reverse** it with a reason, record the correct one.
Both rows stay visible. Admin only.

**Chasing.** A nightly pass in the worker that already runs:

- 7 days before due, and again on the due date: tell the family.
- 7 and 14 days overdue: tell the family and operations.
- Operations gets **one** daily digest — "6 families overdue, 2 new this week" — not six
  messages. We learned this with registers: 112 unmarked ones sat behind a channel nobody
  read.
- A page of everyone in arrears, oldest first, with how long and how much.

**Enrolling and renewing.** Enrolment creates the subscription and its first charge, so no
child is ever on a roll with nothing recorded. When a subscription is nearly used up,
operations is prompted and the next one is offered pre-filled.

---

## 5. Part C — The revenue dashboard

One distinction decides every number:

- **Collected** — money that arrived this month. What the bank says.
- **Earned** — the teaching delivered this month, paid for or not.

They diverge badly when families pay up front. Recommendation: **collected** as the headline,
with **earned** and **outstanding** beside it. One blended "revenue" figure is how a good
month turns out to have been last month's cash.

**Top row, with last month beside each**

- Collected this month
- Outstanding, total
- Overdue — the number that should sting
- Collection rate: of what was due this month, how much came in

**Over time**

- Collected per month, 12 months, with earned as a second line.
- New money versus continuing money. The best single health signal the school has.

**Where it comes from**

- By topic and level — which courses pay for the school.
- By location, if it varies.
- By instructor is **worth a conversation, not a panel**: it reads as a sales target on a
  teacher, and the KPI system already covers their work.

**What is owed**

- Ageing: 0–30, 30–60, 60+ days, by family, oldest first.
- The families to call today.

**Looking forward**

- Expected next month: charges already dated, plus subscriptions about to run out. Not a
  forecast model — just the money already on the books.

**Leakage, if wanted**

- Discount given as a share of list price. Where price promises are quietly breaking, this is
  where it shows.

---

## 6. Order of work

**Phase 1 — the way in** (portal, no money)

Sibling-proof sign-in, lockout back on, invite and activation, the student's own report view,
family notifications for moved and cancelled classes and released reports. Ship to a handful
of friendly families first. Needs nothing from Part 2, and it is the fastest visible win.

Alongside it, operations enters contact details and starts releasing reports.

**Phase 2 — the ledger** (operations only, families see nothing yet)

Subscriptions, charges, payments, reversals, the balance page, the arrears list, the nightly
chase. Operations records real money while the family side stays dark. This is where
backfilling happens: what current families have already paid must be entered before any figure
can be trusted.

**Phase 3 — money in the portal**

Payment history, next due, subscription status on the home page. Only honest once Phase 2's
backfill is done: a family seeing "nothing paid" when they paid cash in October is worse than
showing them nothing.

**Phase 4 — the dashboard**

The top row works from day one; the trend lines need a few months of Phase 2 data.

**Later, if wanted.** Online payment (Paymob, Fawry) — its own project, with reconciliation
and compliance work. The ledger should not assume it never arrives.

Estimates once the first three owner questions are answered; instalments and pricing move
Phase 2 the most.

---

## 7. Risks

- **Backfilling payment history is a slog** and partly undocumented. My suggestion: the
  current course only, with a starting balance per family, rather than reconstructing years.
- **A portal makes the school's gaps public.** The 146 unreleased reports are one; empty group
  rolls (MA-118 and AR-060, found last week) are another. A family signing in is a new
  auditor. Mostly good — but a choice, not a surprise.
- **Money bugs cost trust fast.** Hence append-only payments, and Phase 2 running internally
  before any family sees a balance.
- **Two definitions of "nearly finished"** — the existing renewal rule and the new
  subscription — will drift apart unless they are reconciled (§2).
- **Children's data in a family-facing app** needs a password policy, a sensible session
  length on shared phones, lockout on, and the existing rule that no name, email or typed text
  ever reaches an error report.
