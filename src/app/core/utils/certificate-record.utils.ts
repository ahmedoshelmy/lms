import {
  CERTIFICATE_SUPERVISOR_NAME,
  Certificate,
  CertificateCheck,
} from '../interfaces/Certificate';
import { FamilyCertificate } from '../interfaces/Family';
import { toIsoDate } from './date.utils';

/** One certificate as `POST /certificates` records it: what is printed on it. */
export interface IssueCertificatePayload {
  serial: string;
  studentId: number;
  groupId: number | null;
  studentName: string;
  courseTitle: string;
  topic: string;
  level: string;
  instructorName: string | null;
  /** `YYYY-MM-DD`, the day printed, as the person issuing it sees it. */
  completedOn: string;
  durationWeeks: number | null;
  bypassedChecks: CertificateCheck[];
}

/** The record of a certificate about to be printed. */
export function toIssuePayload(certificate: Certificate): IssueCertificatePayload {
  const printed = new Date(certificate.printedDate);
  return {
    serial: certificate.serial,
    studentId: certificate.studentId,
    groupId: certificate.groupId,
    studentName: certificate.studentName.trim(),
    courseTitle: certificate.courseTitle,
    topic: certificate.topic,
    level: String(certificate.level),
    instructorName: certificate.instructorName?.trim() || null,
    completedOn: toIsoDate(Number.isNaN(printed.getTime()) ? new Date() : printed),
    durationWeeks: certificate.printedDurationWeeks,
    bypassedChecks: certificate.bypassedChecks,
  };
}

/**
 * A certificate the school issued, ready to draw again for the family: the
 * same name, date and course the school printed, and the same serial.
 */
export function fromIssuedCertificate(record: FamilyCertificate, groupName = ''): Certificate {
  // Midday, so the printed day is the same wherever the phone thinks it is.
  const printedDate = new Date(`${record.completedOn}T12:00:00`).toISOString();
  const level = Number(record.level) || record.level;
  return {
    key: record.serial,
    serial: record.serial,
    studentId: 0,
    studentName: record.studentName,
    manual: record.groupId === null,
    groupId: record.groupId,
    groupName,
    courseTitle: record.courseTitle,
    topic: record.topic,
    level,
    instructorName: record.instructorName ?? '',
    completedAt: printedDate,
    durationWeeks: record.durationWeeks,
    eligibility: {
      eligible: true,
      failedChecks: [],
      reasons: [],
      courseCompleted: true,
      attendanceRate: 0,
      attendedSessions: 0,
      recordedSessions: 0,
      courseTotalSessions: 0,
    },
    issuedAt: record.issuedAt,
    issuedBy: '',
    printedDate,
    printedDurationWeeks: record.durationWeeks,
    supervisorName: CERTIFICATE_SUPERVISOR_NAME,
    bypassedChecks: [],
  };
}
