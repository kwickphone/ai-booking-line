import 'dotenv/config';
import express from 'express';
import nodemailer from 'nodemailer';
import { verifyWebhook } from './lib/verify.js';
import { getTranscript, getRecording, transcriptToText } from './lib/kp.js';
import { extract } from './lib/extract.js';
import { createCheckout, verifyEvent } from './lib/stripe.js';
import * as store from './lib/store.js';

const app = express();
const PORT = process.env.PORT || 3000;
const APP_URL = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
const BUSINESS = process.env.BUSINESS_NAME || 'Our Studio';
const DEPOSIT = parseInt(process.env.DEPOSIT_CENTS || '2000', 10);
const CURRENCY = process.env.CURRENCY || 'usd';
const KP_SECRET = process.env.KP_WEBHOOK_SECRET || '';
const STRIPE_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';

// --- 1) KwickPhone webhook: call → booking → Stripe pay-link ---
app.post('/webhooks/kp', express.raw({ type: '*/*' }), async (req, res) => {
  if (!verifyWebhook(req.body, req.get('X-KwickPhone-Signature'), req.get('X-KwickPhone-Timestamp'), KP_SECRET)) {
    return res.status(401).json({ error: 'bad signature' });
  }
  res.sendStatus(200); // ack fast; work async
  try {
    const event = JSON.parse(req.body.toString('utf8'));
    const call = event.call || {};
    let text = call.outcome || '';
    if (call.has_transcript) {
      try { text = transcriptToText(await getTranscript(call.call_sid)); } catch (e) { console.error('transcript:', e.message); }
    }
    const d = await extract(text, { business: BUSINESS });
    const booking = store.createBooking({
      call_sid: call.call_sid, caller: call.caller, name: d.name, service: d.service,
      when: d.when, party_size: d.party_size, deposit_cents: DEPOSIT,
    });
    if (!booking.checkout_url) {                       // create the pay-link once
      const { url, id } = await createCheckout({
        bookingId: booking.id, callSid: call.call_sid, service: booking.service,
        amountCents: DEPOSIT, currency: CURRENCY, appUrl: APP_URL,
      });
      store.attachCheckout(booking.id, url, id);
      await emailLink(booking, url).catch(e => console.error('email:', e.message));
    }
    console.log(`booking ${booking.id} (${booking.service}) → pay ${APP_URL}/b/${booking.id}`);
  } catch (e) { console.error('kp webhook:', e.message); }
});

// --- 2) Stripe webhook: payment → mark booking paid ---
app.post('/webhooks/stripe', express.raw({ type: '*/*' }), async (req, res) => {
  let evt;
  try { evt = await verifyEvent(req.body, req.get('stripe-signature'), STRIPE_SECRET); }
  catch (e) { return res.status(400).send(`bad signature: ${e.message}`); }
  if (evt.type === 'checkout.session.completed') {
    const id = evt.data.object?.metadata?.booking_id || evt.data.object?.client_reference_id;
    if (id) { store.markPaid(id); console.log(`booking ${id} PAID`); }
  }
  res.json({ received: true });
});

// --- Booking / pay page (the link sent to the caller) ---
app.get('/b/:id', (req, res) => {
  const b = store.get(req.params.id);
  if (!b) return res.status(404).send('Booking not found');
  const paid = b.status === 'paid';
  res.send(page(`Booking · ${esc(BUSINESS)}`, `
    <h1>${esc(BUSINESS)}</h1>
    <div class="card">
      <div class="muted">Booking ${esc(b.id)}</div>
      <p><b>${esc(b.service)}</b>${b.when ? ' · ' + esc(b.when) : ''}${b.party_size > 1 ? ' · party of ' + b.party_size : ''}</p>
      <p>Deposit: <b>${money(b.deposit_cents)}</b> — <span class="${paid ? 'ok' : 'due'}">${paid ? 'Paid ✓' : 'Due'}</span></p>
      ${paid ? '<p class="ok">Thanks! Your spot is held.</p>'
             : (b.checkout_url ? `<a class="btn" href="${esc(b.checkout_url)}">Pay deposit</a>` : '<p class="muted">Generating your secure payment link…</p>')}
    </div>`));
});

app.get('/calls/:id/recording', async (req, res) => {
  const r = await getRecording(req.params.id);
  if (!r.ok) return res.status(r.status || 404).send('no recording');
  res.set('Content-Type', r.contentType).send(r.buffer);
});

app.get('/', (req, res) => {
  const bs = store.all().bookings;
  const rows = bs.length ? bs.map(b => `<div class="card"><b>${esc(b.name)}</b> · ${esc(b.service)}${b.when ? ' · ' + esc(b.when) : ''}
    <span class="${b.status === 'paid' ? 'ok' : 'due'}">${b.status}</span>
    <div class="muted">${money(b.deposit_cents)} · <a href="/b/${esc(b.id)}">pay page</a> · <a href="/calls/${esc(b.call_sid)}/recording" target="_blank">recording</a></div></div>`).join('')
    : '<p class="muted">No bookings yet. Point a number\'s webhook at POST /webhooks/kp.</p>';
  res.send(page(`Bookings · ${esc(BUSINESS)}`, `<h1>📅 ${esc(BUSINESS)} — Bookings</h1>${rows}`));
});

app.listen(PORT, () => console.log(`AI booking line on ${APP_URL} (deposit ${money(DEPOSIT)})`));

// --- helpers ---
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (c) => '$' + (Number(c || 0) / 100).toFixed(2);
function page(title, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
body{font:15px/1.6 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;color:#1a1a1a;background:#faf8f4}
h1{font-size:1.5rem}.card{background:#fff;border:1px solid #ece7de;border-radius:10px;padding:14px 16px;margin:10px 0}
.muted{color:#8a8478;font-size:.86em}.ok{color:#1c7a44;font-weight:600}.due{color:#b3261e;font-weight:600}
.btn{display:inline-block;background:#635bff;color:#fff;padding:11px 22px;border-radius:8px;font-weight:600;margin-top:6px}
a{color:#1558b0}</style></head><body>${body}</body></html>`;
}
async function emailLink(booking, url) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  if (!SMTP_HOST) return; // optional
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: Number(SMTP_PORT) === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  });
  // Demo: no caller email is captured by /v1, so this is illustrative — wire to your CRM/contact source.
  await transport.sendMail({
    from: MAIL_FROM || SMTP_USER, to: MAIL_FROM || SMTP_USER,
    subject: `Deposit for your ${booking.service} booking`,
    text: `Please pay your ${money(booking.deposit_cents)} deposit to hold your spot:\n${url}`,
  });
}
