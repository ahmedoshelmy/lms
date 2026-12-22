import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LedgerService } from '../../core/services/ledger.service';
import { NotificationService } from '../../core/services/notification.service';
import { PaymentsComponent } from './payments.component';

function render() {
  const ledger = {
    getOverview: vi.fn(() =>
      of({
        overdueFamilies: 1,
        overdueAmount: 1700,
        newThisWeek: 0,
        overdue: [
          {
            studentId: 20,
            studentName: 'Sara Ahmed',
            studentCode: 'MV-48213',
            phone: '01001234567',
            enrolmentId: 2,
            levelName: 'Python · Level 2',
            groupName: 'PY-104',
            outstanding: 1700,
            dueOn: '2026-12-08',
            daysOverdue: 15,
          },
        ],
        missing: [],
      })
    ),
    getPrices: vi.fn(() =>
      of([
        {
          courseLevelId: 7,
          topicName: 'Python',
          level: 2,
          levelTitle: 'Loops',
          sessionCount: 8,
          price: null,
          priceFrom: null,
          upcomingPrice: null,
          upcomingFrom: null,
        },
      ])
    ),
    setPrice: vi.fn(() =>
      of({
        courseLevelId: 7,
        topicName: 'Python',
        level: 2,
        levelTitle: 'Loops',
        sessionCount: 8,
        price: 3000,
        priceFrom: '2026-12-23',
        upcomingPrice: null,
        upcomingFrom: null,
      })
    ),
    getSettings: vi.fn(() => of({ paymentGraceDays: 7 })),
    saveSettings: vi.fn(() => of({ paymentGraceDays: 10 })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: LedgerService, useValue: ledger },
      { provide: NotificationService, useValue: { showSuccess: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(PaymentsComponent);
  fixture.detectChanges();
  return {
    fixture,
    page: fixture.componentInstance,
    el: fixture.nativeElement as HTMLElement,
    ledger,
  };
}

describe('PaymentsComponent', () => {
  it('lists who is overdue, longest first, with the phone to call', () => {
    const { el } = render();
    expect(el.textContent).toContain('1 family owes EGP 1,700');
    expect(el.textContent).toContain('Sara Ahmed');
    expect(el.textContent).toContain('15 days');
    expect(el.textContent).toContain('01001234567');
  });

  it('sets a level’s price from a date', () => {
    const { fixture, page, el, ledger } = render();
    page.show('prices');
    fixture.detectChanges();
    expect(el.textContent).toContain('not set');

    page.editPrice(page.prices()![0]);
    page.priceInput.set('3000');
    page.savePrice(page.prices()![0]);
    fixture.detectChanges();

    expect(ledger.setPrice).toHaveBeenCalledWith(
      expect.objectContaining({ courseLevelId: 7, amount: 3000 })
    );
    expect(el.textContent).toContain('EGP 3,000');
  });

  it('changes the days a family has to pay', () => {
    const { page, ledger } = render();
    page.show('settings');
    expect(page.graceInput()).toBe('7');
    page.graceInput.set('120');
    expect(page.graceError()).toBe('Between 0 and 90 days.');
    page.graceInput.set('10');
    page.saveGrace();
    expect(ledger.saveSettings).toHaveBeenCalledWith({ paymentGraceDays: 10 });
  });
});
