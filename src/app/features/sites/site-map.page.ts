import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButtons, IonContent, IonHeader, IonIcon, IonMenuButton, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { globeOutline, informationCircleOutline, mapOutline } from 'ionicons/icons';
import type * as Leaflet from 'leaflet';

import { DbService } from '../../core/data/db.service';
import { type ID, type Job, JOB_STAGES, type JobStage, type ServiceType } from '../../core/models';
import { JobService } from '../../core/services/job.service';
import { hasPin, parseISODate } from '../../core/utils';
import { entries, JOB_STAGE, JOB_STAGE_COLOR, JOB_STAGE_TONE, SERVICE_TYPE } from '../../shared/labels';
import { LookupPipe } from '../../shared/pipes/lookup.pipe';

type LeafletNs = typeof Leaflet;
type MapLayer = 'street' | 'satellite';

/** Madanapalle, for a sensible first view when nothing is pinned. */
const HOME: [number, number] = [13.55, 78.5];

@Component({
  selector: 'app-site-map-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IonHeader, IonToolbar, IonButtons, IonMenuButton, IonTitle, IonContent, IonIcon, LookupPipe],
  templateUrl: './site-map.page.html',
  styles: `
    .filters {
      display: grid;
      gap: 10px;
    }
    .filter-line {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .filter-label {
      flex: none;
      width: 52px;
      font-size: 12.5px;
      font-weight: 650;
      color: var(--bt-text-3);
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .hint {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      color: var(--bt-text-3);
    }
    .site {
      all: unset;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 12px 16px;
      border-top: 1px solid var(--bt-border);
      cursor: pointer;
    }
    .site:first-child {
      border-top: 0;
    }
    .site:hover,
    .site.on {
      background: var(--bt-surface-2);
    }
    .site:focus-visible {
      outline: 2px solid var(--ion-color-primary);
      outline-offset: -2px;
    }
    .site .row-main {
      flex: 1;
      min-width: 0;
    }
    .site .row-title,
    .site .row-sub {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .site .row-title {
      font-weight: 600;
    }
    .site .row-sub {
      font-size: 12.5px;
      color: var(--bt-text-3);
    }
    .sites-list {
      max-height: 560px;
      overflow-y: auto;
    }
    .no-pin {
      margin: 0;
      padding: 10px 16px;
      font-size: 13px;
      color: var(--bt-text-3);
      border-top: 1px solid var(--bt-border);
    }
  `,
})
export class SiteMapPage {
  private readonly db = inject(DbService);
  private readonly jobs = inject(JobService);
  private readonly router = inject(Router);

  protected readonly stages = JOB_STAGES.map((s) => ({ key: s, label: JOB_STAGE[s], color: JOB_STAGE_COLOR[s] }));
  protected readonly types = entries(SERVICE_TYPE);
  protected readonly stageLabel = JOB_STAGE;
  protected readonly stageTone = JOB_STAGE_TONE;
  protected readonly stageColor = JOB_STAGE_COLOR;
  protected readonly serviceType = SERVICE_TYPE;

  protected readonly layer = signal<MapLayer>('street');
  protected readonly stage = signal<JobStage | 'all'>('all');
  protected readonly type = signal<ServiceType | 'all'>('all');
  protected readonly focused = signal<ID | null>(null);

  private readonly filtered = computed(() => {
    const st = this.stage();
    const ty = this.type();
    return this.jobs.jobs().filter((j) => (st === 'all' || j.stage === st) && (ty === 'all' || j.serviceType === ty));
  });

  protected readonly pinned = computed(() => this.filtered().filter((j) => hasPin(j)));
  protected readonly unpinned = computed(() => this.filtered().length - this.pinned().length);

  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('mapEl');
  private readonly ready = signal(false);
  private L?: LeafletNs;
  private map?: Leaflet.Map;
  private tiles?: Record<MapLayer, Leaflet.TileLayer>;
  private markerLayer?: Leaflet.LayerGroup;
  private readonly markers = new Map<ID, Leaflet.Marker>();
  private destroyed = false;

