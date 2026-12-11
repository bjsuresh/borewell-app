import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { addMonths, withVisit } from '../src/amc.ts';
import type { RecordData } from '../src/collections.ts';

import { bill, del, Device, employee, type Harness, job, party, put, rowOf, settings, start } from './helpers.ts';

let h: Harness;
before(async () => (h = await start()));
after(() => h.stop());

let n = 0;
let owner: Device;
let second: Device;

/** A fresh company with two devices signed in as its owner. */
beforeEach(async () => {
  const phone = String(9100000000 + ++n);
  owner = new Device(h.app);
  await owner.signUp({ phone });
  second = new Device(h.app);
  await second.signIn(phone, 'deep-bore-600');
});

async function staff(role: 'office' | 'technician', employeeId?: string): Promise<Device> {
  const phone = String(9200000000 + ++n);
  const made = await owner.call('POST', '/api/users', {
    name: `Staff ${role}`,
    phone,
    role,
    employeeId,
    password: 'first-pass-1',
  });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const d = new Device(h.app);
  await d.signIn(phone, 'first-pass-1');
  await d.call('POST', '/api/me/password', { current: 'first-pass-1', next: 'my-own-pass-1' });
  return d;
}

describe('two devices of one company', () => {
  it('see each other’s records, and only what is new', async () => {
    await owner.sync([party('p1'), bill('b1')]);
    const first = await second.sync();
    assert.equal(first.reset, true);
    assert.deepEqual(first.rows.map((r) => r.id).sort(), ['b1', 'p1']);
    assert.equal(rowOf(first, 'bills', 'b1')!.data!['id'], 'b1');

    await owner.sync([put('bills', 'b1', { set: { total: 50000 } })]);
    const next = await second.sync();
    assert.equal(next.reset, false);
    assert.deepEqual(
      next.rows.map((r) => r.id),
      ['b1'],
    );
    assert.equal(next.rows[0]!.data!['total'], 50000);
    assert.equal((await second.sync()).rows.length, 0);
  });

  it('keep both edits when they change different fields', async () => {
    await owner.sync([party('p1', { phone: '1' })]);
    await second.sync();
    await owner.sync([put('parties', 'p1', { set: { phone: '9000012345' } })]);
    const res = await second.sync([put('parties', 'p1', { set: { place: 'Punganur' }, unset: ['notes'] })]);
    const p = rowOf(res, 'parties', 'p1')!.data!;
    assert.equal(p['phone'], '9000012345');
    assert.equal(p['place'], 'Punganur');
  });

  it('keep every timeline entry, once, with the name of who added it', async () => {
    await owner.sync([party('p1'), job('j1')]);
    await second.sync();
    const a = { at: '2026-12-11T06:00:00.000Z', kind: 'note', text: 'Rig left', by: 'Somebody Else' };
    const b = { at: '2026-12-11T05:30:00.000Z', kind: 'note', text: 'Called customer' };
    await owner.sync([put('jobs', 'j1', { push: { history: [a] } })]);
    await second.sync([put('jobs', 'j1', { push: { history: [b] } })]);
    const res = await second.sync([put('jobs', 'j1', { push: { history: [b] } })], 0);
    const history = rowOf(res, 'jobs', 'j1')!.data!['history'] as RecordData[];
    assert.deepEqual(
      history.map((e) => e['text']),
      ['Job created', 'Called customer', 'Rig left'],
    );
    assert.equal(history[2]!['by'], 'Owner One');
  });

  it('merge attendance marked on both phones', async () => {
    const day = (marks: object) => ({
      c: 'attendance',
      id: '2026-12-11',
      op: 'put' as const,
      create: true,
      set: { date: '2026-12-11', marks },
    });
    await owner.sync([day({ e1: 'P' })]);
    await second.sync([day({ e2: 'A' })]);
    const res = await owner.sync([put('attendance', '2026-12-11', { merge: { marks: { e1: 'H', e3: 'P' } } })]);
    assert.deepEqual(rowOf(res, 'attendance', '2026-12-11')!.data!['marks'], { e1: 'H', e2: 'A', e3: 'P' });
  });

  it('never end up with the same bill number twice', async () => {
    await owner.sync([bill('b1', { billNo: 'BT-0041' }), bill('b2', { billNo: 'BT-0042' })]);
    const clash = [
      bill('b3', { billNo: 'BT-0042' }),
      {
        c: 'fuel',
        id: 'f1',
        op: 'put' as const,
        create: true,
        set: {
          date: '2026-12-11',
          vehicleId: 'v',
          source: 'agent',
          litres: 10,
          amount: 900,
          billId: 'b3',
          notes: 'For BT-0042',
        },
      },
    ];
    const res = await second.sync(clash);
    assert.deepEqual(res.renumbered, [{ c: 'bills', id: 'b3', from: 'BT-0042', to: 'BT-0043' }]);
    assert.equal(rowOf(res, 'fuel', 'f1')!.data!['notes'], 'For BT-0043');

    // The answer got lost on the way: the phone sends the same thing again.
    const again = await second.sync(clash, 0);
    assert.equal(rowOf(again, 'bills', 'b3')!.data!['billNo'], 'BT-0043');
    assert.equal(again.rows.filter((r) => r.c === 'bills').length, 3);
  });

  it('give different numbers when both push at the same moment', async () => {
    await Promise.all([owner, second, owner, second].map((d, i) => d.sync([bill(`x${i}`, { billNo: 'BT-0001' })])));
    const res = await owner.sync([], 0);
    const numbers = res.rows.map((r) => r.data!['billNo']).sort();
    assert.deepEqual(numbers, ['BT-0001', 'BT-0002', 'BT-0003', 'BT-0004']);
  });

  it('hear about deletions, and a delete beats an older edit', async () => {
    await owner.sync([party('p1')]);
    await second.sync();
    await owner.sync([del('parties', 'p1')]);
    const res = await second.sync([put('parties', 'p1', { set: { place: 'Late edit' } })]);
    assert.equal(rowOf(res, 'parties', 'p1')!.data, null);
    assert.deepEqual(res.rejected, []);
    // Restoring a backup brings it back.
    const back = await owner.sync([party('p1', { name: 'Back again' })]);
    assert.equal(rowOf(back, 'parties', 'p1')!.data!['name'], 'Back again');
    assert.equal((await second.sync([], 0)).rows.length, 1);
  });

  it('read a long history in pages', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => party(`c${i}`));
    for (let i = 0; i < many.length; i += 1000) await owner.sync(many.slice(i, i + 1000));
    const one = await second.sync([], 0);
    assert.equal(one.more, true);
    assert.equal(one.rows.length, 2000);
    const two = await second.sync();
    assert.equal(two.more, false);
    assert.equal(two.reset, false);
    assert.equal(new Set([...one.rows, ...two.rows].map((r) => r.id)).size, 2500);
  });
});

