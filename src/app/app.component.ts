import {
  Component,
  inject,
  afterNextRender,
  ChangeDetectionStrategy,
  ViewContainerRef,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/services/theme.service';

import { PwaService } from './core/services/pwa.service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterOutlet],
  template: `<router-outlet></router-outlet>`,
  styles: '',
})
export class AppComponent {
  private readonly themeService = inject(ThemeService);
  private readonly pwa = inject(PwaService);
  private readonly host = inject(ViewContainerRef);

  constructor() {
    // Apply the persisted / OS-preferred theme as early as possible
    afterNextRender(() => {
      this.themeService.applyTheme();


      // Offline and update notices, the install offer, and the service worker.
      this.pwa.start();

      // The notices themselves are not needed for the first paint, so their
      // file follows it rather than being part of the first download. PwaService
      // above already holds the state they show, and the service worker keeps
      // every file of the app, so they still load offline.
      void import('./shared/components/pwa-status/pwa-status.component').then((m) =>
        this.host.createComponent(m.PwaStatusComponent)
      );
    });
  }
}
