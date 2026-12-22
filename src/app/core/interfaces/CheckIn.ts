/**
 * An instructor's Start and End of a class, and the punctuality figures made
 * from them. The phone's position is sent with a press and never kept.
 */

export type CheckInMethod = 'Location' | 'AdminCode' | 'Online';

/** NotRecorded, OnTime (within the grace), Late, or VeryLate (over 30 minutes). */
export type StartBand = 'NotRecorded' | 'OnTime' | 'Late' | 'VeryLate';

export interface CheckInReading {
  latitude?: number | null;
  longitude?: number | null;
  accuracyMetres?: number | null;
  /** The six digits on an admin's screen. */
  code?: string | null;
}

export interface SessionCheckIn {
  sessionId: number;
  place: string | null;
  isOnline: boolean;
  startedAt: string | null;
  startMethod: CheckInMethod | null;
  startConfirmed: boolean;
  startAccuracyMetres: number | null;
  endedAt: string | null;
  endMethod: CheckInMethod | null;
  endConfirmed: boolean;
  band: StartBand;
  minutesLate: number;
  excuseReason: string | null;
  excusedByName: string | null;
  /** On the answer to a press that could not be confirmed: why, and what to do. */
  note: string | null;
}

export interface CheckInCode {
  code: string;
  refreshesAt: string;
}

export type TodayClassState = 'Upcoming' | 'Due' | 'LateNow' | 'Started' | 'Late' | 'NotRecorded';

export interface TodayClass {
  sessionId: number;
  startsAt: string;
  endsAt: string;
  instructorId: number;
  instructorName: string;
  title: string;
  place: string | null;
  startedAt: string | null;
  startConfirmed: boolean;
  endedAt: string | null;
  minutesLate: number;
  state: TodayClassState;
}

export interface LateClass {
  sessionId: number;
  startsAt: string;
  title: string;
  place: string | null;
  startedAt: string | null;
  minutesLate: number;
  band: StartBand;
  isArrival: boolean;
  excused: boolean;
  excuseReason: string | null;
  timetableClash: boolean;
  startConfirmed: boolean;
}

export interface InstructorLateness {
  instructorId: number;
  instructorName: string;
  classes: number;
  arrivals: number;
  lateArrivals: number;
  /** Late arrivals over arrivals, as a whole percentage; null with no arrivals. */
  lateArrivalRate: number | null;
  minutesLost: number;
  notRecorded: number;
  unconfirmed: number;
  excused: number;
  timetableClashes: number;
  notable: LateClass[];
}
