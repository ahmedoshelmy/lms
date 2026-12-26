import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import {
  Enrolment,
  MissingEnrolment,
  Payment,
  PaymentMethod,
  PriceListRow,
  Seller,
  StudentLedger,
} from '../../core/interfaces/Ledger';
import { ConfirmService } from '../../core/services/confirm.service';
import { LedgerService } from '../../core/services/ledger.service';
import { NotificationService } from '../../core/services/notification.service';
import { ReceiptPdfService } from '../../core/services/receipt-pdf.service';
import { displayDate, todayIsoDate } from '../../core/utils/date.utils';
import {
  PAYMENT_METHODS,
  chargeStatusLabel,
  formatEgp,
  methodLabel,
  parseAmount,
} from '../../core/utils/money.utils';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

interface PaymentForm {
  enrolmentId: number | null;
  amount: string;
  paidOn: string;
  method: PaymentMethod;
  reference: string;
}

interface EnrolForm {
  courseLevelId: number | null;
  groupId: number | null;
  groupName: string | null;
  startedOn: string;
  discount: string;
  discountReason: string;
  isOpeningBalance: boolean;
  listPrice: string;
  note: string;
  soldById: number | null;
}

/**
 * A child's money: the levels bought, what was agreed and when it is due, the
 * payments, and credit. Admins only. Payments are never edited: a wrong one is
 * reversed with a reason and the right one recorded.
 */
@Component({
  selector: 'app-student-payments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, DialogModule, LoadErrorComponent],
  templateUrl: './student-payments.component.html',
  styleUrl: './student-payments.component.scss',
})
export class StudentPaymentsComponent implements OnInit {
  readonly studentId = input.required<number>();

  private readonly ledger = inject(LedgerService);
  private readonly confirm = inject(ConfirmService);
  private readonly notify = inject(NotificationService);
  private readonly receipts = inject(ReceiptPdfService);

