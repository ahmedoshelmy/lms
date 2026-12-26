import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DialogModule } from 'primeng/dialog';
import { LevelOffer, LevelOfferChild, Seller } from '../../core/interfaces/Ledger';
import { LedgerService } from '../../core/services/ledger.service';
import { NotificationService } from '../../core/services/notification.service';
import { formatEgp, parseAmount } from '../../core/utils/money.utils';

interface OfferRow {
  child: LevelOfferChild;
  continues: boolean;
  discount: string;
  reason: string;
}

/**
 * After a group moves up: the new level, filled in for each child on the roll
 * who has nothing recorded for it. Says nothing at all when there is nobody to
 * record. An admin decides who carries on, and nothing is charged until then.
 */
@Component({
  selector: 'app-level-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [FormsModule, RouterLink, DialogModule],
  styleUrl: './student-payments.component.scss',
  template: `
    <p-dialog
      closeAriaLabel="Close"
      [header]="offer() ? 'Record ' + offer()!.levelName : ''"
      [visible]="!!offer()"
      (visibleChange)="$event || close()"
      [modal]="true"
      [style]="{ width: 'min(40rem, 95vw)' }"
    >
      @if (offer(); as o) {
        <form class="pay__form" (ngSubmit)="save()">
          <p class="pay__muted">
            {{ o.groupName }} is now on this level: {{ o.sessionCount }} classes at
            {{ o.price === null ? 'no price yet' : egp(o.price) }}. Payment is due
            {{ o.paymentGraceDays }} days after it starts. Untick anyone who is not carrying on.
          </p>
          @if (o.price === null) {
            <p class="pay__error">
              This level has no price. <a routerLink="/payments" (click)="close()">Set one</a> under
              Prices, then record it from each child’s page.
            </p>
          }
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label class="pay__field">
              <span>Starts on</span>
              <input
                type="date"
                name="startedOn"
                class="pay__input"
                [ngModel]="startedOn()"
                (ngModelChange)="startedOn.set($event)"
              />
            </label>
            <label class="pay__field">
              <span>Sold by (optional)</span>
              <select
                name="seller"
                class="pay__input"
                [ngModel]="soldById()"
                (ngModelChange)="soldById.set($event)"
              >
                <option [ngValue]="null">Not set</option>
                @for (s of sellers(); track s.id) {
                  <option [ngValue]="s.id">{{ s.name }}</option>
                }
              </select>
            </label>
          </div>
          <ul class="pay__list">
            @for (row of rows(); track row.child.studentId; let i = $index) {
              <li class="pay__item pay__item--stack">
                <label class="pay__check">
                  <input
                    type="checkbox"
                    [name]="'continues-' + i"
                    [ngModel]="row.continues"
                    (ngModelChange)="patch(i, { continues: $event })"
                  />
                  <span>
                    <strong>{{ row.child.studentName }}</strong>
                    @if (row.child.credit > 0) {
                      · {{ egp(row.child.credit) }} credit
                    }
                  </span>
                </label>
                @if (row.continues) {
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      class="pay__input"
                      inputmode="decimal"
                      placeholder="Discount (EGP)"
                      [name]="'discount-' + i"
                      [attr.aria-label]="'Discount for ' + row.child.studentName"
                      [ngModel]="row.discount"
                      (ngModelChange)="patch(i, { discount: $event })"
                    />
                    <input
                      class="pay__input"
                      maxlength="300"
                      placeholder="Why the discount"
                      [name]="'reason-' + i"
                      [attr.aria-label]="'Why the discount for ' + row.child.studentName"
                      [ngModel]="row.reason"
                      (ngModelChange)="patch(i, { reason: $event })"
                    />
                  </div>
                  @if (row.child.lastDiscount > 0 && !row.discount) {
                    <p class="pay__muted">
                      Last level: {{ egp(row.child.lastDiscount) }} off,
                      {{ row.child.lastDiscountReason }}.
                      <button type="button" class="pay__link" (click)="giveAgain(i)">
                        Give it again<span class="sr-only"> to {{ row.child.studentName }}</span>
                      </button>
                    </p>
                  }
                }
              </li>
            }
          </ul>
          @if (error(); as err) {
            <p class="pay__error">{{ err }}</p>
          }
          <div class="pay__form-actions">
            <button type="button" class="pay__btn" (click)="close()">Not now</button>
            <button
              type="submit"
              class="pay__btn pay__btn--primary"
              [disabled]="!!error() || saving()"
            >
              Record for {{ chosen().length }}
            </button>
          </div>
          <p class="pay__muted">
            Anyone left out stays under Payments → Not recorded while they are in the group.
          </p>
        </form>
      }
    </p-dialog>
  `,
})
export class LevelOfferComponent implements OnInit {
  readonly groupId = input.required<number>();
  readonly closed = output<void>();

