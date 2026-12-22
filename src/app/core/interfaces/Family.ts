/** A released monthly report in the family's list, from `GET /me/reports`. */
export interface FamilyReportSummary {
  id: number;
  /** The month reported on, as its first day (`YYYY-MM-DD`). */
  month: string;
  groupName: string;
  releasedAt: string | null;
}

/**
 * A certificate the school has issued this child, from `GET /me/certificates`:
 * what is printed on it, kept as it was printed.
 */
export interface FamilyCertificate {
  id: number;
  serial: string;
  groupId: number | null;
  studentName: string;
  courseTitle: string;
  topic: string;
  level: string;
  instructorName: string | null;
  /** `YYYY-MM-DD`, the date printed on it. */
  completedOn: string;
  durationWeeks: number | null;
  issuedAt: string;
}
