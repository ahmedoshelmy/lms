import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LmsService } from '../../core/services/lms.service';
import { MonthlyReportPdfService } from '../../core/services/monthly-report-pdf.service';
import { NotificationService } from '../../core/services/notification.service';
import { MyReportsComponent } from './my-reports.component';

function render(
  getMyReports = vi.fn(() =>
    of([{ id: 4, month: '2026-11-01', groupName: 'PY-104', releasedAt: '2026-12-02T10:00:00Z' }])
  )
) {
  const report = { id: 4, studentName: 'Mariam' };
  const getMyReport = vi.fn(() => of(report));
  const save = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: LmsService, useValue: { getMyReports, getMyReport } },
      { provide: MonthlyReportPdfService, useValue: { save } },
      { provide: NotificationService, useValue: { showWarn: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(MyReportsComponent);
  fixture.detectChanges();
  return {
    fixture,
    el: fixture.nativeElement as HTMLElement,
    page: fixture.componentInstance,
    getMyReport,
    save,
    report,
  };
}

describe('MyReportsComponent', () => {
  it('lists the released reports by month', () => {
    const { el } = render();
    expect(el.textContent).toContain('November 2026');
    expect(el.textContent).toContain('PY-104');
  });

  it('fetches the full report and saves it as a PDF', async () => {
    const { page, getMyReport, save, report } = render();

    page.download(page.reports()[0]);
    await Promise.resolve();

    expect(getMyReport).toHaveBeenCalledWith(4);
    expect(save).toHaveBeenCalledWith(report);
  });

  it('says when there are none yet, rather than showing an empty list', () => {
    const { el } = render(vi.fn(() => of([])));
    expect(el.textContent).toContain('No reports yet');
  });

  it('offers a retry when the list fails, not the empty state', () => {
    const { el } = render(vi.fn(() => throwError(() => ({ status: 500 }))));
    expect(el.querySelector('app-load-error')).not.toBeNull();
    expect(el.textContent).not.toContain('No reports yet');
  });
});
