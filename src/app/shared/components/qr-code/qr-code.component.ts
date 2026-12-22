import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encodeQr, qrPath } from '../../../core/utils/qr-code';

/** A QR code as SVG, with the quiet zone round it that cameras need. */
@Component({
  selector: 'app-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  template: `
    @if (code(); as c) {
      <svg
        role="img"
        [attr.aria-label]="label()"
        [attr.viewBox]="'-4 -4 ' + (c.size + 8) + ' ' + (c.size + 8)"
        shape-rendering="crispEdges"
        class="block w-full h-auto"
      >
        <rect x="-4" y="-4" [attr.width]="c.size + 8" [attr.height]="c.size + 8" class="qr-light" />
        <path [attr.d]="path()" class="qr-dark" />
      </svg>
    }
  `,
  styles: `
    .qr-light {
      fill: var(--color-qr-light);
    }
    .qr-dark {
      fill: var(--color-qr-dark);
    }
  `,
})
export class QrCodeComponent {
  readonly value = input.required<string>();
  readonly label = input('QR code');

  protected readonly code = computed(() => encodeQr(this.value()));
  protected readonly path = computed(() => qrPath(this.code()));
}