  constructor() {
    addIcons({ mapOutline, globeOutline, informationCircleOutline });

    afterNextRender(() => void this.initMap());

    effect(() => {
      const jobs = this.pinned();
      if (this.ready()) this.drawMarkers(jobs);
    });

    effect(() => {
      const layer = this.layer();
      if (!this.ready() || !this.map || !this.tiles) return;
      for (const [key, t] of Object.entries(this.tiles) as [MapLayer, Leaflet.TileLayer][]) {
        if (key === layer) t.addTo(this.map);
        else t.remove();
      }
    });

    const onResize = () => this.map?.invalidateSize();
    window.addEventListener('resize', onResize);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      window.removeEventListener('resize', onResize);
      this.map?.remove();
      this.map = undefined;
    });
  }

  /** Ionic keeps pages alive in the stack; the map must re-measure when shown again. */
  ionViewDidEnter(): void {
    this.map?.invalidateSize();
  }

  protected focus(job: Job): void {
    this.focused.set(job.id);
    if (!this.map || !hasPin(job)) return;
    this.mapEl().nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    this.map.flyTo([job.lat, job.lng], Math.max(this.map.getZoom(), 14), { duration: 0.6 });
    this.markers.get(job.id)?.openPopup();
  }

  private async initMap(): Promise<void> {
    const mod = await import('leaflet');
    // Left the page while Leaflet was still downloading.
    if (this.destroyed) return;
    const L = ((mod as unknown as { default?: LeafletNs }).default ?? mod) as LeafletNs;
    this.L = L;

    const map = L.map(this.mapEl().nativeElement, { zoomControl: true, attributionControl: true });
    map.setView(HOME, 10);
    this.tiles = {
      street: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      }),
      satellite: L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, attribution: 'Tiles © Esri' },
      ),
    };
    this.tiles[this.layer()].addTo(map);
    this.markerLayer = L.layerGroup().addTo(map);
    this.map = map;
    // The panel may still be settling its size on first paint.
    setTimeout(() => map.invalidateSize(), 0);
    this.ready.set(true);
  }

  private drawMarkers(jobs: Job[]): void {
    const L = this.L;
    if (!L || !this.map || !this.markerLayer) return;
    this.markerLayer.clearLayers();
    this.markers.clear();

    const points: [number, number][] = [];
    for (const j of jobs) {
      if (!hasPin(j)) continue;
      const icon = L.divIcon({
        className: '',
        html: `<span class="map-pin" style="--pin:${JOB_STAGE_COLOR[j.stage]}"></span>`,
        iconSize: [18, 18],
        iconAnchor: [9, 18],
        popupAnchor: [0, -16],
      });
      const marker = L.marker([j.lat, j.lng], {
        icon,
        title: `${j.jobNo} · ${this.customerName(j)}`,
        keyboard: true,
      }).bindPopup(() => this.popupFor(j));
      marker.addTo(this.markerLayer);
      this.markers.set(j.id, marker);
      points.push([j.lat, j.lng]);
    }

    if (points.length === 1) this.map.setView(points[0], 14);
    else if (points.length) this.map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 14 });
    else this.map.setView(HOME, 10);
  }

  /** Built from DOM nodes with textContent: names are user data and must not become HTML. */
  private popupFor(j: Job): HTMLElement {
    const root = document.createElement('div');
    const line = (text: string, bold = false) => {
      const el = document.createElement(bold ? 'strong' : 'div');
      el.textContent = text;
      root.append(el);
      if (bold) root.append(document.createElement('br'));
    };
    line(j.jobNo, true);
    line(this.customerName(j));
    line(`${SERVICE_TYPE[j.serviceType]} · ${JOB_STAGE[j.stage]}`);
    if (j.place) line(j.place);
    if (j.scheduledDate) {
      line(
        `Scheduled ${parseISODate(j.scheduledDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
      );
    }
    const a = document.createElement('a');
    a.href = `/jobs/${j.id}`;
    a.textContent = 'Open job';
    a.addEventListener('click', (e) => {
      e.preventDefault();
      void this.router.navigate(['/jobs', j.id]);
    });
    root.append(a);
    return root;
  }

  private customerName(j: Job): string {
    return this.db.parties.get(j.customerId)?.name ?? 'Customer';
  }
}
