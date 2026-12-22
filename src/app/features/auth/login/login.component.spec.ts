import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { LoginComponent } from './login.component';

function render(login = vi.fn(), queryParams: Record<string, string> = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { queryParams } } },
      { provide: AuthService, useValue: { login } },
      { provide: NotificationService, useValue: { showSuccess: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(LoginComponent);
  document.body.appendChild(fixture.nativeElement);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, page: fixture.componentInstance };
}

describe('LoginComponent', () => {
  it('ties each field to its error, and puts the focus on the first to fix', async () => {
    const { fixture, el, page } = render();
    await fixture.whenStable();

    page.submit();
    await fixture.whenStable();

    const email = el.querySelector<HTMLInputElement>('#email')!;
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('email-error');
    expect(el.querySelector('#email-error')?.textContent).toContain('student code');
    expect(document.activeElement).toBe(email);
  });

  it("signs a family in with the child's code, as typed", () => {
    const login = vi.fn(() => of({ name: 'Mariam' }));
    const { page } = render(login);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.form.setValue({ email: ' mv-48213 ', password: 'sunflower42' });

    page.submit();

    expect(login).toHaveBeenCalledWith({ email: 'mv-48213', password: 'sunflower42' });
  });

  it('reads out a failed sign-in as it appears', async () => {
    const login = vi.fn(() => throwError(() => ({ error: { message: 'Wrong password.' } })));
    const { fixture, el, page } = render(login);
    page.form.setValue({ email: 'a@example.test', password: 'nope' });

    page.submit();
    await fixture.whenStable();

    const alert = el.querySelector('[role="alert"]');
    expect(alert?.textContent?.trim()).toBe('Wrong password.');
  });

  it('goes back to a page within the app after signing in', async () => {
    const login = vi.fn(() => of({ name: 'Mona' }));
    const { page } = render(login, { returnUrl: '/schedule?week=2' });
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.form.setValue({ email: 'a@example.test', password: 'pw' });

    page.submit();

    expect(go).toHaveBeenCalledWith('/schedule?week=2');
  });

  it('ignores a returnUrl that points away from the app', async () => {
    const login = vi.fn(() => of({ name: 'Mona' }));
    const { page } = render(login, { returnUrl: '//evil.example/login' });
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    page.form.setValue({ email: 'a@example.test', password: 'pw' });

    page.submit();

    expect(go).toHaveBeenCalledWith('/dashboard');
  });

  it('does not blame the password for a rate limit, and shows a lockout in its own words', async () => {
    const limited = vi.fn(() => throwError(() => ({ status: 429, error: null })));
    const { fixture, el, page } = render(limited);
    page.form.setValue({ email: 'a@example.test', password: 'pw' });
    page.submit();
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Too many attempts');
  });

  it("shows the server's lockout message as it is", async () => {
    const locked = vi.fn(() =>
      throwError(() => ({ status: 423, error: { message: 'Locked for 15 minutes.' } }))
    );
    const { fixture, el, page } = render(locked);
    page.form.setValue({ email: 'a@example.test', password: 'pw' });
    page.submit();
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe('Locked for 15 minutes.');
  });
});
