import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { ScheduleSession } from '../../../core/interfaces/ScheduleSession';
import { WeeklyScheduleComponent, timelineHours } from './weekly-schedule.component';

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

/**
 * A paused group's classes are cancelled on the server too, so a term's pause
 * used to lay a red "Cancelled" on every week of the schedule.
 */
describe('a class whose group is on hold', () => {
  function card(status: string, groupStatus?: string) {
    const fixture = TestBed.createComponent(WeeklyScheduleComponent);
    const s = { ...session(9, 1, 'Ali'), status, groupStatus } as ScheduleSession;
    return fixture.componentInstance['getAttendanceBadge'](s);
  }

  it('reads as on hold rather than cancelled', () => {
    const badge = card('Cancelled', 'Stopped');

    expect(badge.short).toBe('On hold');
    expect(badge.label).toBe('Group on hold');
    expect(badge.icon).toBe('pi-pause-circle');
    // Muted: nothing went wrong on this particular day.
    expect(badge.css).not.toContain('error');
  });

  it('still reads as cancelled when the group is running', () => {
    expect(card('Cancelled', 'Running').short).toBe('Cancelled');
  });

  it('leaves the accent colour off the alarm palette', () => {
    const fixture = TestBed.createComponent(WeeklyScheduleComponent);
    const held = { ...session(9, 1, 'Ali'), status: 'Cancelled', groupStatus: 'Stopped' };
    const called = { ...session(9, 1, 'Ali'), status: 'Cancelled', groupStatus: 'Running' };

    expect(fixture.componentInstance.getLeftAccentColor(held as ScheduleSession)).toBe(
      'var(--color-disabled)'
    );
    expect(fixture.componentInstance.getLeftAccentColor(called as ScheduleSession)).toBe(
      'var(--color-error)'
    );
  });
});

describe('the timeline hours', () => {
  const at = (hour: number) => ({ startsAt: new Date(2026, 10, 21, hour, 30).toISOString() });

  it('run from 07:00 to 22:00 on a normal day', () => {
    const hours = timelineHours([at(10), at(16)]);

    expect(hours[0]).toBe(7);
    expect(hours[hours.length - 1]).toBe(22);
  });

  it('take in a class that starts at nine in the evening', () => {
    expect(timelineHours([at(21)])).toContain(21);
  });

  it('stretch to take in a class before seven or after ten', () => {
    const hours = timelineHours([at(6), at(23)]);

    expect(hours[0]).toBe(6);
    expect(hours[hours.length - 1]).toBe(23);
  });
});
