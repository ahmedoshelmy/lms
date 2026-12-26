import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LevelOffer } from '../../core/interfaces/Ledger';
import { LedgerService } from '../../core/services/ledger.service';
import { NotificationService } from '../../core/services/notification.service';
import { LevelOfferComponent } from './level-offer.component';

const child = (studentId: number, studentName: string, lastDiscount = 0) => ({
  studentId,
  studentName,
  studentCode: null,
  credit: 0,
  lastDiscount,
  lastDiscountReason: lastDiscount ? 'Sibling' : null,
});

const OFFER: LevelOffer = {
  groupId: 3,
  groupName: 'PY-104',
  courseLevelId: 8,
  levelName: 'Python · Level 2',
  sessionCount: 8,
  startsOn: '2027-01-04',
  price: 3600,
  paymentGraceDays: 7,
  children: [child(20, 'Sara Ahmed', 300), child(21, 'Omar Ali')],
};

function render(offer: LevelOffer | null) {
  const ledger = {
    getLevelOffer: vi.fn(() => of(offer)),
    getSellers: vi.fn(() => of([{ id: 5, name: 'Nadia Sales' }])),
    recordGroupLevel: vi.fn(() => of({ recorded: 1 })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: LedgerService, useValue: ledger },
      { provide: NotificationService, useValue: { showSuccess: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(LevelOfferComponent);
  fixture.componentRef.setInput('groupId', 3);
  const closed = vi.fn();
  fixture.componentInstance.closed.subscribe(closed);
  fixture.detectChanges();
  return { page: fixture.componentInstance, ledger, closed };
}

describe('LevelOfferComponent', () => {
  it('fills in the new level for every child with nothing recorded', () => {
    const { page } = render(OFFER);
    expect(page.startedOn()).toBe('2027-01-04');
    expect(page.chosen().map((r) => r.child.studentId)).toEqual([20, 21]);
    expect(page.error()).toBeNull();
  });

  it('closes without a word when there is nobody to record', () => {
    const { closed, ledger } = render(null);
    expect(closed).toHaveBeenCalled();
    expect(ledger.getSellers).not.toHaveBeenCalled();
  });

  it('records only those carrying on, with last level’s discount given again when asked', () => {
    const { page, ledger, closed } = render(OFFER);
    page.patch(1, { continues: false });
    // Never given by itself: it is money, and an admin decides it.
    expect(page.rows()[0].discount).toBe('');
    page.giveAgain(0);
    page.soldById.set(5);
    page.save();

    expect(ledger.recordGroupLevel).toHaveBeenCalledWith(3, {
      courseLevelId: 8,
      startedOn: '2027-01-04',
      soldById: 5,
      children: [{ studentId: 20, discount: 300, discountReason: 'Sibling' }],
    });
    expect(closed).toHaveBeenCalled();
  });

  it('names the child whose discount has no reason', () => {
    const { page, ledger } = render(OFFER);
    page.patch(1, { discount: '200' });
    expect(page.error()).toBe('Omar Ali: say why the discount was given.');
    page.save();
    expect(ledger.recordGroupLevel).not.toHaveBeenCalled();
  });

  it('records nothing for a level with no price', () => {
    const { page } = render({ ...OFFER, price: null });
    expect(page.error()).toBe('Nothing can be recorded until the level has a price.');
  });
});
