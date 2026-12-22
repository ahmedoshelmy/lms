import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Certificate } from '../../core/interfaces/Certificate';
import { StudentDetails } from '../../core/interfaces/StudentDetails';
import { AuthService } from '../../core/services/auth.service';
import { CertificatePdfService } from '../../core/services/certificate-pdf.service';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { MyLearningComponent } from './my-learning.component';
import { Role } from '../../core/interfaces/Role';

const course = (id: number, title: string) => ({
  groupCourseId: id,
  title,
  topic: '',
  level: '1',
  currentSessionNumber: 4,
  totalSessions: 12,
  isCompleted: false,
  completedAt: null,
});

const RECORD = {
  attendanceHistory: [],
  groupHistory: [
    {
      groupId: 1,
      groupName: 'Python L1 – Sat',
      instructorName: 'Mona',
      leftAt: null,
      courses: [course(11, 'Python L1')],
    },
    {
      groupId: 2,
      groupName: 'Robotics L2 – Mon',
      instructorName: 'Ali',
      leftAt: null,
      courses: [course(21, 'Robotics L2')],
    },
    {
      groupId: 3,
      groupName: 'Old group',
      instructorName: 'Sara',
      leftAt: '2026-01-01',
      courses: [course(31, 'Scratch')],
    },
  ],
} as unknown as StudentDetails;

describe('MyLearningComponent for a student in two groups', () => {
  it('shows the courses of every group they are in now, and names both', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LmsService,
          useValue: {
            getMyStudentRecord: () => of(RECORD),
            getStudentSessionSummaries: () => of([]),
          },
        },
        {
          provide: AuthService,
          useValue: { getUserId: () => 4, currentUser: () => null, isLoggedIn: () => true },
        },
        { provide: NotificationService, useValue: {} },
        { provide: CertificatePdfService, useValue: {} },
      ],
    });
    const page = TestBed.createComponent(MyLearningComponent);
    page.detectChanges();

    const titles = page.componentInstance.courses().map((r) => r.course.title);
    expect(titles).toEqual(['Python L1', 'Robotics L2']);
    expect(page.componentInstance.groupsLine()).toBe(
      'Python L1 – Sat · Mona and Robotics L2 – Mon · Ali'
    );
  });

  function renderWithCertificates(issued: unknown[]) {
    TestBed.resetTestingModule();
    const save = vi.fn<(certificates: Certificate[]) => Promise<void>>(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LmsService,
          useValue: {
            getMyStudentRecord: () => of({ ...RECORD, id: 4, name: 'Laila', email: 'l@x' }),
            getStudentSessionSummaries: () => of([]),
            getMyCertificates: () => of(issued),
          },
        },
        {
          provide: AuthService,
          useValue: {
            getUserId: () => 4,
            currentUser: () => ({ id: 4, role: Role.Student }),
            isLoggedIn: () => true,
          },
        },
        { provide: NotificationService, useValue: { showSuccess: () => {}, showError: () => {} } },
        { provide: CertificatePdfService, useValue: { save } },
      ],
    });
    const page = TestBed.createComponent(MyLearningComponent);
    page.detectChanges();
    return { page, save };
  }

  const ISSUED = {
    id: 9,
    serial: 'MV-RB-L2-G2-S4-AB12',
    groupId: 2,
    studentName: 'Laila Hassan',
    courseTitle: 'Robotics L2',
    topic: 'Robotics',
    level: '2',
    instructorName: 'Ali',
    completedOn: '2026-12-10',
    durationWeeks: 6,
    issuedAt: '2026-12-20T10:00:00Z',
  };

  it("downloads the certificate the school issued for the course's own group", async () => {
    const { page, save } = renderWithCertificates([ISSUED]);

    const [python, robotics] = page.componentInstance.courses();
    expect(python.issued).toBeNull();
    expect(robotics.issued?.id).toBe(9);

    page.componentInstance.downloadCertificate(robotics.issued!, robotics.groupName);
    await Promise.resolve();

    const [certificate] = save.mock.calls[0][0];
    expect(certificate.serial).toBe('MV-RB-L2-G2-S4-AB12');
    expect(certificate.studentName).toBe('Laila Hassan');
    expect(certificate.groupName).toBe('Robotics L2 – Mon');
  });

  it('offers no download for a certificate the school has not issued', () => {
    const { page } = renderWithCertificates([]);
    page.componentInstance.tab.set('progress');
    page.detectChanges();

    const el = page.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Download your certificate');
  });

  it('lists an issued certificate from a group they have left', () => {
    const { page } = renderWithCertificates([
      { ...ISSUED, id: 10, groupId: 3, courseTitle: 'Scratch' },
    ]);

    expect(page.componentInstance.otherCertificates().map((c) => c.id)).toEqual([10]);
  });
});

describe('MyLearningComponent when a load fails', () => {
  function render(lms: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [
        { provide: LmsService, useValue: lms },
        {
          provide: AuthService,
          useValue: { getUserId: () => 4, currentUser: () => null, isLoggedIn: () => true },
        },
        { provide: NotificationService, useValue: {} },
        { provide: CertificatePdfService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(MyLearningComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('says the classes could not be loaded, rather than that nothing is written up', () => {
    const getStudentSessionSummaries = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of([]));
    const { fixture, el } = render({
      getMyStudentRecord: () => of(RECORD),
      getStudentSessionSummaries,
    });

    fixture.componentInstance.tab.set('classes');
    fixture.detectChanges();

    expect(el.textContent).toContain('Your classes could not be loaded');
    expect(el.textContent).not.toContain('Nothing written up yet');
    el.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    expect(getStudentSessionSummaries).toHaveBeenCalledTimes(2);
  });

  it('offers to load the record again, rather than to reload the page', () => {
    const getMyStudentRecord = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of(RECORD));
    const { fixture, el } = render({
      getMyStudentRecord,
      getStudentSessionSummaries: () => of([]),
    });

    el.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    fixture.detectChanges();

    expect(getMyStudentRecord).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.loadFailed()).toBe(false);
    expect(fixture.componentInstance.courses().length).toBeGreaterThan(0);
  });
});
