import { CheckInMethod, SessionCheckIn, StartBand } from '../interfaces/CheckIn';
import { toIsoDate } from './date.utils';

/** As on the server: Start opens this long before a class. */
export const START_OPENS_BEFORE_MINUTES = 15;
/** As on the server: a start this late or less is on time. */
export const GRACE_MINUTES = 10;

export type StartWindow = 'early' | 'open' | 'closed';

/** Whether Start can be pressed now. */
export function startWindow(startsAt: string, endsAt: string, now: Date): StartWindow {
  const t = now.getTime();
  if (t < new Date(startsAt).getTime() - START_OPENS_BEFORE_MINUTES * 60_000) return 'early';
  if (t > new Date(endsAt).getTime()) return 'closed';
  return 'open';
}

/** How a Start or End was confirmed, in words. */
export function methodLabel(method: CheckInMethod | null, confirmed: boolean): string {
  if (!confirmed) return 'not confirmed';
  switch (method) {
    case 'AdminCode':
      return 'confirmed with the admin’s code';
    case 'Online':
      return 'online class';
    default:
      return 'confirmed by location';
  }
}

/** "On time", "12 min late" or "Not started". */
export function bandLabel(band: StartBand, minutesLate: number): string {
  if (band === 'NotRecorded') return 'Not started';
  if (band === 'OnTime') return 'On time';
  return `${minutesLate} min late`;
}

/** Whether operations may excuse this start. */
export function canBeExcused(checkIn: SessionCheckIn | null): boolean {
  return (
    !!checkIn && (checkIn.band === 'Late' || checkIn.band === 'VeryLate') && !checkIn.excuseReason
  );
}

/** The link an admin's QR code opens on the instructor's phone. */
export function checkInLink(origin: string, code: string): string {
  return `${origin}/check-in#${code}`;
}

/** The six digits from a link's fragment, or null. */
export function codeFromFragment(fragment: string | null | undefined): string | null {
  const digits = (fragment ?? '').replace(/\s/g, '');
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** The six digits as typed, or null while incomplete. */
export function typedCode(value: string): string | null {
  return codeFromFragment(value);
}

/** The first day of a month, as the server's month parameter. */
export function monthParam(date: Date): string {
  return toIsoDate(new Date(date.getFullYear(), date.getMonth(), 1));
}

/** The radius the server assumes when a room has none of its own. */
export const DEFAULT_RADIUS_METRES = 150;

/**
 * A point as copied from a map: "30.0380, 31.2120" (Google Maps gives it on a
 * right click). Null when it cannot be read, or is off the globe.
 */
export function parseCoordinates(text: string): { latitude: number; longitude: number } | null {
  const match = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

/** A point as the room form shows it. */
export function formatCoordinates(latitude?: number | null, longitude?: number | null): string {
  return latitude == null || longitude == null ? '' : `${latitude}, ${longitude}`;
}
