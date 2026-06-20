import fs from 'node:fs';

/** Bookings repository (JSON file). DATA_FILE-aware for tests / a persistent disk. */
const file = () => process.env.DATA_FILE || new URL('../data.json', import.meta.url);
const empty = () => ({ bookings: [] });
const read = () => { try { return { ...empty(), ...JSON.parse(fs.readFileSync(file())) }; } catch { return empty(); } };
const write = (d) => fs.writeFileSync(file(), JSON.stringify(d, null, 2));

const newId = () => 'bk_' + Math.random().toString(36).slice(2, 10);

/**
 * Create a pending booking, idempotent on call_sid (a re-delivered KwickPhone webhook returns the
 * existing booking instead of creating a duplicate). Returns the booking.
 */
export function createBooking({ call_sid, caller, name, service, when, party_size, deposit_cents }) {
  const db = read();
  const existing = call_sid && db.bookings.find(b => b.call_sid === call_sid);
  if (existing) return existing;
  const b = {
    id: newId(), call_sid: call_sid || '', caller: caller || '', name, service, when,
    party_size: party_size || 1, deposit_cents, status: 'pending',
    checkout_url: '', session_id: '', created_at: new Date().toISOString(), paid_at: '',
  };
  db.bookings.unshift(b);
  write(db);
  return b;
}

export function attachCheckout(id, url, sessionId) {
  const db = read();
  const b = db.bookings.find(x => x.id === id);
  if (b) { b.checkout_url = url; b.session_id = sessionId; write(db); }
  return b;
}

/** Mark paid — idempotent, so a re-delivered Stripe event is harmless. Returns the booking or null. */
export function markPaid(id) {
  const db = read();
  const b = db.bookings.find(x => x.id === id);
  if (b && b.status !== 'paid') { b.status = 'paid'; b.paid_at = new Date().toISOString(); write(db); }
  return b || null;
}

export const get = (id) => read().bookings.find(b => b.id === id) || null;
export const all = () => read();