  private readonly ledger = inject(LedgerService);
  private readonly notify = inject(NotificationService);

  readonly offer = signal<LevelOffer | null>(null);
  readonly sellers = signal<Seller[]>([]);
  readonly rows = signal<OfferRow[]>([]);
  readonly startedOn = signal('');
  readonly soldById = signal<number | null>(null);
  readonly saving = signal(false);

  protected readonly egp = formatEgp;

  readonly chosen = computed(() => this.rows().filter((r) => r.continues));

  readonly error = computed<string | null>(() => {
    const price = this.offer()?.price ?? null;
    if (price === null) return 'Nothing can be recorded until the level has a price.';
    if (!this.startedOn()) return 'Say when the level starts.';
    if (this.chosen().length === 0) return 'Tick at least one child.';
    for (const { child, discount, reason } of this.chosen()) {
      const amount = parseAmount(discount || '0');
      if (amount === null) return `${child.studentName}: the discount should be an amount.`;
      if (amount > price) return `${child.studentName}: the discount is more than the price.`;
      if (amount > 0 && reason.trim().length < 3) {
        return `${child.studentName}: say why the discount was given.`;
      }
    }
    return null;
  });

  ngOnInit(): void {
    this.ledger.getLevelOffer(this.groupId()).subscribe({
      next: (offer) => {
        if (!offer) {
          this.closed.emit();
          return;
        }
        this.startedOn.set(offer.startsOn);
        this.rows.set(
          offer.children.map((child) => ({ child, continues: true, discount: '', reason: '' }))
        );
        this.offer.set(offer);
        this.ledger.getSellers().subscribe({
          next: (sellers) => this.sellers.set(sellers),
          // The level can be recorded without one.
          error: () => this.sellers.set([]),
        });
      },
      error: () => this.closed.emit(),
    });
  }

  patch(index: number, change: Partial<OfferRow>): void {
    this.rows.update((rows) => rows.map((r, i) => (i === index ? { ...r, ...change } : r)));
  }

  giveAgain(index: number): void {
    const { lastDiscount, lastDiscountReason } = this.rows()[index].child;
    this.patch(index, { discount: String(lastDiscount), reason: lastDiscountReason ?? '' });
  }

  save(): void {
    const offer = this.offer();
    if (!offer || this.error() || this.saving()) return;
    this.saving.set(true);
    this.ledger
      .recordGroupLevel(offer.groupId, {
        courseLevelId: offer.courseLevelId,
        startedOn: this.startedOn(),
        soldById: this.soldById(),
        children: this.chosen().map((r) => ({
          studentId: r.child.studentId,
          discount: parseAmount(r.discount || '0') ?? 0,
          discountReason: r.reason.trim() || null,
        })),
      })
      .subscribe({
        next: ({ recorded }) => {
          this.saving.set(false);
          this.notify.showSuccess(
            `${offer.levelName} recorded for ${recorded === 1 ? '1 child' : `${recorded} children`}.`
          );
          this.close();
        },
        error: () => this.saving.set(false),
      });
  }

  close(): void {
    this.offer.set(null);
    this.closed.emit();
  }
}
