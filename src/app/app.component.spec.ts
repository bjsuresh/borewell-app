import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular';

import { AppComponent } from './app.component';
import { MemoryStorageAdapter } from './core/data/memory-storage.adapter';
import { STORAGE_ADAPTER } from './core/data/storage.adapter';

describe('AppComponent', () => {
  it('creates the app and loads demo data on first run', async () => {
    const storage = new MemoryStorageAdapter();
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideRouter([]), provideIonicAngular(), { provide: STORAGE_ADAPTER, useValue: storage }],
    }).compileComponents();

    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
    expect(storage.read<unknown[]>('bills')?.length).toBeGreaterThan(0);
  });
});
