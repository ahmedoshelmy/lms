import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { LmsService } from './lms.service';
import { StudentRecordService } from './student-record.service';

function setup() {
  let userId = 4;
  const loggedIn = signal(true);
  const lms = {
    getMyStudentRecord: vi.fn(() => of({ id: userId, name: 'Laila' })),
    getStudentSessionSummaries: vi.fn(() => of([])),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: LmsService, useValue: lms },
      { provide: AuthService, useValue: { getUserId: () => userId, isLoggedIn: loggedIn } },
    ],
  });
  return {
    lms,
    records: TestBed.inject(StudentRecordService),
    signInAs: (id: number) => (userId = id),
    signOut: () => loggedIn.set(false),
  };
}

describe('StudentRecordService', () => {
  it('asks once for the home page and My learning between them', () => {
    const { lms, records } = setup();

    records.record().subscribe();
    records.record().subscribe();
    records.summaries(4).subscribe();
    records.summaries(4).subscribe();

    expect(lms.getMyStudentRecord).toHaveBeenCalledTimes(1);
    expect(lms.getStudentSessionSummaries).toHaveBeenCalledTimes(1);
  });

  it('asks again after a failure, so a retry is a real retry', () => {
    const { lms, records } = setup();
    lms.getMyStudentRecord.mockReturnValueOnce(throwError(() => new Error('down')));

    records.record().subscribe({ error: () => undefined });
    records.record().subscribe();

    expect(lms.getMyStudentRecord).toHaveBeenCalledTimes(2);
  });

  it('never hands one person the record kept for another', () => {
    const { lms, records, signInAs } = setup();

    records.record().subscribe();
    signInAs(5);
    records.record().subscribe();

    expect(lms.getMyStudentRecord).toHaveBeenCalledTimes(2);
  });

  it('asks again once cleared', () => {
    const { lms, records } = setup();

    records.record().subscribe();
    records.clear();
    records.record().subscribe();

    expect(lms.getMyStudentRecord).toHaveBeenCalledTimes(2);
  });
});

describe('StudentRecordService when the session ends', () => {
  it('forgets what it kept', () => {
    const { lms, records, signOut } = setup();
    records.record().subscribe();
    TestBed.tick();

    signOut();
    TestBed.tick();
    records.record().subscribe();

    expect(lms.getMyStudentRecord).toHaveBeenCalledTimes(2);
  });
});
