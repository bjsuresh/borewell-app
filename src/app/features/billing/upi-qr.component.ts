import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

/** Modules of white space around the code (the QR standard asks for 4), so phone cameras pick it up. */
const QUIET = 4;

/**
 * UPI pay QR for an invoice: one SVG path built from the dark modules (no innerHTML),
 * printed in black on white whatever the theme.
 */
@Component({
  selector: 'app-upi-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (qr(); as q) {
      <div class="qr-box">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          [attr.viewBox]="'0 0 ' + q.box + ' ' + q.box"
          shape-rendering="crispEdges"
          role="img"
          [attr.aria-label]="'UPI payment QR code' + (label() ? ' for ' + label() : '')"
        >
          <rect [attr.width]="q.box" [attr.height]="q.box" fill="#fff" />
          <path [attr.d]="q.d" fill="#000" />
        </svg>
        @if (label()) {
          <small>{{ label() }}</small>
        }
      </div>
    }
  `,
})
export class UpiQrComponent {
  /** `upi://pay?...` link to encode. Nothing renders when empty. */
  readonly link = input.required<string>();
  /** Shown under the code, normally the UPI ID. */
  readonly label = input('');

  protected readonly qr = computed(() => {
    const link = this.link();
    if (!link) return null;
    const { data, size } = encode(link, { ecc: 'M', border: 0 });
    let d = '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[y][x]) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
      }
    }
    return { d, box: size + QUIET * 2 };
  });
}
