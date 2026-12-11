import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

import { formatINR, formatINRCompact } from '../../../core/utils';

export interface ChartSeries {
  name: string;
  /** Categorical slot 1–3 (fixed order; colours live in theme/ui.scss as --viz-1..3). */
  slot: 1 | 2 | 3;
}

export interface ChartGroup {
  label: string;
  values: number[];
}

/**
 * Grouped column chart for money by month. One y-axis, bars ≤ 22px with a 4px
 * rounded top, 2px surface gap between neighbours, legend for identity, hover
 * tooltip per group, and a table view for exact figures.
 */
@Component({
  selector: 'app-bar-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="viz">
      <div class="viz-top">
        <ul class="viz-legend" aria-label="Legend">
          @for (s of series(); track s.name) {
            <li><span class="swatch" [style.background]="'var(--viz-' + s.slot + ')'"></span>{{ s.name }}</li>
          }
        </ul>
        <button
          type="button"
          class="viz-toggle"
          (click)="showTable.set(!showTable())"
          [attr.aria-pressed]="showTable()"
        >
          {{ showTable() ? 'Chart' : 'Table' }}
        </button>
      </div>

      @if (showTable()) {
        <div class="viz-table-wrap">
          <table class="viz-table">
            <thead>
              <tr>
                <th scope="col">{{ categoryLabel() }}</th>
                @for (s of series(); track s.name) {
                  <th scope="col">{{ s.name }}</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (g of groups(); track g.label) {
                <tr>
                  <th scope="row">{{ g.label }}</th>
                  @for (v of g.values; track $index) {
                    <td>{{ full(v) }}</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <div class="viz-plot" (mouseleave)="hover.set(-1)">
          <svg
            [attr.viewBox]="'0 0 ' + W() + ' ' + H"
            [attr.width]="W()"
            [attr.height]="H"
            role="img"
            [attr.aria-label]="ariaLabel()"
          >
            @for (t of ticks(); track t.v) {
              <line class="grid" [attr.x1]="padL" [attr.x2]="W()" [attr.y1]="t.y" [attr.y2]="t.y" />
              <text class="axis" [attr.x]="padL - 6" [attr.y]="t.y + 3" text-anchor="end">{{ compact(t.v) }}</text>
            }
            @for (b of bars(); track b.key) {
              <path
                [attr.d]="b.d"
                [style.fill]="'var(--viz-' + b.slot + ')'"
                [class.dim]="hover() !== -1 && hover() !== b.group"
              />
            }
            @for (g of groupBands(); track g.label; let i = $index) {
              <text class="axis" [attr.x]="g.cx" [attr.y]="H - 4" text-anchor="middle">
                <title>{{ g.label }}</title>
                {{ g.short }}
              </text>
              <rect
                class="hit"
                [attr.x]="g.x"
                y="0"
                [attr.width]="g.w"
                [attr.height]="H"
                (mouseenter)="hover.set(i)"
                (click)="hover.set(i)"
              />
            }
          </svg>
          @if (hover() >= 0 && groups()[hover()]; as g) {
            <div class="viz-tip" [style.left.%]="tipLeft()" role="status">
              <strong>{{ g.label }}</strong>
              @for (s of series(); track s.name; let j = $index) {
                <span
                  ><i class="swatch" [style.background]="'var(--viz-' + s.slot + ')'"></i>{{ s.name }}
                  <b>{{ full(g.values[j]) }}</b></span
                >
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './bar-chart.component.scss',
})
export class BarChartComponent {
  readonly series = input.required<ChartSeries[]>();
  readonly groups = input.required<ChartGroup[]>();
  readonly ariaLabel = input('Bar chart');
  /** Header of the first column in the table view. */
  readonly categoryLabel = input('Month');

  protected readonly showTable = signal(false);
  protected readonly hover = signal(-1);

  /** Drawn at the container's real width so text never stretches. */
  protected readonly W = signal(640);
  protected readonly H = 220;
  protected readonly padL = 48;
  private readonly padB = 22;
  private readonly padT = 8;

  protected readonly full = formatINR;
  protected readonly compact = formatINRCompact;

  private readonly max = computed(() => {
    const m = Math.max(1, ...this.groups().flatMap((g) => g.values));
    const step = niceStep(m / 4);
    return Math.ceil(m / step) * step;
  });

  protected readonly ticks = computed(() => {
    const max = this.max();
    return [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: max * f, y: this.y(max * f) }));
  });

  protected readonly groupBands = computed(() => {
    const n = this.groups().length || 1;
    const w = (this.W() - this.padL) / n;
    return this.groups().map((g, i) => ({
      label: g.label,
      short: fitLabel(g.label, w),
      x: this.padL + i * w,
      w,
      cx: this.padL + i * w + w / 2,
    }));
  });

  protected readonly bars = computed(() => {
    const bands = this.groupBands();
    const k = this.series().length;
    const gap = 2;
    return this.groups().flatMap((g, gi) => {
      const band = bands[gi];
      const barW = Math.min(22, (band.w * 0.7 - gap * (k - 1)) / k);
      const start = band.cx - (barW * k + gap * (k - 1)) / 2;
      return g.values.map((v, si) => {
        const x = start + si * (barW + gap);
        return {
          key: `${gi}-${si}`,
          group: gi,
          slot: this.series()[si]?.slot ?? 1,
          d: roundedTop(x, this.y(v), barW, this.y(0)),
        };
      });
    });
  });

  protected readonly tipLeft = computed(() => {
    const b = this.groupBands()[this.hover()];
    if (!b) return 0;
    return Math.min(60, Math.max(0, (b.cx / this.W()) * 100 - 15));
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const ro = new ResizeObserver(([entry]) => {
        const w = Math.round(entry.contentRect.width);
        if (w > 0) this.W.set(w);
      });
      ro.observe(host);
      destroyRef.onDestroy(() => ro.disconnect());
    });
  }

  private y(v: number): number {
    return this.padT + (1 - v / this.max()) * (this.H - this.padT - this.padB);
  }
}

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

/** Column with a 4px rounded data-end and a square baseline. */
function roundedTop(x: number, top: number, w: number, base: number): string {
  const h = base - top;
  if (h <= 0.5) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
}

/** Axis labels are ~11px text, about 6.5px a character; shorten with "…" to fit the column. */
function fitLabel(label: string, width: number): string {
  const fits = Math.floor((width - 4) / 6.5);
  if (label.length <= fits) return label;
  return fits >= 4 ? label.slice(0, fits - 1).trimEnd() + '…' : '';
}
