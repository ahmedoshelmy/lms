import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LmsService } from '../../../core/services/lms.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { NotificationService } from '../../../core/services/notification.service';
import { StudentDetails } from '../../../core/interfaces/StudentDetails';
import { FamilyAccessCardComponent } from './family-access-card.component';

const INVITE = {
  token: 'tok123',
  studentCode: 'MV-48213',
  studentName: 'Mariam Adel',
  phone: '01012345678',
  expiresAt: '2026-12-29T10:00:00Z',
  replacesPassword: false,
};

function render(student: Partial<StudentDetails>, ask = vi.fn(async () => true)) {
  const inviteFamily = vi.fn(() => of(INVITE));
  TestBed.configureTestingModule({
    providers: [
      { provide: LmsService, useValue: { inviteFamily } },
      { provide: ConfirmService, useValue: { ask } },
      { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(FamilyAccessCardComponent);
  fixture.componentRef.setInput('student', {
    id: 7,
    name: 'Mariam Adel',
    createdAt: '2026-01-01',
    groupHistory: [],
    attendanceHistory: [],
    upcomingSessions: [],
    studentCode: 'MV-48213',
    familyAccess: 'NotInvited',
    ...student,
  });
  fixture.detectChanges();
  return {
    fixture,
    el: fixture.nativeElement as HTMLElement,
    page: fixture.componentInstance,
    inviteFamily,
    ask,
  };
}

describe('FamilyAccessCardComponent', () => {
  it('shows the code and that nobody has been invited', () => {
    const { el } = render({});
    expect(el.textContent).toContain('MV-48213');
    expect(el.textContent).toContain('Not invited yet');
    expect(el.querySelector('button')?.textContent).toContain('Invite family');
  });

  it('makes a link and offers it for WhatsApp, with the token after the #', async () => {
    const { fixture, el, page, inviteFamily } = render({});

    await page.invite();
    fixture.detectChanges();

    expect(inviteFamily).toHaveBeenCalledWith(7);
    const link = el.querySelector<HTMLInputElement>('#family-invite-link')!.value;
    expect(link).toMatch(/\/activate#tok123$/);
    const whatsApp = el.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')!;
    expect(whatsApp.href).toContain('wa.me/201012345678');
    expect(decodeURIComponent(whatsApp.href)).toContain('MV-48213');
  });

  it('asks first before giving a family already in the app a new link', async () => {
    const ask = vi.fn(async () => false);
    const { page, inviteFamily } = render({ familyAccess: 'Active' }, ask);

    await page.invite();

    expect(ask).toHaveBeenCalled();
    expect(inviteFamily).not.toHaveBeenCalled();
  });
});
