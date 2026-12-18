import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Group } from '../../../core/interfaces/Group';
import { NewStudentRow } from '../../../core/interfaces/User';
import { LmsService } from '../../../core/services/lms.service';
import { NotificationService } from '../../../core/services/notification.service';
import { CreateStudentsComponent } from './create-students.component';

const GROUPS = [
  { id: 12, name: 'MA-120' },
  { id: 13, name: 'PY-101' },
] as Group[];

function render(opts: { lockedGroupName?: string | null; defaultGroupId?: number } = {}) {
  const createStudents = vi.fn<(rows: NewStudentRow[]) => unknown>(() =>
    of({ created: [{ id: 1, name: 'Yehia' }], addedToGroups: 0 })
  );
  const notify = { showSuccess: vi.fn(), showWarn: vi.fn(), showError: vi.fn() };

  TestBed.configureTestingModule({
    providers: [
      {
        provide: LmsService,
        useValue: { getGroupOptions: () => of(GROUPS), createStudents },
      },
      { provide: NotificationService, useValue: notify },
    ],
  });

  const fixture = TestBed.createComponent(CreateStudentsComponent);
  fixture.componentRef.setInput('defaultGroupId', opts.defaultGroupId ?? 0);
  fixture.componentRef.setInput('lockedGroupName', opts.lockedGroupName ?? null);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, createStudents, notify };
}

describe('Creating several students at once', () => {
  it('opens with blank rows and nothing to create', () => {
    const { page } = render();

    expect(page.rows().length).toBeGreaterThan(1);
    expect(page.filled()).toHaveLength(0);
    expect(page.canSave()).toBe(false);
  });

  it('counts only the rows that carry a name', () => {
    const { page } = render();
    const [first, second] = page.rows();

    page.patchRow(first.key, { name: 'Yehia Tarek' });
    page.patchRow(second.key, { name: '   ' });

    expect(page.filled()).toHaveLength(1);
    expect(page.canSave()).toBe(true);
  });

  it('sends one request for the whole batch, with the empty fields left out', () => {
    const { page, createStudents } = render();
    const [first, second] = page.rows();

    page.patchRow(first.key, { name: ' Yehia Tarek ', phone: '01001234567', groupId: 12 });
    page.patchRow(second.key, { name: 'Lilly Mohamed' });
    page.save();

    expect(createStudents).toHaveBeenCalledOnce();
    expect(createStudents.mock.calls[0][0]).toEqual([
      { name: 'Yehia Tarek', phone: '01001234567', email: undefined, groupId: 12 },
      { name: 'Lilly Mohamed', phone: undefined, email: undefined, groupId: undefined },
    ]);
  });

  it('starts every row in the group it was opened from', () => {
    const { page } = render({ defaultGroupId: 12, lockedGroupName: 'MA-120' });

    expect(page.rows().every((r) => r.groupId === 12)).toBe(true);

    page.addRow();
    expect(page.rows().at(-1)!.groupId).toBe(12);
  });

  it('puts one group on every row at once', () => {
    const { page } = render();

    page.applyGroupToAll(13);

    expect(page.rows().every((r) => r.groupId === 13)).toBe(true);
  });

  it('does not ask for the group list when the form belongs to one group', () => {
    const getGroupOptions = vi.fn(() => of(GROUPS));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: LmsService, useValue: { getGroupOptions, createStudents: () => of({}) } },
        {
          provide: NotificationService,
          useValue: { showSuccess: vi.fn(), showWarn: vi.fn(), showError: vi.fn() },
        },
      ],
    });
    const fixture = TestBed.createComponent(CreateStudentsComponent);
    fixture.componentRef.setInput('lockedGroupName', 'MA-120');
    fixture.detectChanges();

    expect(getGroupOptions).not.toHaveBeenCalled();
  });

  it('keeps the last row rather than leaving nothing to type in', () => {
    const { page } = render();
    for (const row of [...page.rows()]) page.removeRow(row.key);

    expect(page.rows()).toHaveLength(1);
  });

  it('shows the refusal beside the rows instead of only in a toast', () => {
    const message = 'Nobody was created. Row 2 (Lilly): that email already belongs to somebody.';
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: LmsService,
          useValue: {
            getGroupOptions: () => of(GROUPS),
            createStudents: () => throwError(() => ({ error: { message } })),
          },
        },
        {
          provide: NotificationService,
          useValue: { showSuccess: vi.fn(), showWarn: vi.fn(), showError: vi.fn() },
        },
      ],
    });
    const fixture = TestBed.createComponent(CreateStudentsComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;

    page.patchRow(page.rows()[0].key, { name: 'Yehia' });
    page.save();

    expect(page.refusal()).toBe(message);
    expect(page.saving()).toBe(false);
  });

  it('reports what was created and tells the page to reload', () => {
    const { page, notify } = render();
    const created = vi.fn();
    page.created.subscribe(created);

    page.patchRow(page.rows()[0].key, { name: 'Yehia' });
    page.save();

    expect(notify.showSuccess).toHaveBeenCalledOnce();
    expect(created).toHaveBeenCalledOnce();
  });
});
