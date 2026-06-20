/**
 * Thin Stripe wrapper. The `stripe` SDK is lazy-loaded so the rest of the app (and the tests)
 * run without it installed; only the two functions that talk to Stripe pull it in.
 */

/**
 * Build the Checkout Session args. Pure + exported so tests can assert the amount and metadata
 * without the SDK or network. The deposit amount is set HERE (server-side) — never from the client.
 */
export function checkoutArgs({ bookingId, callSid, service, amountCents, currency = 'usd', appUrl }) {
  return {
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency,
        unit_amount: amountCents,
        product_data: { name: `Deposit — ${service || 'appointment'}` },
      },
    }],
    client_reference_id: bookingId,
    metadata: { booking_id: bookingId, call_sid: callSid || '' },
    success_url: `${appUrl}/b/${bookingId}?paid=1`,
    cancel_url: `${appUrl}/b/${bookingId}`,
  };
}

function client() {
  return import('stripe').then(m => new m.default(process.env.STRIPE_SECRET_KEY || ''));
}

/** Create a Checkout Session; returns { url, id }. */
export async function createCheckout(opts) {
  const stripe = await client();
  const s = await stripe.checkout.sessions.create(checkoutArgs(opts));
  return { url: s.url, id: s.id };
}

/** Verify + parse a Stripe webhook. Throws on bad signature. */
export async function verifyEvent(rawBody, signature, secret) {
  const stripe = await client();
  return stripe.webhooks.constructEvent(rawBody, signature, secret);
}
