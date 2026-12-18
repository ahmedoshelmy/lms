import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { InstructorDetailComponent } from './instructor-detail.component';

/** A failed load used to leave the page blank. */
describe('InstructorDetailComponent when the load fails', () => {
  it('says so and loads again on request', () => {
    const getInstructorDetails = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ id: '3' })) },
        },
        {
          provide: LmsService,
          useValue: { getInstructorDetails, getInstructorStats: () => of(null) },
        },
        { provide: NotificationService, useValue: {} },
        { provide: AuthService, useValue: { hasRole: () => true, getUserId: () => 1 } },
      ],
    });

    const fixture = TestBed.createComponent(InstructorDetailComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('This instructor could not be loaded');

    page.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    expect(getInstructorDetails).toHaveBeenCalledTimes(2);
    expect(getInstructorDetails).toHaveBeenLastCalledWith(3);
  });
});

describe('InstructorDetailComponent moving from one instructor to another', () => {
  it("never shows the first instructor's figures under the second one's name", () => {
    const params = new BehaviorSubject<ParamMap>(convertToParamMap({ id: '3' }));
    const answers = new Map<number, Subject<unknown>>([
      [3, new Subject()],
      [4, new Subject()],
    ]);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        {
          provide: LmsService,
          useValue: {
            getInstructorDetails: () => of(null),
            getInstructorStats: (id: number) => answers.get(id)!,
          },
        },
        { provide: NotificationService, useValue: {} },
        { provide: AuthService, useValue: { hasRole: () => true, getUserId: () => 1 } },
      ],
    });
    const component = TestBed.createComponent(InstructorDetailComponent).componentInstance;
    component.ngOnInit();

    params.next(convertToParamMap({ id: '4' }));
    expect(component.stats()).toBeNull();

    answers.get(4)!.next({ totalSessions: 4 });
    answers.get(3)!.next({ totalSessions: 3 });

    expect(component.stats()).toEqual({ totalSessions: 4 });
  });
});
