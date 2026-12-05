import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { OperationsRotaComponent } from './operations-rota.component';
import { OperationsService } from '../../../core/services/operations.service';
import { NotificationService } from '../../../core/services/notification.service';

const ROTA = [
  { userId: 1, name: 'B. Sayed Hassan', days: ['Saturday'] },
  { userId: 2, name: 'Jana Ahmad', days: ['Sunday', 'Wednesday', 'Thursday'] },
];

async function render() {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: OperationsService,
        useValue: { getRota: () => of({ admins: ROTA }), saveRota: vi.fn() },
      },
      { provide: NotificationService, useValue: { showSuccess: vi.fn(), showError: vi.fn() } },
    ],
  });

  const fixture = TestBed.createComponent(OperationsRotaComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

/**
 * The grid's columns.
 *
 * A table whose head and body disagree about how wide a column is puts every
 * tick under the wrong day, which is how this page shipped. Nothing in jsdom
 * measures a layout, so what is pinned here is the thing the layout is built
 * from: one cell per day in both rows, and the width carried by the header
 * cell itself rather than by markup that may not survive the compiler.
 */
describe('the rota grid', () => {
  it('gives the head and every body row the same number of cells', async () => {
    const fixture = await render();
    const table = (fixture.nativeElement as HTMLElement).querySelector('table.grid')!;

    const head = table.querySelectorAll('thead tr > *').length;
    const bodyRows = [...table.querySelectorAll('tbody tr')].map((r) => r.children.length);

    expect(head).toBe(8);
    expect(bodyRows).toEqual([8, 8]);
  });

  it('carries the first column width on the cells, not on a colgroup', async () => {
    const fixture = await render();
    const table = (fixture.nativeElement as HTMLElement).querySelector('table.grid')!;

    // Only four properties apply to a <col>, and a column defined both there
    // and on the cells is a column that can disagree with itself. The width
    // lives in one place: the header's name cell, which is what
    // `table-layout: fixed` reads.
    expect(table.querySelector('colgroup')).toBeNull();
    expect(table.querySelector('thead th.grid__who')).not.toBeNull();
  });

  it('names the admins down the first column', async () => {
    const fixture = await render();
    const names = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody th.grid__who'),
    ].map((th) => th.textContent?.trim());

    expect(names).toEqual(['B. Sayed Hassan', 'Jana Ahmad']);
  });
});
