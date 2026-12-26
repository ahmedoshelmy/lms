/**
 * Levels bought and payments received, as the admin's ledger shows them.
 * Statuses and credit are worked out by the server, never stored.
 */

export type PaymentMethod =
  | 'Cash'
  | 'InstaPay'
  | 'Card'
  | 'BankTransfer'
  | 'Wallet'
  | 'Other'
  | 'Earlier';

export type ChargeStatus = 'Paid' | 'PartPaid' | 'Due' | 'Overdue' | 'Cancelled';

export interface PriceListRow {
  courseLevelId: number;
  topicName: string;
  level: number;
  levelTitle: string;
  sessionCount: number;
  price: number | null;
  priceFrom: string | null;
  upcomingPrice: number | null;
  upcomingFrom: string | null;
}

export interface SetLevelPrice {
  courseLevelId: number;
  amount: number;
  effectiveFrom: string;
}

export interface LedgerSettings {
  paymentGraceDays: number;
}

export interface CreateEnrolment {
  studentId: number;
  courseLevelId: number;
  groupId?: number | null;
  startedOn: string;
  discount: number;
  discountReason?: string | null;
  isOpeningBalance: boolean;
  listPrice?: number | null;
  note?: string | null;
  soldById?: number | null;
}

/** Somebody a level can be put down to: sales and admins. */
export interface Seller {
  id: number;
  name: string;
}

/** The level a group has moved up to, for each child with nothing recorded for it. */
export interface LevelOffer {
  groupId: number;
  groupName: string;
  courseLevelId: number;
  levelName: string;
  sessionCount: number;
  startsOn: string;
  price: number | null;
  paymentGraceDays: number;
  children: LevelOfferChild[];
}

export interface LevelOfferChild {
  studentId: number;
  studentName: string;
  studentCode: string | null;
  credit: number;
  lastDiscount: number;
  lastDiscountReason: string | null;
}

export interface RecordGroupLevel {
  courseLevelId: number;
  startedOn: string;
  soldById: number | null;
  children: { studentId: number; discount: number; discountReason: string | null }[];
}

export interface RecordPayment {
  studentId: number;
  enrolmentId?: number | null;
  amount: number;
  paidOn: string;
  method: PaymentMethod;
  reference?: string | null;
}

export interface Enrolment {
  id: number;
  courseLevelId: number;
  levelName: string;
  groupId: number | null;
  groupName: string | null;
  listPrice: number;
  discount: number;
  discountReason: string | null;
  discountByName: string | null;
  agreedPrice: number;
  startedOn: string;
  dueOn: string;
  isOpeningBalance: boolean;
  note: string | null;
  paid: number;
  outstanding: number;
  status: ChargeStatus;
  daysOverdue: number;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  createdByName: string | null;
  soldById: number | null;
  soldByName: string | null;
  /** Recorded by the child joining the group, not typed in. */
  recordedOnJoining: boolean;
  /** The level's classes by the group's own count; null when they are in no group on it. */
  classesTotal: number | null;
  classesTaught: number | null;
  classesLeft: number | null;
}

export interface Payment {
  id: number;
  receiptNumber: number;
  enrolmentId: number | null;
  levelName: string | null;
  amount: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  recordedByName: string | null;
  recordedAt: string;
  reversedAt: string | null;
  reversedByName: string | null;
  reversalReason: string | null;
}

export interface MissingEnrolment {
  studentId: number;
  studentName: string;
  studentCode: string | null;
  groupId: number;
  groupName: string;
  courseLevelId: number;
  levelName: string;
  listPrice: number | null;
}

export interface StudentLedger {
  studentId: number;
  studentName: string;
  studentCode: string | null;
  owed: number;
  credit: number;
  paymentGraceDays: number;
  enrolments: Enrolment[];
  payments: Payment[];
  missing: MissingEnrolment[];
}

export interface OverdueRow {
  studentId: number;
  studentName: string;
  studentCode: string | null;
  phone: string | null;
  enrolmentId: number;
  levelName: string;
  groupName: string | null;
  outstanding: number;
  dueOn: string;
  daysOverdue: number;
}

export interface LedgerOverview {
  overdueFamilies: number;
  overdueAmount: number;
  newThisWeek: number;
  overdue: OverdueRow[];
  missing: MissingEnrolment[];
}
