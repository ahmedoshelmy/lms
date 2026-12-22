import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LedgerOverview, PriceListRow } from '../../core/interfaces/Ledger';
import { LedgerService } from '../../core/services/ledger.service';
import { NotificationService } from '../../core/services/notification.service';
import { displayDate, todayIsoDate } from '../../core/utils/date.utils';
import { formatEgp, parseAmount } from '../../core/utils/money.utils';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

type Tab = 'overdue' | 'missing' | 'prices' | 'settings';

/**
 * Money, for admins: who is behind, who is on a level with nothing recorded,
 * the price list, and how long a family has to pay. Each child's own payments
 * are on their page.
 */
@Component({
  selector: 'app-payments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, RouterLink, LoadErrorComponent],
  templateUrl: './payments.component.html',
  styleUrl: './student-payments.component.scss',
})
export class PaymentsComponent implements OnInit {
  private readonly ledger = inject(LedgerService);
  private readonly notify = inject(NotificationService);

  readonly tab = signal<Tab>('overdue');
  readonly overview = signal<LedgerOverview | null>(null);
  readonly overviewFailed = signal(false);
  readonly prices = signal<PriceListRow[] | null>(null);
  readonly pricesFailed = signal(false);
  readonly grace = signal<number | null>(null);
  readonly graceInput = signal('');
  readonly saving = signal(false);

  /** The row whose price is being set, and what has been typed. */
  readonly editing = signal<number | null>(null);
  readonly priceInput = signal('');
  readonly fromInput = signal(todayIsoDate());

  protected readonly egp = formatEgp;
  protected readonly day = (iso: string) =>
    displayDate(`${iso.slice(0, 10)}T12:00:00`, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  readonly priceError = computed(() => {
    const amount = parseAmount(this.priceInput());
    if (amount === null) return 'Type the price in pounds.';
    if (!this.fromInput()) return 'Say from when.';
    return null;
  });

  readonly graceError = computed(() => {
    const n = Number(this.graceInput());
    return Number.isInteger(n) && n >= 0 && n <= 90 ? null : 'Between 0 and 90 days.';
  });

  ngOnInit(): void {
    this.loadOverview();
  }

  show(tab: Tab): void {
    this.tab.set(tab);
    if ((tab === 'overdue' || tab === 'missing') && !this.overview()) this.loadOverview();
    if (tab === 'prices' && !this.prices()) this.loadPrices();
    if (tab === 'settings' && this.grace() === null) this.loadSettings();
  }

  loadOverview(): void {
    this.overviewFailed.set(false);
    this.ledger.getOverview().subscribe({
      next: (o) => this.overview.set(o),
      error: () => this.overviewFailed.set(true),
    });
  }

  loadPrices(): void {
    this.pricesFailed.set(false);
    this.ledger.getPrices().subscribe({
      next: (p) => this.prices.set(p),
      error: () => this.pricesFailed.set(true),
    });
  }

  loadSettings(): void {
    this.ledger.getSettings().subscribe((s) => {
      this.grace.set(s.paymentGraceDays);
      this.graceInput.set(String(s.paymentGraceDays));
    });
  }

  editPrice(row: PriceListRow): void {
    this.editing.set(row.courseLevelId);
    this.priceInput.set(row.price !== null ? String(row.price) : '');
    this.fromInput.set(todayIsoDate());
  }

  savePrice(row: PriceListRow): void {
    if (this.priceError() || this.saving()) return;
    this.saving.set(true);
    this.ledger
      .setPrice({
        courseLevelId: row.courseLevelId,
        amount: parseAmount(this.priceInput())!,
        effectiveFrom: this.fromInput(),
      })
      .subscribe({
        next: (updated) => {
          this.prices.update((rows) =>
            (rows ?? []).map((r) => (r.courseLevelId === updated.courseLevelId ? updated : r))
          );
          this.editing.set(null);
          this.saving.set(false);
          this.notify.showSuccess('Price saved. Levels already sold keep their price.');
        },
        error: () => this.saving.set(false),
      });
  }

  saveGrace(): void {
    if (this.graceError() || this.saving()) return;
    this.saving.set(true);
    this.ledger.saveSettings({ paymentGraceDays: Number(this.graceInput()) }).subscribe({
      next: (s) => {
        this.grace.set(s.paymentGraceDays);
        this.saving.set(false);
        this.notify.showSuccess('Saved. It applies to levels recorded from now on.');
      },
      error: () => this.saving.set(false),
    });
  }
}
