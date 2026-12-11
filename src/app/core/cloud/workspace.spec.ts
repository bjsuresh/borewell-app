import { TestBed } from '@angular/core/testing';

import { DbService } from '../data/db.service';
import { MemoryStorageAdapter } from '../data/memory-storage.adapter';
import { STORAGE_ADAPTER } from '../data/storage.adapter';

import type { Rec } from './changes';
import { clearStorage, DEMO_KEY, readVersion1Data, resolveWorkspace, SESSION_KEY, WORKSPACE } from './workspace';

const API = 'https://api.test';
const session = { token: 't', user: { id: 'u1', role: 'owner' } };

describe('workspace', () => {
  beforeEach(() => localStorage.clear());
  afterAll(() => localStorage.clear());

  it('stays on the device when no server is set', () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    expect(resolveWorkspace(localStorage, '')).toEqual({ kind: 'device', prefix: 'boretrack.', session: null });
  });

  it('gives each person their own storage, apart from the demo', () => {
    expect(resolveWorkspace(localStorage, API)).toMatchObject({ kind: 'cloud', session: null });
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    expect(resolveWorkspace(localStorage, API)).toMatchObject({
      kind: 'cloud',
      prefix: 'boretrack.cloud.u1.',
      session,
    });
    localStorage.setItem(DEMO_KEY, '1');
    expect(resolveWorkspace(localStorage, API)).toMatchObject({ kind: 'demo', prefix: 'boretrack.demo.' });
  });

  it('ignores a damaged session', () => {
    localStorage.setItem(SESSION_KEY, '{oops');
    expect(resolveWorkspace(localStorage, API).session).toBeNull();
  });

  it('finds version 1 data and leaves it alone when a person signs out', () => {
    expect(readVersion1Data()).toBeNull();
    localStorage.setItem('boretrack.bills', '[{"id":"b1"}]');
    localStorage.setItem('boretrack.settings', '{"billPrefix":"BT"}');
    localStorage.setItem('boretrack.session', '{"phone":"1"}');
    localStorage.setItem('boretrack.pin', '"9999"');
    localStorage.setItem('boretrack.demo.jobs', '[]');
    localStorage.setItem('boretrack.cloud.u1.jobs', '[]');
    clearStorage('boretrack.cloud.u1.');
    expect(readVersion1Data()).toEqual({ bills: [{ id: 'b1' }], settings: { billPrefix: 'BT' } });
  });
});

describe('DbService in a company on the server', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [
        { provide: STORAGE_ADAPTER, useValue: new MemoryStorageAdapter() },
        { provide: WORKSPACE, useValue: { kind: 'cloud', prefix: 'x', session: null } },
      ],
    });
    return TestBed.inject(DbService);
  }

  it('starts empty, without the sample data', () => {
    const db = setup();
    expect(db.bills.all()).toEqual([]);
    expect(db.hasSettings).toBe(false);
  });

  it('sets up a new company with its own name and reports it for sending', () => {
    const db = setup();
    const seen: string[] = [];
    db.onChange = (c, before, after) => seen.push(`${c} ${before.length}→${after.length}`);
    db.startCompany({ name: 'Deep Drillers', owner: 'Asha', phone: '9000000001' });
    expect(seen).toEqual(['settings 0→1', 'accounts 0→1']);
    expect(db.settings().company).toMatchObject({ name: 'Deep Drillers', owner: 'Asha', address: '' });
    expect(db.settings().stepRates.length).toBeGreaterThan(0);
  });

  it('keeps light or dark when settings come from the server', () => {
    const db = setup();
    db.saveSettings({ theme: 'dark' });
    expect(db.hasSettings).toBe(false);
    let told = 0;
    db.onChange = () => told++;
    db.rowsOf('settings')!.applyRemote([{ id: 'settings', theme: 'light', billPrefix: 'XX' } as Rec]);
    expect(db.settings()).toMatchObject({ theme: 'dark', billPrefix: 'XX' });
    db.saveSettings({ theme: 'light' });
    expect(db.settings().theme).toBe('light');
    expect(told).toBe(0);
  });

  it('skips numbers another phone has used', () => {
    const db = setup();
    const bill = (billNo: string) => ({ id: billNo, billNo, createdAt: '1', updatedAt: '1' }) as never;
    db.bills.applyRemote([bill('BT-0001'), bill('BT-0002'), bill('BT-0004')]);
    expect(db.nextBillNo()).toBe('BT-0003');
    expect(db.nextBillNo()).toBe('BT-0005');
  });
});