describe('what the server refuses', () => {
  it('another company’s records', async () => {
    await owner.sync([party('p1', { name: 'Secret customer' })]);
    const other = new Device(h.app);
    await other.signUp({ phone: String(9300000000 + ++n) });
    assert.deepEqual((await other.sync()).rows, []);
    const res = await other.sync([put('parties', 'p1', { set: { name: 'Hacked' } })]);
    assert.equal(res.rejected.length, 1);
    assert.equal(rowOf(await owner.sync([], 0), 'parties', 'p1')!.data!['name'], 'Secret customer');
  });

  it('incomplete records, and puts back what was there', async () => {
    await owner.sync([bill('b1')]);
    const res = await owner.sync([
      put('bills', 'b1', { set: { total: 'lots' } }),
      bill('b2', { date: 'yesterday' }),
      party('ok'),
    ]);
    assert.deepEqual(
      res.rejected.map((r) => r.id),
      ['b1', 'b2'],
    );
    assert.equal(rowOf(res, 'bills', 'b1')!.data!['total'], 45000);
    assert.equal(rowOf(res, 'bills', 'b2')!.data, null);
    assert.ok(rowOf(res, 'parties', 'ok'), 'the good change still goes in');
  });

  it('nothing that only needs tidying: numbers as text, half an emoji, an empty date', async () => {
    const res = await owner.sync([
      party('p1', { name: 'Half \ud83d emoji\u0000', openingBalance: '450' }),
      job('j1', { scheduledDate: '', place: 'A' }),
      bill('b1', { date: '2026-02-31' }),
    ]);
    assert.deepEqual(
      res.rejected.map((r) => r.id),
      ['b1'],
    );
    const p = rowOf(res, 'parties', 'p1')!.data!;
    assert.equal(p['openingBalance'], 450);
    assert.equal(p['name'], 'Half \ufffd emoji');
    await h.pool.query('SELECT * FROM v_jobs');
  });

  it('malformed requests', async () => {
    const bad = [
      { since: -1 },
      { changes: 'x' },
      { changes: [{ c: 'users', id: 'x', op: 'put' }] },
      { changes: [{ c: 'constructor', id: 'x', op: 'put' }] },
      { changes: [{ c: 'bills', id: '../x', op: 'put' }] },
      { changes: [{ c: 'bills', id: 'x', op: 'drop' }] },
      { changes: [{ c: 'settings', id: 'other', op: 'put', set: {} }] },
      { changes: Array.from({ length: 1001 }, () => del('bills', 'x')) },
    ];
    for (const b of bad)
      assert.equal((await owner.call('POST', '/api/sync', b)).status, 400, JSON.stringify(b).slice(0, 80));
  });
});

