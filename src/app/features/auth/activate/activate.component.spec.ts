import { TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { ActivateComponent, LINK_UNUSABLE } from './activate.component';
import { whyPasswordRefused } from './password-rules';

function render(
  fragment: string | null,
  auth: Partial<Record<'checkInvite' | 'activate', ReturnType<typeof vi.fn>>> = {}
) {
  const checkInvite =
    auth.checkInvite ?? vi.fn(() => of({ firstName: 'Mariam', studentCode: 'MV-48213' }));
  const activate = auth.activate ?? vi.fn(() => of({ id: 7, name: 'Mariam' }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
      { provide: AuthService, useValue: { checkInvite, activate } },
    ],
  });
  const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
  const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ActivateComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, page: fixture.componentInstance, checkInvite, activate, replace, go };
}

describe('ActivateComponent', () => {
  it('reads the token from after the #, then takes it off the address', async () => {
    const { fixture, el, checkInvite, replace } = render('abc123');
    await fixture.whenStable();

    expect(checkInvite).toHaveBeenCalledWith('abc123');
    expect(replace).toHaveBeenCalledWith('/activate');
    expect(el.textContent).toContain('MV-48213');
    expect(el.textContent).toContain("Mariam's account");
  });

  it('says plainly when a link has expired or been used', async () => {
    const checkInvite = vi.fn(() => throwError(() => ({ status: 400, error: {} })));
    const { fixture, el } = render('old', { checkInvite });
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(LINK_UNUSABLE);
    expect(el.querySelector('form')).toBeNull();
  });

  it('asks nothing of the server when the link has no token', async () => {
    const { fixture, checkInvite, page } = render(null);
    await fixture.whenStable();

    expect(checkInvite).not.toHaveBeenCalled();
    expect(page.state()).toBe('unusable');
  });

  it('sets the password, then opens the family home', async () => {
    const { fixture, page, activate, go } = render('abc123');
    await fixture.whenStable();
    page.password.set('sunflower42');
    page.confirm.set('sunflower42');

    page.submit();

    expect(activate).toHaveBeenCalledWith('abc123', 'sunflower42');
    expect(go).toHaveBeenCalledWith('/dashboard');
  });

  it('does not send a password the server would refuse', async () => {
    const { fixture, page, activate } = render('abc123');
    await fixture.whenStable();
    page.password.set('pass2word');
    page.confirm.set('pass2word');

    page.submit();

    expect(activate).not.toHaveBeenCalled();
  });
});

describe('password rules', () => {
  it('match the server', () => {
    expect(whyPasswordRefused('short')).toContain('8');
    expect(whyPasswordRefused('PASS2WORD')).toContain('shared');
    expect(whyPasswordRefused('MV-48213', 'MV-48213')).toContain('student code');
    expect(whyPasswordRefused('sunflower42', 'MV-48213')).toBeNull();
  });
});
