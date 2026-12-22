import { SessionCheckIn } from '../core/interfaces/CheckIn';

/** For specs: a class nobody has started. */
export const NOT_STARTED: SessionCheckIn = {
  sessionId: 7,
  place: 'Dokki',
  isOnline: false,
  startedAt: null,
  startMethod: null,
  startConfirmed: false,
  startAccuracyMetres: null,
  endedAt: null,
  endMethod: null,
  endConfirmed: false,
  band: 'NotRecorded',
  minutesLate: 0,
  excuseReason: null,
  excusedByName: null,
  note: null,
};
