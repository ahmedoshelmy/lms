import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { StudentHomeComponent } from './student-home.component';

describe('StudentHomeComponent when a load fails', () => {
  function render(lms: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        {
          provide: AuthService,
          useValue: { getUserId: () => 4, currentUser: () => null, isLoggedIn: () => true },
        },
      ],
    });
    const fixture = TestBed.createComponent(StudentHomeComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('offers to load the record again', () => {
    const getMyStudentRecord = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of({ id: 4, name: 'Laila', groups: [] }));
    const { fixture, el } = render({
      getMyStudentRecord,
      getStudentSessionSummaries: () => of([]),
    });

    expect(el.textContent).toContain('Your record could not be loaded');
    el.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    fixture.detectChanges();

    expect(getMyStudentRecord).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('You are not in a group yet');
  });

  it('says the last class could not be loaded, rather than leaving it off', () => {
    const { el } = render({
      getMyStudentRecord: () => of({ id: 4, name: 'Laila', groups: [] }),
      getStudentSessionSummaries: () => throwError(() => new Error('down')),
    });

    expect(el.textContent).toContain('Your last class could not be loaded');
  });
});
