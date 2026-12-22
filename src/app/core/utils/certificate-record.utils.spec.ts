import { describe, expect, it } from 'vitest';
import { Certificate } from '../interfaces/Certificate';
import { fromIssuedCertificate, toIssuePayload } from './certificate-record.utils';

const printed = {
  key: 'k',
  serial: 'MV-PY-L2-G12-S45-3F9A',
  studentId: 45,
  studentName: ' Mariam Adel ',
  manual: false,
  groupId: 12,
  groupName: 'PY-104',
  courseTitle: 'Python level 2',
  topic: 'Python',
  level: 2,
  instructorName: 'Ali',
  completedAt: null,
  durationWeeks: 6,
  eligibility: {
    eligible: false,
    failedChecks: ['attendance'],
    reasons: [],
    courseCompleted: true,
    attendanceRate: 60,
    attendedSessions: 6,
    recordedSessions: 10,
    courseTotalSessions: 12,
  },
  issuedAt: '2026-12-22T09:00:00.000Z',
  issuedBy: 'Admin',
  printedDate: new Date(2026, 11, 10, 12).toISOString(),
  printedDurationWeeks: 8,
  supervisorName: 'Mahmoud Khalaf',
  bypassedChecks: ['attendance'],
} satisfies Certificate;

describe('certificate records', () => {
  it('records what is printed: the edited name, the printed date and weeks, the waived checks', () => {
    const payload = toIssuePayload(printed);
    expect(payload).toEqual({
      serial: 'MV-PY-L2-G12-S45-3F9A',
      studentId: 45,
      groupId: 12,
      studentName: 'Mariam Adel',
      courseTitle: 'Python level 2',
      topic: 'Python',
      level: '2',
      instructorName: 'Ali',
      completedOn: '2026-12-10',
      durationWeeks: 8,
      bypassedChecks: ['attendance'],
    });
  });

  it('draws the family the same certificate the school printed', () => {
    const certificate = fromIssuedCertificate({
      id: 1,
      serial: 'MV-PY-L2-G12-S45-3F9A',
      groupId: 12,
      studentName: 'Mariam Adel',
      courseTitle: 'Python level 2',
      topic: 'Python',
      level: '2',
      instructorName: 'Ali',
      completedOn: '2026-12-10',
      durationWeeks: 8,
      issuedAt: '2026-12-22T09:00:00Z',
    });

    expect(certificate.serial).toBe('MV-PY-L2-G12-S45-3F9A');
    expect(new Date(certificate.printedDate).getDate()).toBe(10);
    expect(certificate.printedDurationWeeks).toBe(8);
    expect(certificate.supervisorName).toBe('Mahmoud Khalaf');
    expect(certificate.level).toBe(2);
  });
});
