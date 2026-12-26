import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Enrolment, Payment, StudentLedger } from '../../core/interfaces/Ledger';
import { ConfirmService } from '../../core/services/confirm.service';
import { LedgerService } from '../../core/services/ledger.service';
import { NotificationService } from '../../core/services/notification.service';
import { ReceiptPdfService } from '../../core/services/receipt-pdf.service';
import { StudentPaymentsComponent } from './student-payments.component';

const ENROLMENT: Enrolment = {
  id: 2,
  courseLevelId: 7,
  levelName: 'Python · Level 2',
  groupId: 3,
  groupName: 'PY-104',
  listPrice: 3000,
  discount: 300,
  discountReason: 'Sibling',
  discountByName: 'Nour',
  agreedPrice: 2700,
  startedOn: '2026-12-01',
  dueOn: '2026-12-08',
  isOpeningBalance: false,
  note: null,
  paid: 1000,
  outstanding: 1700,
  status: 'Overdue',
  daysOverdue: 15,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-12-01T10:00:00Z',
  createdByName: 'Nour',
  soldById: 5,
  soldByName: 'Nadia Sales',
  recordedOnJoining: false,
  classesTotal: 12,
  classesTaught: 6,
  classesLeft: 6,
};

const PAYMENT: Payment = {
  id: 9,
  receiptNumber: 1004,
  enrolmentId: 2,
  levelName: 'Python · Level 2',
  amount: 1000,
  paidOn: '2026-12-02',
  method: 'InstaPay',
  reference: 'IP-1',
  recordedByName: 'Nour',
  recordedAt: '2026-12-02T10:00:00Z',
  reversedAt: null,
  reversedByName: null,
  reversalReason: null,
};

const LEDGER: StudentLedger = {
  studentId: 20,
  studentName: 'Sara Ahmed',
  studentCode: 'MV-48213',
  owed: 1700,
  credit: 0,
  paymentGraceDays: 7,
  enrolments: [ENROLMENT],
  payments: [PAYMENT],
  missing: [
    {
      studentId: 20,
      studentName: 'Sara Ahmed',
      studentCode: 'MV-48213',
      groupId: 5,
      groupName: 'WD-083',
      courseLevelId: 11,
      levelName: 'Web · Level 1',
      listPrice: 2500,
    },
  ],
};

function render(askText: () => Promise<string | null> = async () => 'Recorded twice') {
  const ledger = {
    getStudent: vi.fn(() => of(LEDGER)),
    recordPayment: vi.fn(() => of(LEDGER)),
    reversePayment: vi.fn(() => of(LEDGER)),
    enrol: vi.fn(() => of(LEDGER)),
    cancelEnrolment: vi.fn(() => of(LEDGER)),
    getSellers: vi.fn(() => of([{ id: 6, name: 'Hany Sales' }])),
    setSeller: vi.fn(() => of(LEDGER)),
    getPrices: vi.fn(() =>
      of([
        {
          courseLevelId: 11,
          topicName: 'Web',
          level: 1,
          levelTitle: 'Basics',
          sessionCount: 8,
          price: 2500,
          priceFrom: '2026-01-01',
          upcomingPrice: null,
          upcomingFrom: null,
        },
      ])
    ),
  };
  const save = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: LedgerService, useValue: ledger },
      { provide: ConfirmService, useValue: { askText: vi.fn(askText) } },
      { provide: NotificationService, useValue: { showSuccess: vi.fn() } },
      { provide: ReceiptPdfService, useValue: { save } },
    ],
  });
  const fixture = TestBed.createComponent(StudentPaymentsComponent);
  fixture.componentRef.setInput('studentId', 20);
  fixture.detectChanges();
  return {
    fixture,
    page: fixture.componentInstance,
    el: fixture.nativeElement as HTMLElement,
    ledger,
    save,
  };
}

describe('StudentPaymentsComponent', () => {
  it('shows what is owed, each level with its discount and status, and the payments', () => {
    const { el } = render();

    expect(el.textContent).toContain('EGP 1,700');
    expect(el.textContent).toContain('15 days overdue');
    expect(el.textContent).toContain('less EGP 300: Sibling, by Nour');
    expect(el.textContent).toContain('Receipt 1004');
    expect(el.textContent).toContain('Web · Level 1');
  });

  it('records a payment against the level still owing, for what is left by default', () => {
    const { page, ledger } = render();

    page.openPayment();
    expect(page.paymentForm().enrolmentId).toBe(2);
    expect(page.paymentForm().amount).toBe('1700');
    page.patchPayment({ method: 'Cash', reference: ' R-7 ' });
    page.savePayment();

    expect(ledger.recordPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        studentId: 20,
        enrolmentId: 2,
        amount: 1700,
        method: 'Cash',
        reference: 'R-7',
      })
    );
  });

  it('refuses a payment dated in the future', () => {
    const { page } = render();
    page.openPayment();
    page.patchPayment({ paidOn: '2999-01-01' });
    expect(page.paymentError()).toBe('A payment cannot be dated in the future.');
  });

  it('reverses a payment only with a reason', async () => {
    const { page, ledger } = render();
    await page.reverse(PAYMENT);
    expect(ledger.reversePayment).toHaveBeenCalledWith(9, 'Recorded twice');

    TestBed.resetTestingModule();
    const backedOut = render(async () => null);
    await backedOut.page.reverse(PAYMENT);
    expect(backedOut.ledger.reversePayment).not.toHaveBeenCalled();
  });

  it('records a missing level at its price, and asks why for a discount', () => {
    const { page, ledger } = render();

    page.openEnrol(LEDGER.missing[0]);
    expect(page.enrolForm().groupId).toBe(5);
    expect(page.enrolPrice()).toBe(2500);

    page.patchEnrol({ discount: '500' });
    expect(page.enrolError()).toBe('Say why the discount was given.');
    page.patchEnrol({ discountReason: 'Sibling' });
    expect(page.enrolAgreed()).toBe(2000);
    page.saveEnrol();

    expect(ledger.enrol).toHaveBeenCalledWith(
      expect.objectContaining({
        courseLevelId: 11,
        groupId: 5,
        discount: 500,
        discountReason: 'Sibling',
      })
    );
  });

  it('shows the classes used and left, and who sold the level', () => {
    const { el } = render();
    const text = el.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('6 of 12 classes taught · 6 left');
    expect(text).toContain('Sold by Nadia Sales');
  });

  it('changes who sold a level, keeping the present seller on offer', () => {
    const { page, ledger } = render();
    page.openSeller(ENROLMENT);
    // Nadia has left, so the server no longer lists her.
    expect(page.sellerOptions().map((s) => s.name)).toEqual(['Hany Sales', 'Nadia Sales']);
    page.sellerChoice.set(6);
    page.saveSeller();
    expect(ledger.setSeller).toHaveBeenCalledWith(2, 6);
    expect(page.sellerFor()).toBeNull();
  });

  it('prints a receipt with the child’s name and code', () => {
    const { page, save } = render();
    page.receipt(PAYMENT);
    expect(save).toHaveBeenCalledWith(PAYMENT, {
      studentName: 'Sara Ahmed',
      studentCode: 'MV-48213',
    });
  });
});
