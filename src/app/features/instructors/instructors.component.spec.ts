import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { LmsService } from '../../core/services/lms.service';
import { NotificationService } from '../../core/services/notification.service';
import { InstructorsComponent } from './instructors.component';

describe("InstructorsComponent when the week's teaching load fails", () => {
  it('says so and offers to try again, instead of leaving the section off', () => {
    const getInstructorWorkload = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          // Every other read answers with nothing.
          useValue: new Proxy(
            { getInstructorWorkload, getRegisterCompliance: () => of(null) },
            {
              get: (target, key) =>
                (target as Record<string | symbol, unknown>)[key] ?? (() => of([])),
            }
          ),
        },
        { provide: NotificationService, useValue: { showSuccess: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(InstructorsComponent);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;

    expect(page.textContent).toContain("This week's teaching load could not be loaded");

    page.querySelector<HTMLButtonElement>('.load-error__retry')!.click();
    expect(getInstructorWorkload).toHaveBeenCalledTimes(2);
  });
});

describe('InstructorsComponent adding an instructor', () => {
  it('asks for a password of at least eight characters before sending anything', () => {
    const createUser = vi.fn(() => of({}));
    const showWarn = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: LmsService,
          useValue: new Proxy(
            { createUser },
            {
              get: (target, key) =>
                (target as Record<string | symbol, unknown>)[key] ?? (() => of([])),
            }
          ),
        },
        { provide: NotificationService, useValue: { showSuccess: vi.fn(), showWarn } },
      ],
    });
    const page = TestBed.createComponent(InstructorsComponent).componentInstance;
    page.formName.set('New Teacher');
    page.formEmail.set('new@example.test');

    page.formPassword.set('short');
    page.saveInstructor();
    expect(showWarn).toHaveBeenCalledWith('Use at least 8 characters for the password.');
    expect(createUser).not.toHaveBeenCalled();

    page.formPassword.set('kite-lamp-42');
    page.saveInstructor();
    expect(createUser).toHaveBeenCalledTimes(1);
  });
});
