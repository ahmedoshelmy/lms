import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { LmsService } from '../../core/services/lms.service';
import { MonthlyReportPdfService } from '../../core/services/monthly-report-pdf.service';
import { NotificationService } from '../../core/services/notification.service';
import { FamilyReportSummary } from '../../core/interfaces/Family';
import { fromIsoDate } from '../../core/utils/date.utils';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * The child's monthly reports, as the school released them, to read and keep.
 *
 * Only released reports come back, and only this child's: the server answers
 * by the token, never by an id in the address.
 */
@Component({
  selector: 'app-my-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [LoadErrorComponent],
  template: `
    <div class="page">
      <header>
        <h1>My reports</h1>
        <p class="muted">Each month the school writes how it went. Download any of them to keep.</p>
      </header>

      @if (loading()) {
        <p class="muted" role="status">
          <i class="pi pi-spinner pi-spin" aria-hidden="true"></i> Loading your reports…
        </p>
      } @else if (failed()) {
        <app-load-error title="Your reports could not be loaded" (retry)="load()" />
      } @else if (reports().length === 0) {
        <p class="empty">
          No reports yet. When the school sends one, it will be here, and you will get a
          notification.
        </p>
      } @else {
        <ul class="list">
          @for (report of reports(); track report.id) {
            <li class="row">
              <div>
                <strong class="month">{{ monthName(report.month) }}</strong>
                <span class="muted">{{ report.groupName }}</span>
              </div>
              <button
                type="button"
                class="btn"
                [disabled]="saving() !== null"
                (click)="download(report)"
                [attr.aria-label]="'Download PDF of the ' + monthName(report.month) + ' report'"
              >
                <i
                  class="pi"
                  [class.pi-download]="saving() !== report.id"
                  [class.pi-spinner]="saving() === report.id"
                  [class.pi-spin]="saving() === report.id"
                  aria-hidden="true"
                ></i>
                {{ saving() === report.id ? 'Preparing…' : 'Download PDF' }}
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .page {
      max-width: 48rem;
      margin: 0 auto;
      padding: 24px 16px 48px;
    }
    h1 {
      margin: 0;
      font-size: 26px;
      font-weight: 800;
      color: var(--color-text-primary);
    }
    header {
      margin-bottom: 24px;
    }
    .muted {
      margin: 4px 0 0;
      font-size: 14px;
      color: var(--color-text-muted);
    }
    .empty {
      padding: 24px;
      border-radius: 16px;
      border: 1px dashed var(--color-border);
      color: var(--color-text-secondary);
      font-size: 14px;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 12px;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
      border-radius: 16px;
      border: 1px solid var(--color-border);
      background: var(--color-surface);
    }
    .row > div {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .month {
      font-size: 16px;
      color: var(--color-text-primary);
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      border-radius: 12px;
      border: none;
      background: var(--color-primary);
      color: var(--color-primary-content);
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn:disabled {
      opacity: 0.7;
      cursor: not-allowed;
    }
  `,
})
export class MyReportsComponent implements OnInit {
  private readonly lms = inject(LmsService);
  private readonly pdf = inject(MonthlyReportPdfService);
  private readonly notify = inject(NotificationService);

  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly reports = signal<FamilyReportSummary[]>([]);
  /** The report being prepared, if any. */
  readonly saving = signal<number | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.lms.getMyReports().subscribe({
      next: (reports) => {
        this.reports.set(reports);
        this.loading.set(false);
      },
      error: () => {
        this.failed.set(true);
        this.loading.set(false);
      },
    });
  }

  download(report: FamilyReportSummary): void {
    if (this.saving() !== null) return;
    this.saving.set(report.id);
    this.lms.getMyReport(report.id).subscribe({
      next: async (full) => {
        try {
          await this.pdf.save(full);
        } catch {
          this.notify.showWarn('The PDF could not be made. Try again.');
        } finally {
          this.saving.set(null);
        }
      },
      error: () => this.saving.set(null),
    });
  }

  monthName(month: string): string {
    const date = fromIsoDate(month);
    return date ? date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : month;
  }
}
