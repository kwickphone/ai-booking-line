import crypto from 'node:crypto';

/**
 * Verify a KwickPhone webhook signature.
 * Header `X-KwickPhone-Signature: v1=<hex>` = HMAC-SHA256 over `"{timestamp}.{rawBody}"`,
 * keyed by the number's webhook_secret. `X-KwickPhone-Timestamp` is Unix epoch seconds.
 * Pass the EXACT raw body bytes (not re-serialized JSON).
 */
export function verifyWebhook(rawBody, signature, timestamp, secret, toleranceSec = 300) {
  if (!signature || !timestamp || !secret) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSec) return false;          // replay protection
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const expected = 'v1=' + crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  const a = Buffer.from(signature), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
