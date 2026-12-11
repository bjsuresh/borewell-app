import { applyChange, buildChange, type Rec, same } from './changes';

describe('changes', () => {
  it('sends only the fields that differ', () => {
    const base = { id: 'b1', total: 100, place: 'A', note: 'x', updatedAt: '1' };
    const now = { ...base, total: 120, note: undefined, updatedAt: '2' };
    expect(buildChange('bills', 'b1', base, now)).toEqual({
      c: 'bills',
      id: 'b1',
      op: 'put',
      set: { total: 120, updatedAt: '2' },
      unset: ['note'],
    });
  });

  it('sends nothing when only the time stamp moved, or nothing is there', () => {
    expect(
      buildChange('bills', 'b', { id: 'b', total: 1, updatedAt: '1' }, { id: 'b', total: 1, updatedAt: '2' }),
    ).toBe(null);
    expect(buildChange('bills', 'b', null, null)).toBe(null);
  });

  it('creates and deletes', () => {
    expect(buildChange('bills', 'b', null, { id: 'b', total: 1, note: undefined })).toEqual({
      c: 'bills',
      id: 'b',
      op: 'put',
      create: true,
      set: { total: 1 },
    });
    expect(buildChange('bills', 'b', { id: 'b' }, null)).toEqual({ c: 'bills', id: 'b', op: 'del' });
  });

  it('sends new timeline entries and attendance marks on their own', () => {
    const a = { at: '1', text: 'a' };
    const b = { at: '2', text: 'b' };
    expect(buildChange('jobs', 'j', { id: 'j', history: [a] }, { id: 'j', history: [a, b] })?.push).toEqual({
      history: [b],
    });
    expect(
      buildChange('attendance', 'd', { id: 'd', marks: { x: 'P', y: 'P' } }, { id: 'd', marks: { x: 'A', z: 'P' } })
        ?.merge,
    ).toEqual({ marks: { x: 'A', y: null, z: 'P' } });
  });

  it('never sends the light or dark choice', () => {
    const base = { id: 'settings', theme: 'light', nextBillNo: 1 };
    expect(buildChange('settings', 'settings', base, { ...base, theme: 'dark' })).toBe(null);
    expect(buildChange('settings', 'settings', null, base)?.set).toEqual({ nextBillNo: 1 });
  });

  it('compares values whatever the key order', () => {
    expect(same({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(same({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
  });

  it('puts a change back on top of a newer record', () => {
    const base: Rec = { id: 'j', stage: 'scheduled', place: 'A', history: [{ at: '1', text: 'a' }] };
    const local: Rec = {
      ...base,
      place: 'B',
      history: [
        { at: '1', text: 'a' },
        { at: '3', text: 'mine' },
      ],
    };
    const newer: Rec = {
      ...base,
      stage: 'completed',
      history: [
        { at: '1', text: 'a' },
        { at: '2', text: 'theirs', by: 'Office' },
      ],
    };
    const merged = applyChange(newer, buildChange('jobs', 'j', base, local)!);
    expect(merged['stage']).toBe('completed');
    expect(merged['place']).toBe('B');
    expect((merged['history'] as Rec[]).map((e) => e['text'])).toEqual(['a', 'theirs', 'mine']);
  });
});
