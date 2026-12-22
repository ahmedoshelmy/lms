/**
 * Declared instructor availability, and the requests to change it.
 *
 * Availability used to be assumed by the schedule UI — a flat 09:00-18:00 for
 * everyone, minus booked sessions. It is now recorded, which is what lets a slot
 * be offered to a customer honestly.
 */

/** Sunday is 0, matching both .NET's DayOfWeek and JavaScript's getDay(). */
export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export interface Room {
  id: number;
  name: string;
  branch: string | null;
  /** Sessions that may run here at once. Null means no limit. */
  parallelCapacity: number | null;
  /** Reachable only as a recorded override. */
  overflowCapacity: number | null;
  studentCapacity: number | null;
  isVirtual: boolean;
  /** A partner site we do not book space at — we supply an instructor only. */
  isExternal: boolean;
  isActive: boolean;
  /** Where instructors' Start is checked against; null where it is not set. */
  latitude?: number | null;
  longitude?: number | null;
  /** How far from that point still counts as here; the server assumes 150 m. */
  checkInRadiusMetres?: number | null;
}

export interface UpsertRoom {
  name: string;
  branch?: string | null;
  parallelCapacity?: number | null;
  overflowCapacity?: number | null;
  studentCapacity?: number | null;
  isVirtual: boolean;
  isExternal: boolean;
  isActive: boolean;
  latitude?: number | null;
  longitude?: number | null;
  checkInRadiusMetres?: number | null;
}

export interface InstructorAvailability {
  id: number;
  instructorId: number;
  instructorName: string | null;
  /** A name such as "Tuesday" on the wire; use toDayNumber before comparing. */
  dayOfWeek: number | string;
  /** "HH:mm:ss" from the API. */
  startTime: string;
  endTime: string;
  roomId: number | null;
  roomName: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export interface AvailabilityWindowInput {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId?: number | null;
}

export type LeaveType = 'Holiday' | 'Sick' | 'Unpaid' | 'Other';

export const LEAVE_TYPES: LeaveType[] = ['Holiday', 'Sick', 'Unpaid', 'Other'];

export interface InstructorTimeOff {
  id: number;
  instructorId: number;
  instructorName: string | null;
  fromDate: string;
  toDate: string;
  /** Null for a whole day. */
  startTime: string | null;
  endTime: string | null;
  /**
   * Null when the reader is not operations and not the instructor themselves:
   * what kind of absence it is, and why, is theirs. They see only that the
   * time is taken.
   */
  leaveType: LeaveType | null;
  reason: string | null;
  /** Days this absence covers within the range asked about. */
  days: number;
  conflictingSessionCount: number;
}

// ── Monthly leave report ─────────────────────────────────────────────────────

export interface LeaveSummaryRow {
  instructorId: number;
  instructorName: string;
  holidayDays: number;
  sickDays: number;
  unpaidDays: number;
  otherDays: number;
  totalDays: number;
  absences: number;
  entries: InstructorTimeOff[];
}

export interface LeaveSummary {
  year: number;
  month: number;
  fromDate: string;
  toDate: string;
  totalDays: number;
  rows: LeaveSummaryRow[];
  /** Leave requests decided in this month, refusals included. */
  decisions: AvailabilityRequest[];
}

// ── Requests ─────────────────────────────────────────────────────────────────

export type AvailabilityRequestType = 'TimeOff' | 'AvailabilityChange' | 'SlotException';
export type AvailabilityRequestStatus = 'Pending' | 'Approved' | 'Rejected' | 'Withdrawn';

export interface AvailabilityRequestWindow {
  dayOfWeek: number | string;
  startTime: string;
  endTime: string;
  roomId: number | null;
  roomName: string | null;
}

export interface AvailabilityRequest {
  id: number;
  type: AvailabilityRequestType;
  status: AvailabilityRequestStatus;
  requestedById: number;
  requestedByName: string | null;
  instructorId: number;
  instructorName: string | null;
  reason: string;
  fromDate: string | null;
  toDate: string | null;
  startTime: string | null;
  endTime: string | null;
  leaveType: LeaveType | null;
  windows: AvailabilityRequestWindow[];
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  /** Scheduled sessions a requested absence would run into. */
  conflictingSessionCount: number;
}

export interface CreateTimeOffRequest {
  fromDate: string;
  toDate: string;
  startTime?: string | null;
  endTime?: string | null;
  leaveType: LeaveType;
  reason: string;
}

export interface CreateAvailabilityChangeRequest {
  windows: AvailabilityWindowInput[];
  fromDate?: string | null;
  reason: string;
}

export interface CreateSlotExceptionRequest {
  instructorId: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  roomId?: number | null;
  fromDate?: string | null;
  toDate?: string | null;
  reason: string;
}

/** What a request is called on screen, and what it is actually asking for. */
export const REQUEST_TYPE_LABELS: Record<AvailabilityRequestType, string> = {
  TimeOff: 'Time off',
  AvailabilityChange: 'Change of hours',
  SlotException: 'New slot',
};

/**
 * Trims "HH:mm:ss" to "HH:mm"; the seconds are never meaningful here.
 *
 * Left as a plain function for the places that need a fixed 24-hour string —
 * populating a time input, or building a value to send back. Anything a person
 * reads should go through ClockFormatService instead, so it follows whichever
 * clock they chose.
 */
export function shortTime(time: string | null | undefined): string {
  return (time ?? '').slice(0, 5);
}

/**
 * The API serialises enums as names, so DayOfWeek arrives as "Tuesday" rather
 * than 2 — but a number is what every comparison and array index here wants.
 * Accepts either, so the page does not depend on that setting staying put.
 */
export function toDayNumber(day: number | string): number {
  if (typeof day === 'number') return day;
  const index = WEEKDAYS.findIndex((name) => name.toLowerCase() === day.toLowerCase());
  return index >= 0 ? index : Number(day) || 0;
}
