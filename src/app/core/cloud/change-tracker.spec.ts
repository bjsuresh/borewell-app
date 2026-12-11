import { Collection } from '../data/collection';
import { MemoryStorageAdapter } from '../data/memory-storage.adapter';
import type { BaseEntity } from '../models';

import { ChangeTracker, type Rows } from './change-tracker';
import type { Rec, SyncReply } from './changes';

interface Row extends BaseEntity {
  name: string;
  place?: string;
}

const stamp = { createdAt: '2026-12-01', updatedAt: '2026-12-01' };
const answer = (rows: SyncReply['rows'], over: Partial<SyncReply> = {}): SyncReply => ({
  rev: 1,
  reset: false,
  more: false,
  rows,
  renumbered: [],
  rejected: [],
  ...over,
});

function setup(storage = new MemoryStorageAdapter()) {
  const list = new Collection<Row>('parties', storage, (c, before, after) =>
    tracker.track(c, before as unknown as Rec[], after as unknown as Rec[]),
  );
  const tracker = new ChangeTracker(storage, (c) => (c === 'parties' ? (list as unknown as Rows) : undefined));
  tracker.collections = ['parties'];
  return { storage, list, tracker };
}

describe('ChangeTracker', () => {
  it('sends many edits to one record as one change', () => {
    const { list, tracker } = setup();
    list.add({ name: 'A' }, 'p1');
    list.update('p1', { name: 'B' });
    list.update('p1', { place: 'X' });
    expect(tracker.pending()).toBe(1);
    const out = tracker.outgoing(100);
    expect(out.changes).toHaveLength(1);
    expect(out.changes[0]).toMatchObject({ create: true, set: { name: 'B', place: 'X' } });
  });

  it('forgets a record that was added and deleted before it was sent', () => {
    const { list, tracker } = setup();
    list.add({ name: 'A' }, 'p1');
    list.remove('p1');
    expect(tracker.outgoing(100).changes).toEqual([]);
    expect(tracker.pending()).toBe(0);
  });

  it('takes what the server sends without sending it back', () => {
    const { list, tracker } = setup();
    tracker.accept(answer([{ c: 'parties', id: 'p1', data: { name: 'From office', ...stamp } }]), new Map());
    expect(list.get('p1')?.name).toBe('From office');
    expect(tracker.pending()).toBe(0);
    tracker.accept(answer([{ c: 'parties', id: 'p1', data: null }]), new Map());
    expect(list.get('p1')).toBeUndefined();
  });

  it('keeps an edit made while a request was on its way', () => {
    const { list, tracker } = setup();
    list.add({ name: 'A' }, 'p1');
    const out = tracker.outgoing(100);
    list.update('p1', { place: 'Typed meanwhile' });
    tracker.accept(answer([{ c: 'parties', id: 'p1', data: { name: 'A', server: 1, ...stamp } }]), out.sent);
    expect(list.get('p1')).toMatchObject({ name: 'A', place: 'Typed meanwhile', server: 1 });
    expect(tracker.outgoing(100).changes[0].set).toMatchObject({ place: 'Typed meanwhile' });
  });

  it('puts unsent offline work on top of changes from others', () => {
    const { list, tracker } = setup();
    tracker.accept(answer([{ c: 'parties', id: 'p1', data: { name: 'A', place: 'Old', ...stamp } }]), new Map());
    list.update('p1', { name: 'Mine' });
    tracker.accept(answer([{ c: 'parties', id: 'p1', data: { name: 'A', place: 'Theirs', ...stamp } }]), new Map());
    expect(list.get('p1')).toMatchObject({ name: 'Mine', place: 'Theirs' });
    expect(tracker.pending()).toBe(1);
  });

  it('puts back a refused change and drops a refused new record', () => {
    const { list, tracker } = setup();
    tracker.accept(answer([{ c: 'parties', id: 'p1', data: { name: 'A', ...stamp } }]), new Map());
    list.update('p1', { name: 'Not allowed' });
    list.add({ name: 'Nor this' }, 'p2');
    const out = tracker.outgoing(100);
    tracker.accept(
      answer([
        { c: 'parties', id: 'p1', data: { name: 'A', ...stamp } },
        { c: 'parties', id: 'p2', data: null },
      ]),
      out.sent,
    );
    expect(list.all().map((r) => r.name)).toEqual(['A']);
    expect(tracker.pending()).toBe(0);
  });

  it('drops records that are no longer shared, but not unsent work', () => {
    const { list, tracker } = setup();
    tracker.accept(answer(['p1', 'p2'].map((id) => ({ c: 'parties', id, data: { name: id, ...stamp } }))), new Map());
    list.add({ name: 'New here' }, 'p3');
    tracker.accept(answer([], { reset: true }), new Map());
    expect(list.all().map((r) => r.id)).toEqual(['p3']);
  });

  it('remembers unsent work after the app is closed', () => {
    const { storage, list } = setup();
    list.add({ name: 'A' }, 'p1');
    const again = setup(storage);
    expect(again.tracker.pending()).toBe(1);
    expect(again.tracker.outgoing(100).changes[0]).toMatchObject({ id: 'p1', create: true });
  });

  it('sends big imports in parts', () => {
    const { list, tracker } = setup();
    list.replaceAll(Array.from({ length: 250 }, (_, i) => ({ id: `p${i}`, name: `${i}`, ...stamp })));
    const out = tracker.outgoing(100);
    expect(out.changes).toHaveLength(100);
    expect(out.more).toBe(true);
    tracker.accept(answer([]), out.sent);
    expect(tracker.pending()).toBe(150);
  });
});
