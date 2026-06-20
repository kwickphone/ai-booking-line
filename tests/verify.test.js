import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { verifyWebhook } from '../lib/verify.js';

const SECRET = 'whsec_test_secret';
const sign = (body, ts) => 'v1=' + crypto.createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');

test('valid signature over the sample webhook payload passes', () => {
  const body = fs.readFileSync(new URL('./fixtures/sample-webhook.json', import.meta.url), 'utf8');
  const ts = String(Math.floor(Date.now() / 1000));
  assert.equal(verifyWebhook(body, sign(body, ts), ts, SECRET), true);
});

test('tampered body and wrong secret are rejected', () => {
  const body = '{"type":"call.completed"}';
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = sign(body, ts);
  assert.equal(verifyWebhook(body + 'x', sig, ts, SECRET), false);
  assert.equal(verifyWebhook(body, sig, ts, 'whsec_wrong'), false);
});

test('stale timestamp is rejected (replay guard)', () => {
  const body = '{}';
  const ts = String(Math.floor(Date.now() / 1000) - 99999);
  assert.equal(verifyWebhook(body, sign(body, ts), ts, SECRET), false);
});
