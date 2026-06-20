import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const TMP = path.join(os.tmpdir(), `booking-store-${process.pid}.json`);
process.env.DATA_FILE = TMP;
const store = await import('../lib/store.js');
test.after(() => { try { fs.unlinkSync(TMP); } catch {} });

test('createBooking is idempotent on call_sid', () => {
  const a = store.createBooking({ call_sid: 'CA1', name: 'Ann', service: 'haircut', deposit_cents: 2000 });
  const b = store.createBooking({ call_sid: 'CA1', name: 'Ann', service: 'haircut', deposit_cents: 2000 });
  assert.equal(a.id, b.id);                              // re-delivered webhook → same booking
  assert.equal(store.all().bookings.length, 1);
  assert.equal(a.status, 'pending');
});

test('attachCheckout stores the pay URL', () => {
  const bk = store.createBooking({ call_sid: 'CA2', name: 'Bo', service: 'consult', deposit_cents: 2000 });
  store.attachCheckout(bk.id, 'https://pay/x', 'cs_123');
  assert.equal(store.get(bk.id).checkout_url, 'https://pay/x');
  assert.equal(store.get(bk.id).session_id, 'cs_123');
});

test('markPaid is idempotent', () => {
  const bk = store.createBooking({ call_sid: 'CA3', name: 'Cy', service: 'lesson', deposit_cents: 2000 });
  assert.equal(store.markPaid(bk.id).status, 'paid');
  store.markPaid(bk.id);                                  // re-delivered Stripe event → harmless
  assert.equal(store.get(bk.id).status, 'paid');
});
