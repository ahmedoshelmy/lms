import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { CertificateService } from '../../../core/services/certificate.service';
import { CertificatePdfService } from '../../../core/services/certificate-pdf.service';
import { LmsService } from '../../../core/services/lms.service';
import { CertificateCandidate } from '../../../core/interfaces/Certificate';
import { CertificateDialogComponent } from './certificate-dialog.component';

const CANDIDATE: CertificateCandidate = {
  key: 'MV-PY-L2-G12-S45-3F9A',
  serial: 'MV-PY-L2-G12-S45-3F9A',
  studentId: 45,
  studentName: 'Mariam Adel',
  manual: false,
  groupId: 12,
  groupName: 'PY-104',
  courseTitle: 'Python level 2',
  topic: 'Python',
  level: 2,
  instructorName: 'Ali',
  completedAt: '2026-12-10T10:00:00Z',
  durationWeeks: 6,
  eligibility: {
    eligible: true,
    failedChecks: [],
    reasons: [],
    courseCompleted: true,
    attendanceRate: 90,
    attendedSessions: 11,
    recordedSessions: 12,
    courseTotalSessions: 12,
  },
};

function render(recordCertificates: ReturnType<typeof vi.fn>) {
  const save = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: { currentUser: signal({ id: 1, name: 'Admin' }) } },
      { provide: CertificateService, useValue: { getInstructorOptions: () => of([]) } },
      { provide: CertificatePdfService, useValue: { save } },
      { provide: LmsService, useValue: { recordCertificates } },
    ],
  });
  const fixture = TestBed.createComponent(CertificateDialogComponent);
  fixture.componentRef.setInput('candidates', [CANDIDATE]);
  fixture.componentInstance.visible.set(true);
  fixture.detectChanges();
  fixture.componentInstance.toggleCandidate(CANDIDATE);
  return { page: fixture.componentInstance, save };
}

describe('CertificateDialogComponent', () => {
  it('records the certificate on the server before making the PDF', async () => {
    const recordCertificates = vi.fn((certificates: unknown[]) => of(certificates));
    const { page, save } = render(recordCertificates);

    await page.saveAsPdf();

    expect(recordCertificates).toHaveBeenCalledTimes(1);
    expect((recordCertificates.mock.calls[0]![0] as unknown[])[0]).toMatchObject({
      serial: 'MV-PY-L2-G12-S45-3F9A',
      studentId: 45,
      groupId: 12,
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('makes no PDF when the server would not record it', async () => {
    const recordCertificates = vi.fn(() => throwError(() => ({ status: 400 })));
    const { page, save } = render(recordCertificates);

    await page.saveAsPdf();

    expect(save).not.toHaveBeenCalled();
    expect(page.saving()).toBe(false);
  });
});