  readonly data = signal<StudentLedger | null>(null);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);
  readonly levels = signal<PriceListRow[]>([]);

  readonly showPayment = signal(false);
  readonly showEnrol = signal(false);

  /** Sales and admins, once a form that offers them has been opened. */
  readonly sellers = signal<Seller[]>([]);
  /** The level whose seller is being chosen. */
  readonly sellerFor = signal<Enrolment | null>(null);
  readonly sellerChoice = signal<number | null>(null);

  /** The current seller stays on offer even after they have left the school. */
  readonly sellerOptions = computed<Seller[]>(() => {
    const e = this.sellerFor();
    const list = this.sellers();
    return e?.soldById && !list.some((s) => s.id === e.soldById)
      ? [...list, { id: e.soldById, name: e.soldByName ?? 'Former colleague' }]
      : list;
  });
  readonly paymentForm = signal<PaymentForm>(this.blankPayment());
  readonly enrolForm = signal<EnrolForm>(this.blankEnrol());

  protected readonly methods = PAYMENT_METHODS;
  protected readonly egp = formatEgp;
  protected readonly method = methodLabel;
  protected readonly statusText = (e: Enrolment) => chargeStatusLabel(e.status, e.daysOverdue);
  protected readonly day = (iso: string) =>
    displayDate(`${iso.slice(0, 10)}T12:00:00`, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  /** Levels a payment can be put against: those still owing come first. */
  readonly payable = computed(() =>
    (this.data()?.enrolments ?? [])
      .filter((e) => e.status !== 'Cancelled')
      .sort((a, b) => b.outstanding - a.outstanding)
  );

  readonly paymentError = computed<string | null>(() => {
    const f = this.paymentForm();
    if (parseAmount(f.amount) === null || parseAmount(f.amount) === 0) {
      return 'Type the amount received, in pounds.';
    }
    if (!f.paidOn) return 'Say when it was paid.';
    if (f.paidOn > todayIsoDate()) return 'A payment cannot be dated in the future.';
    return null;
  });

  readonly chosenLevel = computed(() =>
    this.levels().find((l) => l.courseLevelId === this.enrolForm().courseLevelId)
  );

  readonly enrolPrice = computed<number | null>(() => {
    const f = this.enrolForm();
    if (f.isOpeningBalance && f.listPrice.trim()) return parseAmount(f.listPrice);
    return this.chosenLevel()?.price ?? null;
  });

  readonly enrolAgreed = computed<number | null>(() => {
    const price = this.enrolPrice();
    const discount = parseAmount(this.enrolForm().discount || '0');
    return price === null || discount === null ? null : price - discount;
  });

  readonly enrolError = computed<string | null>(() => {
    const f = this.enrolForm();
    if (!f.courseLevelId) return 'Choose the level.';
    if (!f.startedOn) return 'Say when the level started.';
    if (this.enrolPrice() === null) {
      return f.isOpeningBalance
        ? 'Type the price it was sold at.'
        : 'This level has no price yet. Set one under Payments → Prices, or record it as an opening balance.';
    }
    const discount = parseAmount(f.discount || '0');
    if (discount === null) return 'The discount should be an amount in pounds.';
    if (discount > (this.enrolPrice() ?? 0)) return 'The discount is more than the price.';
    if (discount > 0 && f.discountReason.trim().length < 3)
      return 'Say why the discount was given.';
    return null;
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loadFailed.set(false);
    this.ledger.getStudent(this.studentId()).subscribe({
      next: (d) => this.data.set(d),
      error: () => this.loadFailed.set(true),
    });
  }

  openPayment(enrolment?: Enrolment): void {
    const target = enrolment ?? this.payable().find((e) => e.outstanding > 0) ?? null;
    this.paymentForm.set({
      ...this.blankPayment(),
      enrolmentId: target?.id ?? null,
      amount: target && target.outstanding > 0 ? String(target.outstanding) : '',
    });
    this.showPayment.set(true);
  }

  savePayment(): void {
    if (this.paymentError() || this.saving()) return;
    const f = this.paymentForm();
    this.saving.set(true);
    this.ledger
      .recordPayment({
        studentId: this.studentId(),
        enrolmentId: f.enrolmentId,
        amount: parseAmount(f.amount)!,
        paidOn: f.paidOn,
        method: f.method,
        reference: f.reference.trim() || null,
      })
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.saving.set(false);
          this.showPayment.set(false);
          this.notify.showSuccess(`Payment recorded: ${formatEgp(parseAmount(f.amount))}.`);
        },
        error: () => this.saving.set(false),
      });
  }

  openEnrol(missing?: MissingEnrolment): void {
    this.enrolForm.set({
      ...this.blankEnrol(),
      courseLevelId: missing?.courseLevelId ?? null,
      groupId: missing?.groupId ?? null,
      groupName: missing?.groupName ?? null,
    });
    this.showEnrol.set(true);
    this.loadSellers();
    if (this.levels().length === 0) {
      this.ledger.getPrices().subscribe((levels) => this.levels.set(levels));
    }
  }

  saveEnrol(): void {
    if (this.enrolError() || this.saving()) return;
    const f = this.enrolForm();
    this.saving.set(true);
    this.ledger
      .enrol({
        studentId: this.studentId(),
        courseLevelId: f.courseLevelId!,
        groupId: f.groupId,
        startedOn: f.startedOn,
        discount: parseAmount(f.discount || '0') ?? 0,
        discountReason: f.discountReason.trim() || null,
        isOpeningBalance: f.isOpeningBalance,
        listPrice: f.isOpeningBalance && f.listPrice.trim() ? parseAmount(f.listPrice) : null,
        note: f.note.trim() || null,
        soldById: f.soldById,
      })
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.saving.set(false);
          this.showEnrol.set(false);
          this.notify.showSuccess('Level recorded.');
        },
        error: () => this.saving.set(false),
      });
  }

  openSeller(enrolment: Enrolment): void {
    this.sellerChoice.set(enrolment.soldById);
    this.sellerFor.set(enrolment);
    this.loadSellers();
  }

  saveSeller(): void {
    const enrolment = this.sellerFor();
    if (!enrolment || this.saving()) return;
    this.saving.set(true);
    this.ledger.setSeller(enrolment.id, this.sellerChoice()).subscribe({
      next: (d) => {
        this.data.set(d);
        this.saving.set(false);
        this.sellerFor.set(null);
      },
      error: () => this.saving.set(false),
    });
  }

  private loadSellers(): void {
    if (this.sellers().length > 0) return;
    this.ledger.getSellers().subscribe({
      next: (sellers) => this.sellers.set(sellers),
      // The interceptor says so; a level can still be recorded without one.
      error: () => {},
    });
  }

  async reverse(payment: Payment): Promise<void> {
    const reason = await this.confirm.askText({
      header: `Reverse receipt ${payment.receiptNumber}?`,
      message: `${formatEgp(payment.amount)} will stop counting. The payment stays on the record, marked reversed. Record the right payment afterwards if there is one.`,
      acceptLabel: 'Reverse payment',
      danger: true,
      input: { label: 'Why', placeholder: 'e.g. Recorded twice', required: true },
    });
    if (!reason) return;
    this.ledger.reversePayment(payment.id, reason).subscribe((d) => {
      this.data.set(d);
      this.notify.showSuccess(`Receipt ${payment.receiptNumber} reversed.`);
    });
  }

  async cancelEnrolment(enrolment: Enrolment): Promise<void> {
    const reason = await this.confirm.askText({
      header: `Cancel ${enrolment.levelName}?`,
      message:
        'Only for a level recorded by mistake. It stays on the record and owes nothing; anything paid against it becomes credit.',
      acceptLabel: 'Cancel level',
      danger: true,
      input: { label: 'Why', placeholder: 'e.g. Recorded for the wrong child', required: true },
    });
    if (!reason) return;
    this.ledger.cancelEnrolment(enrolment.id, reason).subscribe((d) => this.data.set(d));
  }

  receipt(payment: Payment): void {
    const d = this.data();
    if (!d) return;
    void this.receipts.save(payment, { studentName: d.studentName, studentCode: d.studentCode });
  }

  patchPayment(change: Partial<PaymentForm>): void {
    this.paymentForm.update((f) => ({ ...f, ...change }));
  }

  patchEnrol(change: Partial<EnrolForm>): void {
    this.enrolForm.update((f) => ({ ...f, ...change }));
  }

  private blankPayment(): PaymentForm {
    return { enrolmentId: null, amount: '', paidOn: todayIsoDate(), method: 'Cash', reference: '' };
  }

  private blankEnrol(): EnrolForm {
    return {
      courseLevelId: null,
      groupId: null,
      groupName: null,
      startedOn: todayIsoDate(),
      discount: '',
      discountReason: '',
      isOpeningBalance: false,
      listPrice: '',
      note: '',
      soldById: null,
    };
  }
}
