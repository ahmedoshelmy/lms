import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../../core/interfaces/Role';
import { AuthService } from '../../../core/services/auth.service';
import { LmsService } from '../../../core/services/lms.service';
import { CommandPaletteComponent } from './command-palette.component';

describe('CommandPaletteComponent', () => {
  it('fetches students, groups and courses on first open, not at sign-in', () => {
    const lms = {
      getStudents: vi.fn(() => of([{ id: 4, name: 'Sara Ahmed', email: 's@x' }])),
      getGroupOptions: vi.fn(() => of([])),
      getCourses: vi.fn(() => of([])),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        {
          provide: AuthService,
          useValue: { canAccess: () => true, currentRole: () => Role.Admin },
        },
      ],
    });
    const fixture = TestBed.createComponent(CommandPaletteComponent);
    fixture.detectChanges();
    const palette = fixture.componentInstance;

    // The pages are there at once, without asking the server for anything.
    expect(palette.allItems().some((i) => i.category === 'Navigation')).toBe(true);
    expect(lms.getStudents).not.toHaveBeenCalled();
    expect(lms.getGroupOptions).not.toHaveBeenCalled();
    expect(lms.getCourses).not.toHaveBeenCalled();

    palette.open();
    palette.close();
    palette.open();

    // Once, however often it is opened.
    expect(lms.getStudents).toHaveBeenCalledTimes(1);
    expect(lms.getGroupOptions).toHaveBeenCalledTimes(1);
    expect(lms.getCourses).toHaveBeenCalledTimes(1);
    expect(palette.allItems().some((i) => i.label === 'Sara Ahmed')).toBe(true);
  });
});

describe('CommandPaletteComponent finding a renamed group', () => {
  it('finds a group by a name it used to have, and says so', () => {
    const lms = {
      getStudents: vi.fn(() => of([])),
      getGroupOptions: vi.fn(() =>
        of([
          { id: 9, name: 'PB-040', status: 'Running', formerNames: ['WD-095'] },
          { id: 10, name: 'PY-098', status: 'Running', formerNames: [] },
        ])
      ),
      getCourses: vi.fn(() => of([])),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LmsService, useValue: lms },
        {
          provide: AuthService,
          useValue: { canAccess: () => true, currentRole: () => Role.Admin },
        },
      ],
    });
    const palette = TestBed.createComponent(CommandPaletteComponent).componentInstance;
    palette.open();

    palette.searchQuery.set('wd-095');

    const found = palette.filteredItems();
    expect(found.map((i) => i.label)).toEqual(['PB-040']);
    expect(found[0].detail).toBe('Status: Running · formerly WD-095');
  });
});
