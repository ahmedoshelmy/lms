import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AppComponent } from './app.component';
import { PwaService } from './core/services/pwa.service';
import { ThemeService } from './core/services/theme.service';

describe('AppComponent', () => {
  it('adds the offline notice after the first paint, and it still says when the connection goes', async () => {
    const online = signal(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: PwaService,
          useValue: {
            start: vi.fn(),
            online,
            needsReload: () => false,
            updateReady: () => false,
            reload: vi.fn(),
            later: vi.fn(),
          },
        },
        { provide: ThemeService, useValue: { applyTheme: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    await vi.waitFor(() => expect(document.querySelector('app-pwa-status')).not.toBeNull());

    online.set(false);
    await fixture.whenStable();
    expect(document.querySelector('app-pwa-status')?.textContent).toContain("You're offline");
  });
});
