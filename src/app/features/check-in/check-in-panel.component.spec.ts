import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { SessionCheckIn } from '../../core/interfaces/CheckIn';
import { Role } from '../../core/interfaces/Role';
import { AuthService } from '../../core/services/auth.service';
import { LmsService } from '../../core/services/lms.service';
import { LocationResult, LocationService } from '../../core/services/location.service';
import { CheckInClass, CheckInPanelComponent } from './check-in-panel.component';
import { NOT_STARTED } from '../../testing/check-in-test-data';

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const NOW_CLASS: CheckInClass = {
  id: 7,
  startsAt: inMinutes(-2),
  endsAt: inMinutes(88),
  status: 'Scheduled',
  instructorId: 5,
};
const STARTED: SessionCheckIn = {
  ...NOT_STARTED,
  startedAt: new Date().toISOString(),
  startMethod: 'Location',
  startConfirmed: true,
  band: 'OnTime',
};

interface Options {
  role?: Role;
  userId?: number;
  session?: CheckInClass;
  checkIn?: SessionCheckIn;
  location?: LocationResult;
  startAnswer?: SessionCheckIn;
}

function render(o: Options = {}) {
  const startClass = vi.fn(() => of(o.startAnswer ?? STARTED));
  const excuseLateStart = vi.fn(() =>
    of({ ...(o.checkIn ?? NOT_STARTED), excuseReason: 'Traffic accident', excusedByName: 'Nour' })
  );
  const read = vi.fn(
    async (): Promise<LocationResult> =>
      o.location ?? { reading: { latitude: 30.038, longitude: 31.212, accuracyMetres: 12 } }
  );
  TestBed.configureTestingModule({
    providers: [
      {
        provide: LmsService,
        useValue: {
          getCheckIn: () => of(o.checkIn ?? NOT_STARTED),
          startClass,
          endClass: vi.fn(() => of(STARTED)),
          excuseLateStart,
          removeLateExcuse: vi.fn(),
        },
      },
      {
        provide: AuthService,
        useValue: {
          hasRole: (r: Role) => r === (o.role ?? Role.Instructor),
          getUserId: () => o.userId ?? 5,
        },
      },
      { provide: LocationService, useValue: { read } },
    ],
  });
  const fixture = TestBed.createComponent(CheckInPanelComponent);
  fixture.componentRef.setInput('session', o.session ?? NOW_CLASS);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
  };
  return { fixture, el, button, settle, startClass, excuseLateStart, read };
}

describe('CheckInPanelComponent', () => {
  it('starts the class with the phone’s location', async () => {
    const { el, button, settle, startClass } = render();

    button('Start class')!.click();
    await settle();

    expect(startClass).toHaveBeenCalledWith(7, {
      latitude: 30.038,
      longitude: 31.212,
      accuracyMetres: 12,
    });
    expect(el.textContent).toContain('On time');
    expect(el.textContent).toContain('confirmed by location');
    expect(button('End class')).toBeTruthy();
  });

  it('offers the admin’s code when the location is blocked, and starts with it', async () => {
    const unconfirmed: SessionCheckIn = {
      ...STARTED,
      startConfirmed: false,
      note: 'No location was sent.',
    };
    const { el, fixture, button, settle, startClass } = render({
      location: { problem: 'Location is blocked for this site.' },
      startAnswer: unconfirmed,
    });

    button('Start class')!.click();
    await settle();

    expect(startClass).toHaveBeenCalledWith(7, {});
    expect(el.textContent).toContain('Location is blocked for this site.');
    expect(el.textContent).toContain('not confirmed');

    const input = el.querySelector<HTMLInputElement>('#check-in-code')!;
    input.value = '482913';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button('Confirm')!.click();
    await settle();

    expect(startClass).toHaveBeenLastCalledWith(7, { code: '482913' });
  });

  it('starts an online class without asking for a location', async () => {
    const { button, settle, startClass, read } = render({
      checkIn: { ...NOT_STARTED, isOnline: true, place: 'online' },
    });

    button('Start class')!.click();
    await settle();

    expect(read).not.toHaveBeenCalled();
    expect(startClass).toHaveBeenCalledWith(7, {});
  });

  it('keeps Start shut until fifteen minutes before', () => {
    const { el, button } = render({
      session: { ...NOW_CLASS, startsAt: inMinutes(40), endsAt: inMinutes(130) },
    });

    expect(button('Start class')!.disabled).toBe(true);
    expect(el.textContent).toContain('Start opens 15 minutes before the class.');
  });

  it('offers no Start once the class is over', () => {
    const { el, button } = render({
      session: { ...NOW_CLASS, startsAt: inMinutes(-120), endsAt: inMinutes(-30) },
    });

    expect(button('Start class')).toBeUndefined();
    expect(el.textContent).toContain('This class was not started here.');
  });

  it('lets operations excuse a late start, with a reason', async () => {
    const late: SessionCheckIn = { ...STARTED, band: 'Late', minutesLate: 14 };
    const { el, fixture, button, settle, excuseLateStart } = render({
      role: Role.Admin,
      userId: 1,
      checkIn: late,
    });

    expect(el.textContent).toContain('14 min late');
    expect(button('Start class')).toBeUndefined();
    button('Excuse this late start')!.click();
    await settle();
    const input = el.querySelector<HTMLInputElement>('#check-in-excuse')!;
    input.value = 'Traffic accident';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button('Excuse')!.click();
    await settle();

    expect(excuseLateStart).toHaveBeenCalledWith(7, 'Traffic accident');
    expect(el.textContent).toContain('Excused by Nour: Traffic accident');
  });

  it('shows nothing to a student or to another instructor', () => {
    expect(render({ role: Role.Student }).el.textContent?.trim()).toBe('');
    TestBed.resetTestingModule();
    expect(render({ userId: 9 }).el.textContent?.trim()).toBe('');
  });
});
