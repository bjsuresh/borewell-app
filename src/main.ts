import { bootstrapApplication } from '@angular/platform-browser';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { removeOldServiceWorker } from './app/core/utils/native.util';

void removeOldServiceWorker();
bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
