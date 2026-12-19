import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { User } from '../../../core/interfaces/User';
import { StudentPickerComponent } from './student-picker.component';

const STUDENTS = [
  {
    id: 21,
    name: 'Sara Ahmed',
    email: 'sara@example.test',
    groups: [{ groupId: 3, groupName: 'PY-094' }],
  },
  { id: 22, name: 'Omar Ali', email: 'omar@example.test', groups: [] },
  {
    id: 23,
    name: 'Laila Mahmoud',
    email: 'laila@example.test',
    groups: [{ groupId: 4, groupName: 'MA-120' }],
  },
] as unknown as User[];

function render(excludeIds: number[] = []) {
  TestBed.configureTestingModule({});
  const fixture = TestBed.createComponent(StudentPickerComponent);
  fixture.componentRef.setInput('students', STUDENTS);
  fixture.componentRef.setInput('excludeIds', excludeIds);
  fixture.componentRef.setInput('confirmLabel', 'Add to PY-094');
  fixture.detectChanges();

  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, page: fixture.componentInstance };
}

describe('Picking students off the list', () => {
  it('does not offer anyone already in', () => {
    const { page } = render([22]);

    expect(page.candidates().map((s) => s.id)).toEqual([21, 23]);
  });

  it('shows the group each child is already in, and says so when there is none', () => {
    const { el, fixture } = render();
    fixture.detectChanges();

    const chips = [...el.querySelectorAll('.picker__group')].map((c) => c.textContent?.trim());
    expect(chips).toContain('PY-094');
    expect(chips).toContain('MA-120');
    expect(chips).toContain('In no group');
  });

  it('searches the name, the email and the group they are in', () => {
    const { page } = render();

    page.query.set('laila');
    expect(page.candidates().map((s) => s.id)).toEqual([23]);

    page.query.set('omar@example');
    expect(page.candidates().map((s) => s.id)).toEqual([22]);

    // The group is searchable too: it is how two children with one first name
    // are told apart.
    page.query.set('py-094');
    expect(page.candidates().map((s) => s.id)).toEqual([21]);
  });

  it('ticks and unticks', () => {
    const { page } = render();

    page.toggle(STUDENTS[0]);
    page.toggle(STUDENTS[1]);
    expect(page.picked().size).toBe(2);

    page.toggle(STUDENTS[0]);
    expect(page.isPicked(21)).toBe(false);
  });

  it('ticks everyone the search is showing, and no one it is hiding', () => {
    const { page } = render();

    page.query.set('laila');
    page.toggleAllShown();

    expect([...page.picked()]).toEqual([23]);
    expect(page.allShownPicked()).toBe(true);

    page.toggleAllShown();
    expect(page.picked().size).toBe(0);
  });

  it('hands back everyone ticked, once', () => {
    const { page } = render();
    const confirmed = vi.fn();
    page.confirmed.subscribe(confirmed);

    page.toggle(STUDENTS[0]);
    page.toggle(STUDENTS[2]);
    page.confirm();

    expect(confirmed).toHaveBeenCalledOnce();
    expect(confirmed.mock.calls[0][0]).toEqual([21, 23]);
  });

  it('does nothing with nobody ticked, or while a request is in flight', () => {
    const { page, fixture } = render();
    const confirmed = vi.fn();
    page.confirmed.subscribe(confirmed);

    page.confirm();
    expect(confirmed).not.toHaveBeenCalled();

    page.toggle(STUDENTS[0]);
    fixture.componentRef.setInput('busy', true);
    page.confirm();

    expect(confirmed).not.toHaveBeenCalled();
  });

  it('says so rather than showing an empty box when nobody matches', () => {
    const { page, el, fixture } = render();

    page.query.set('nobody by that name');
    fixture.detectChanges();

    expect(page.candidates()).toHaveLength(0);
    expect(el.querySelector('.picker__empty')?.textContent).toContain('No students found');
  });

  it('counts what is ticked on the button, for the page that hosts it', () => {
    const { page, el, fixture } = render();

    page.toggle(STUDENTS[0]);
    fixture.detectChanges();

    expect(el.querySelector('.picker__confirm')?.textContent).toContain('Add to PY-094 (1)');
  });
});

/**
 * The standalone class dialog is saved as a whole, so the picker inside it has
 * no buttons of its own and says who is ticked as it changes. It used to be a
 * plain list of names with no search and no group beside each child.
 */
describe('The picker inside a form', () => {
  function renderInForm() {
    const rendered = render();
    rendered.fixture.componentRef.setInput('actions', false);
    rendered.fixture.detectChanges();
    const changes: number[][] = [];
    rendered.page.pickedChange.subscribe((ids) => changes.push(ids));
    return { ...rendered, changes };
  }

  it('has no Add or Cancel button of its own', () => {
    const { el } = renderInForm();

    expect(el.querySelector('.picker__footer')).toBeNull();
    expect(el.querySelector('.picker__confirm')).toBeNull();
  });

  it('reports every change to who is ticked', () => {
    const { page, changes } = renderInForm();

    page.toggle(STUDENTS[0]);
    page.toggle(STUDENTS[2]);
    page.toggle(STUDENTS[0]);

    expect(changes).toEqual([[21], [21, 23], [23]]);
  });

  it('finds a child by the group they are in', () => {
    const { page, changes } = renderInForm();

    page.query.set('ma-120');
    page.toggleAllShown();

    expect(page.candidates().map((s) => s.id)).toEqual([23]);
    expect(changes.at(-1)).toEqual([23]);
  });
});
