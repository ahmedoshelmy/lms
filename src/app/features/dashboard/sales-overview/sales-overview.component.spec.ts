import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { SalesOverviewComponent } from './sales-overview.component';

describe('SalesOverviewComponent when its lists fail', () => {
  it('says so and retries, instead of greeting an empty desk', () => {
    const getCandidates = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: { getSlotHolds: () => of([]), getCandidates } },
        {
          provide: AuthService,
          useValue: {
            hasRole: (r: Role) => r === Role.Sales,
            currentUser: () => ({ id: 1, name: 'Hana Said' }),
            getUserId: () => 1,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SalesOverviewComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain('could not be loaded');
    expect(page.textContent).not.toContain('Nothing held and nobody in the pipeline');

    page.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    fixture.detectChanges();
    expect(getCandidates).toHaveBeenCalledTimes(2);
    expect(page.textContent).toContain('Nothing held and nobody in the pipeline');
  });
});
