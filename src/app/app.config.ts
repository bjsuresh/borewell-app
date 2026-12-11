import { type ApplicationConfig, inject, isDevMode } from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  RouteReuseStrategy,
  withComponentInputBinding,
  withPreloading,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { Capacitor } from '@capacitor/core';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { routes } from './app.routes';
import { WORKSPACE } from './core/cloud/workspace';
import { LocalStorageAdapter, STORAGE_ADAPTER } from './core/data/storage.adapter';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular({ mode: 'md' }),
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
    // Each workspace (this device, the demo, each signed-in person) has its own storage.
    { provide: STORAGE_ADAPTER, useFactory: () => new LocalStorageAdapter(inject(WORKSPACE).prefix) },
    // Offline + installable (PWA) in production builds. The Android app carries its files in the APK.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode() && !Capacitor.isNativePlatform(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
