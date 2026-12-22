import { displayDate } from '../utils/date.utils';

/**
 * Something that happened which this person needs to know about.
 *
 * Written by the thing that happened, never by the client. There is no way to
 * create one from here, and no way to ask for somebody else's.
 */
export type NotificationKind =
  | 'AttendanceMarked'
  | 'SessionScheduled'
  | 'SessionMoved'
  | 'SessionCancelled'
  | 'SummaryPublished'
  | 'TimeOffDecided'
  | 'HoldExpiring'
  | 'ScheduleDigest'
  | 'AttendanceOutstanding'
  | 'ComplianceReport'
  | 'GroupAssigned'
  | 'SessionClaimRaised'
  | 'SessionClaimDecided'
  | 'ClientErrors'
  | 'RegisterDue'
  | 'RegisterUnexplained'
  | 'RegisterDayEnd'
  | 'ReportsDue'
  | 'KpiReportSent'
  | 'PaymentsOverdue';

export interface AppNotification {
  id: number;
  kind: NotificationKind;
  title: string;
  body: string;
  /** An app route such as `/sessions/12`, or null when nothing is worth opening. */
  linkPath: string | null;
  createdAt: string;
  readAt: string | null;
  isRead: boolean;
}

/**
 * The list and the badge together. They come from one request so the number on
 * the bell can never disagree with what opening it shows.
 */
export interface NotificationFeed {
  items: AppNotification[];
  unreadCount: number;
}

/** When the server knows a kind this build does not. */
const FALLBACK_ICON = 'pi pi-bell';

/** What each kind looks like in the list. */
export const NOTIFICATION_ICONS: Record<NotificationKind, string> = {
  AttendanceMarked: 'pi pi-check-circle',
  SessionScheduled: 'pi pi-calendar-plus',
  SessionMoved: 'pi pi-arrow-right-arrow-left',
  SessionCancelled: 'pi pi-times-circle',
  SummaryPublished: 'pi pi-book',
  TimeOffDecided: 'pi pi-verified',
  HoldExpiring: 'pi pi-hourglass',
  ScheduleDigest: 'pi pi-calendar',
  AttendanceOutstanding: 'pi pi-exclamation-circle',
  ComplianceReport: 'pi pi-chart-bar',
  GroupAssigned: 'pi pi-sitemap',
  SessionClaimRaised: 'pi pi-flag',
  SessionClaimDecided: 'pi pi-flag-fill',
  ClientErrors: 'pi pi-exclamation-triangle',
  RegisterDue: 'pi pi-clock',
  RegisterUnexplained: 'pi pi-question-circle',
  RegisterDayEnd: 'pi pi-list-check',
  ReportsDue: 'pi pi-file-edit',
  KpiReportSent: 'pi pi-send',
  PaymentsOverdue: 'pi pi-wallet',
};

/**
 * The glyph for a kind, and a bell for anything this build has not heard of.
 *
 * The server decides what kinds exist and is deployed separately, so a new one
 * arrives before the frontend knows its name. Reading the map directly gives
 * `undefined`, which renders as a blank where every other row has an icon --
 * which is how five kinds shipped looking broken.
 */
export function notificationIcon(kind: NotificationKind): string {
  return NOTIFICATION_ICONS[kind] ?? FALLBACK_ICON;
}

/**
 * "just now", "3h ago", "yesterday". A notification is read against how recent
 * it is, not against a calendar, so that is what the list shows.
 */
export function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 172_800) return 'yesterday';
  if (seconds < 604_800) return `${Math.floor(seconds / 86_400)}d ago`;

  return displayDate(iso, { day: 'numeric', month: 'short' });
}
