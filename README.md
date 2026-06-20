# AI Booking Line — KwickPhone + Stripe

An **AI phone booking line that takes a deposit**. The AI answers; this app turns each call into a
**booking** and collects a **Stripe deposit** via a pay-link, reconciling the payment back to the call.
The **advanced** example in the KwickPhone series — it wires **two webhook sources together**
(KwickPhone `call.completed` + Stripe `checkout.session.completed`) around a real money flow.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/kwickphone/ai-booking-line)

> **Examples series:** [ai-front-desk-demo](https://github.com/kwickphone/ai-front-desk-demo) (basic —
> see calls) → [chess-club-receptionist](https://github.com/kwickphone/chess-club-receptionist)
> (intermediate — extract + workflow + digest) → **this** (advanced — + Stripe payment).

> **Heads up — real money** on both sides: a KwickPhone number is $5/mo + talk time, and the Stripe
> deposit is a real charge (use Stripe **test mode** keys while building). See
> [KwickPhone pricing](https://kwickphone.com/integrations/api/#pricing).

## How it works
1. **`POST /webhooks/kp`** — KwickPhone `call.completed` → **verify HMAC** → fetch transcript →
   **extract** `{name, service, when, party_size}` → create a **pending booking** → create a **Stripe
   Checkout Session** for the deposit → store the pay URL (and email it, if SMTP is set).
2. **`POST /webhooks/stripe`** — **verify the Stripe signature** → on `checkout.session.completed`,
   mark the booking **paid** (reconciled to the call via `metadata.call_sid`).
3. **`GET /b/:id`** — a hosted booking page the caller opens: shows the booking + a **Pay deposit**
   button (Stripe-hosted checkout — no card data touches your server). `GET /` is a staff dashboard.

## Quickstart
```bash
git clone https://github.com/kwickphone/ai-booking-line
cd ai-booking-line && npm install
cp .env.example .env
```
1. **KwickPhone:** add `KP_API_KEY` (from <https://kwickphone.com/app/developer>), fund your API
   balance (<https://kwickphone.com/app/billing>), and provision a number whose `webhook_url` points
   at `https://<host>/webhooks/kp` — copy the printed `webhook_secret` into `KP_WEBHOOK_SECRET`.
2. **Stripe:** add `STRIPE_SECRET_KEY` (test mode). Create a webhook endpoint in the Stripe dashboard
   for `https://<host>/webhooks/stripe`, subscribe to `checkout.session.completed`, and copy its
   signing secret into `STRIPE_WEBHOOK_SECRET`. Locally, `stripe listen --forward-to
   localhost:3000/webhooks/stripe` does the same.
3. Set `APP_URL` to your public base URL (auto-detected on Render). `npm start`, call the number,
   open the pay page, complete the Stripe test checkout — the dashboard flips the booking to **paid**.

## Pluggable extractor
Keyword heuristic by default (zero extra keys); set `ANTHROPIC_API_KEY` to use Claude with
**structured outputs** (official `@anthropic-ai/sdk`, model configurable via `CLAUDE_MODEL`, default
`claude-opus-4-8`), falling back to the heuristic on error.

## Tests
```bash
npm test     # node --test: extractor, store, KwickPhone signature, Stripe checkout-args builder
```
No live number, Stripe account, or API keys needed — the `stripe`/Claude SDKs are lazy-loaded and the
tests cover the pure logic (deposit amount is asserted to be **server-set**, with call→payment
reconciliation metadata).

## Project layout
```
server.js       two webhook receivers (KwickPhone + Stripe) + dashboard + hosted pay page
lib/verify.js   KwickPhone webhook HMAC verification (+ replay guard)
lib/kp.js       KwickPhone client (transcript, recording)
lib/extract.js  pluggable booking extractor (heuristic / Claude)
lib/stripe.js   Stripe Checkout + webhook verify (SDK lazy-loaded; pure checkoutArgs() builder)
lib/store.js    bookings repository (JSON; swap for a DB in prod)
```

## Honest caveats
- **Payment is collected *around* the call, with *your* Stripe** — the KwickPhone `/v1` API exposes
  call data, not an on-call "charge this caller" endpoint. (KwickPhone's *native* product does take
  PCI-safe payment **on the call**; that's the KwickPhone side, not the public dev API yet.)
- **Pay-link delivery:** `/v1` has no SMS-send, so the link is shown on the hosted page / emailed via
  your SMTP. In production KP2 can SMS it.
- **Render free tier:** ephemeral disk (the JSON store resets on restart — swap for a DB) and idle
  spin-down (cold start on the first webhook after a quiet spell).

## Security
Both webhooks are signature-verified (KwickPhone HMAC + Stripe signature). The Stripe secret stays
server-side; the deposit amount is set server-side (not from the client); bookings dedupe on
`call_sid` and `markPaid` is idempotent. Docs: <https://kwickphone.com/integrations/api/reference/>.

MIT licensed.
