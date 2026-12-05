import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { WeeklyScheduleComponent } from './weekly-schedule.component';

function session(id: number, instructorId: number, instructorName: string): ScheduleSession {
  return {
    id,
    instructorId,
    instructorName,
    topic: 'Loops',
    courseTitle: 'Python',
    groupName: 'G1',
    startsAt: new Date(2026, 10, 21, 10).toISOString(),
    endsAt: new Date(2026, 10, 21, 11, 30).toISOString(),
    durationMinutes: 90,
    status: 'Scheduled',
  } as ScheduleSession;
}

describe('WeeklyScheduleComponent instructor filter', () => {
  it("shows Ali's classes and not Alia's", () => {
    const fixture = TestBed.createComponent(WeeklyScheduleComponent);
    fixture.componentRef.setInput('sessions', [session(1, 1, 'Ali'), session(2, 2, 'Alia')]);
    fixture.componentRef.setInput('instructorFilter', 'Ali');

    const shown = fixture.componentInstance.filteredSessions().map((s) => s.id);

    expect(shown).toEqual([1]);
  });
});

describe('WeeklyScheduleComponent cards', () => {
  it('are links to the class, which Tab reaches and Enter opens', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(WeeklyScheduleComponent);
    fixture.componentRef.setInput('sessions', [session(5, 1, 'Ali')]);
    fixture.componentRef.setInput('currentWeekStart', new Date(2026, 10, 21));
    fixture.componentRef.setInput('currentDate', new Date(2026, 10, 21));
    await fixture.whenStable();

    const card = (fixture.nativeElement as HTMLElement).querySelector('a[href="/sessions/5"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('G1');
  });
});

/**
 * Calling a class off from the week itself, which is the phone's way in.
 *
 * The button lives inside a card that is a link, so the two things worth
 * pinning down are that it only appears for somebody who may use it, and that
 * pressing it does not also open the class.
 */
describe('cancelling from a mobile card', () => {
  async function render(options: {
    canCancel: boolean;
    status?: string;
  }): Promise<{ fixture: ReturnType<typeof TestBed.createComponent<WeeklyScheduleComponent>> }> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(WeeklyScheduleComponent);
    const one = { ...session(5, 1, 'Ali'), status: options.status ?? 'Scheduled' };
    fixture.componentRef.setInput('sessions', [one]);
    fixture.componentRef.setInput('currentWeekStart', new Date(2026, 10, 21));
    fixture.componentRef.setInput('currentDate', new Date(2026, 10, 21));
    fixture.componentRef.setInput('canCancel', options.canCancel);
    await fixture.whenStable();
    return { fixture };
  }

  function cancelButton(fixture: { nativeElement: unknown }): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(
      'button[title="Cancel this class"]'
    );
  }

  it('is offered to operations', async () => {
    const { fixture } = await render({ canCancel: true });
    expect(cancelButton(fixture)).not.toBeNull();
  });

  it('is not offered to anybody else', async () => {
    const { fixture } = await render({ canCancel: false });
    expect(cancelButton(fixture)).toBeNull();
  });

  it('is not offered for a class already called off', async () => {
    const { fixture } = await render({ canCancel: true, status: 'Cancelled' });
    expect(cancelButton(fixture)).toBeNull();
  });

  it('is not offered for a class that has been taught', async () => {
    const { fixture } = await render({ canCancel: true, status: 'Completed' });
    expect(cancelButton(fixture)).toBeNull();
  });

  it('asks the page to cancel it, and does not open the class as well', async () => {
    const { fixture } = await render({ canCancel: true });

    let asked: number | null = null;
    fixture.componentInstance.cancelRequested.subscribe((s) => (asked = s.id));

    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    cancelButton(fixture)!.dispatchEvent(event);
    await fixture.whenStable();

    expect(asked).toBe(5);
    expect(event.defaultPrevented).toBe(true);
  });
});
