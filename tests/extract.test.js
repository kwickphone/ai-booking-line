import test from 'node:test';
import assert from 'node:assert/strict';
import { heuristic } from '../lib/extract.js';

test('extracts name, service, and when', () => {
  const r = heuristic("Hi, my name is Dan. I'd like to book a haircut on Friday afternoon.");
  assert.equal(r.name, 'Dan');
  assert.match(r.service, /haircut/);
  assert.match(r.when, /friday/i);
});

test('defaults service to appointment, party of 1', () => {
  const r = heuristic('Can I come in tomorrow?');
  assert.equal(r.service, 'appointment');
  assert.equal(r.party_size, 1);
  assert.match(r.when, /tomorrow/i);
});

test('captures party size', () => {
  assert.equal(heuristic('a table for 4 people please').party_size, 4);
});
