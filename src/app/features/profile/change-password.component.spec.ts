import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { ChangePasswordComponent } from './change-password.component';

function render(changePassword = vi.fn(() => of({ id: 7 }))) {
  const showSuccess = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AuthService,
        useValue: {
          changePassword,
          currentUser: signal({ id: 7, name: 'Mariam', role: 'Student', studentCode: 'MV-48213' }),
        },
      },
      { provide: NotificationService, useValue: { showSuccess } },
    ],
  });
  const fixture = TestBed.createComponent(ChangePasswordComponent);
  fixture.detectChanges();
  return {
    fixture,
    page: fixture.componentInstance,
    el: fixture.nativeElement as HTMLElement,
    changePassword,
    showSuccess,
  };
}

describe('ChangePasswordComponent', () => {
  it('sends the change to the server and says so only once it is done', () => {
    const { page, changePassword, showSuccess } = render();
    page.current.set('old-password');
    page.next.set('sunflower42');
    page.confirm.set('sunflower42');

    page.submit();

    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'old-password',
      newPassword: 'sunflower42',
      confirmNewPassword: 'sunflower42',
    });
    expect(showSuccess).toHaveBeenCalledWith('Password changed.');
    expect(page.next()).toBe('');
  });

  it("shows the server's refusal and does not claim success", async () => {
    const changePassword = vi.fn(() =>
      throwError(() => ({ status: 400, error: { message: 'Current password is incorrect.' } }))
    );
    const { fixture, page, el, showSuccess } = render(changePassword);
    page.current.set('wrong');
    page.next.set('sunflower42');
    page.confirm.set('sunflower42');

    page.submit();
    await fixture.whenStable();

    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Current password is incorrect.'
    );
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('refuses the student code as a password before asking the server', () => {
    const { page, changePassword } = render();
    page.current.set('old-password');
    page.next.set('MV-48213');
    page.confirm.set('MV-48213');

    page.submit();

    expect(changePassword).not.toHaveBeenCalled();
    expect(page.nextProblem()).toContain('student code');
  });
});