describe('roles', () => {
  it('office can work in the books but not redirect payments', async () => {
    await owner.sync([settings('settings'), party('p1')]);
    const office = await staff('office');
    const first = await office.sync();
    assert.equal(rowOf(first, 'parties', 'p1')!.data!['openingBalance'], 500);

    const ok = await office.sync([
      bill('b1'),
      put('settings', 'settings', { set: { nextBillNo: 3 }, merge: { docCounters: { 'job:26-27': 4 } } }),
    ]);
    assert.deepEqual(ok.rejected, []);
    const no = await office.sync([put('settings', 'settings', { merge: { company: { upiId: 'mine@upi' } } })]);
    assert.equal(no.rejected.length, 1);
    const company = rowOf(no, 'settings', 'settings')!.data!['company'] as RecordData;
    assert.equal(company['upiId'], 'sai@okaxis');
    assert.equal((await office.sync([del('settings', 'settings')])).rejected.length, 1);
  });

  it('a technician gets only their jobs, without money', async () => {
    await owner.sync([
      settings('settings'),
      employee('e1'),
      employee('e2', { name: 'Suri' }),
      party('p1', { gstin: '37ABCDE1234F1Z5' }),
      party('p2', { name: 'Not theirs' }),
      job('j1', { technicianId: 'e1' }),
      job('j2', { jobNo: 'JOB/26-27/0002', technicianId: 'e2', customerId: 'p2' }),
      bill('b1'),
    ]);
    const tech = await staff('technician', 'e1');
    const res = await tech.sync();
    assert.deepEqual(res.rows.map((r) => `${r.c}/${r.id}`).sort(), [
      'employees/e1',
      'jobs/j1',
      'parties/p1',
      'settings/settings',
    ]);
    const text = JSON.stringify(res.rows);
    for (const secret of ['60000', '18000', '37ABCDE', 'okaxis', '45000', 'stepRates', 'Not theirs']) {
      assert.ok(!text.includes(secret), `${secret} must not reach a technician`);
    }
    assert.ok(text.includes('Gate code 4411'), 'notes for the crew do');
    assert.equal((await tech.sync()).reset, false, 'nothing new: nothing sent');

    // The job goes to someone else: it leaves this phone.
    await owner.sync([put('jobs', 'j1', { set: { technicianId: 'e2' } })]);
    const after = await tech.sync();
    assert.equal(after.reset, true);
    assert.equal(after.rows.filter((r) => r.c === 'jobs' || r.c === 'parties').length, 0);
  });

  it('a technician can report work, and nothing else', async () => {
    await owner.sync([
      employee('e1'),
      party('p1'),
      job('j1', { technicianId: 'e1', amcId: 'a1' }),
      job('j2', { jobNo: 'JOB/26-27/0002', technicianId: 'e2' }),
      {
        c: 'amcContracts',
        id: 'a1',
        op: 'put',
        create: true,
        set: {
          contractNo: 'AMC/26-27/0001',
          customerId: 'p1',
          startDate: '2026-06-11',
          endDate: '2027-06-10',
          frequency: 'quarterly',
          amount: 12000,
          nextVisit: '2026-12-11',
          visits: [],
          cancelled: false,
        },
      },
    ]);
    const tech = await staff('technician', 'e1');
    await tech.sync();

    const refused = await tech.sync([
      put('jobs', 'j1', { set: { estimate: 1 } }),
      put('jobs', 'j1', { set: { stage: 'paid' } }),
      put('jobs', 'j1', { set: { technicianId: 'e2' } }),
      put('jobs', 'j2', { set: { stage: 'completed' } }),
      put('parties', 'p1', { set: { phone: '1' } }),
      job('j9', { jobNo: 'JOB/26-27/0009', technicianId: 'e1' }),
      del('jobs', 'j1'),
      bill('b9'),
    ]);
    assert.equal(refused.rejected.length, 8);

    const done = await tech.sync([
      put('jobs', 'j1', {
        set: {
          stage: 'completed',
          completedOn: '2026-12-11',
          lat: 13.55,
          lng: 78.5,
          drilling: [{ fromFt: 0, toFt: 40, formation: 'Red soil' }],
        },
        push: { history: [{ at: '2026-12-11T09:00:00.000Z', kind: 'stage', text: 'Moved to Completed' }] },
      }),
    ]);
    assert.deepEqual(done.rejected, []);
    assert.equal(rowOf(done, 'jobs', 'j1')!.data!['stage'], 'completed');

    const all = await owner.sync([], 0);
    const j = rowOf(all, 'jobs', 'j1')!.data!;
    assert.equal(j['estimate'], 60000, 'hidden fields survive a technician’s save');
    assert.equal((j['history'] as RecordData[]).at(-1)!['by'], 'Staff technician');
    const amc = rowOf(all, 'amcContracts', 'a1')!.data!;
    assert.deepEqual(amc['visits'], [{ date: '2026-12-11', jobId: 'j1', note: 'JOB/26-27/0001' }]);
    assert.equal(amc['nextVisit'], '2027-03-11');

    // The office bills it; a late change from the phone must not move it back.
    await owner.sync([put('jobs', 'j1', { set: { stage: 'invoiced' } })]);
    const late = await tech.sync([put('jobs', 'j1', { set: { stage: 'in_progress', lat: 13.6 } })]);
    assert.equal(rowOf(late, 'jobs', 'j1')!.data!['stage'], 'invoiced');
    assert.equal(rowOf(late, 'jobs', 'j1')!.data!['lat'], 13.6);
  });
});

describe('AMC dates', () => {
  it('clamps to the end of the month and stops at the end of the contract', () => {
    assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
    assert.equal(addMonths('2026-12-11', 3), '2027-03-11');
    const c = { frequency: 'monthly', nextVisit: '2026-12-01', endDate: '2026-12-31', visits: [] };
    assert.equal(withVisit(c, '2026-12-05', 'j', 'n')!['nextVisit'], undefined);
    assert.equal(withVisit({ ...c, visits: [{ jobId: 'j' }] }, '2026-12-05', 'j', 'n'), null);
  });
});

it('the reporting views can read every record', async () => {
  await owner.sync([party('p1'), bill('b1'), job('j1')]);
  for (const v of ['v_customers', 'v_jobs', 'v_bills', 'v_invoices', 'v_transactions']) {
    await h.pool.query(`SELECT * FROM ${v}`);
  }
  const { rows } = await h.pool.query('SELECT bill_no, total FROM v_bills WHERE company_id = $1', [
    owner.user.companyId,
  ]);
  assert.deepEqual(rows, [{ bill_no: 'BT-0001', total: '45000' }]);
});
