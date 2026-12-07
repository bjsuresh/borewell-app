import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';

import { DbService } from '../data/db.service';
import type { ThemePref } from '../models';

/** Applies the light/dark choice from settings, following the OS when set to "system". */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly db = inject(DbService);
  private readonly doc = inject(DOCUMENT);
  private readonly media = this.doc.defaultView?.matchMedia('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(this.media?.matches ?? false);

  readonly isDark = computed(() => {
    const pref = this.db.settings().theme;
    return pref === 'dark' || (pref === 'system' && this.systemDark());
  });

  constructor() {
    // The OS preference can change while the app is open.
    this.media?.addEventListener('change', (e) => this.systemDark.set(e.matches));

    effect(() => {
      const dark = this.isDark();
      const root = this.doc.documentElement;
      root.classList.toggle('ion-palette-dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
      this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1218' : '#0e5a8a');
    });
  }

  set(theme: ThemePref): void {
    this.db.saveSettings({ theme });
  }
}
