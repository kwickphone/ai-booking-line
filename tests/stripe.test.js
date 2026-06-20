import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutArgs } from '../lib/stripe.js';

// Pure builder — no SDK, no network. Proves the deposit amount is server-set and the call is
// reconcilable via metadata.

test('checkout args set the server-side amount, currency, and reconciliation metadata', () => {
  const a = checkoutArgs({ bookingId: 'bk_1', callSid: 'CA1', service: 'haircut', amountCents: 2000, currency: 'usd', appUrl: 'https://x.app' });
  assert.equal(a.mode, 'payment');
  assert.equal(a.line_items[0].price_data.unit_amount, 2000);     // amount comes from the server, not the client
  assert.equal(a.line_items[0].price_data.currency, 'usd');
  assert.match(a.line_items[0].price_data.product_data.name, /haircut/i);
  assert.equal(a.metadata.booking_id, 'bk_1');                    // ties the payment back to the booking
  assert.equal(a.metadata.call_sid, 'CA1');                       // ...and to the originating call
  assert.equal(a.client_reference_id, 'bk_1');
  assert.equal(a.success_url, 'https://x.app/b/bk_1?paid=1');
  assert.equal(a.cancel_url, 'https://x.app/b/bk_1');
});
