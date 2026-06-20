/**
 * Extract booking details from a call transcript.
 * Pluggable: keyword heuristic by default (no key); Claude structured outputs when ANTHROPIC_API_KEY
 * is set (falls back to the heuristic on error). Result: { name, service, when, party_size, note }.
 */
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'service', 'when', 'party_size', 'note'],
  properties: {
    name: { type: 'string', description: "Caller's name, or 'Caller' if not stated" },
    service: { type: 'string', description: 'What they want to book (e.g. haircut, tutoring session, consult); else "appointment"' },
    when: { type: 'string', description: 'Requested day/time in the caller\'s words, else empty' },
    party_size: { type: 'integer', description: 'Number of people, default 1' },
    note: { type: 'string', description: 'One-line summary of the booking request' },
  },
};

export async function extract(text, { business = '' } = {}) {
  if (process.env.ANTHROPIC_API_KEY) {
    try { return await withClaude(text, business); }
    catch (e) { console.error('Claude extraction failed; using heuristic:', e.message); }
  }
  return heuristic(text);
}

async function withClaude(text, business) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  const model = process.env.CLAUDE_MODEL || 'claude-opus-4-8';
  const msg = await client.messages.create({
    model,
    max_tokens: 512,
    system: `You are the booking desk${business ? ` for ${business}` : ''}. Extract the booking details from a phone-call transcript.`,
    messages: [{ role: 'user', content: `Transcript:\n${text}` }],
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
  });
  const block = msg.content.find(b => b.type === 'text');
  return JSON.parse(block.text);
}

/** Zero-dependency keyword heuristic — demo-grade; Claude is far more accurate. */
export function heuristic(text) {
  const t = String(text || '');
  const name = (t.match(/\b(?:my name is|this is|it'?s)\s+([A-Z][a-z]+)/) || [])[1] || 'Caller';
  const partyM = t.toLowerCase().match(/\b(\d{1,3})\s*(?:people|of us|guests|persons?)\b/);
  const party_size = partyM ? parseInt(partyM[1], 10) : 1;
  const when = (t.match(/\b(?:on\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|next week|this weekend)\b[^.?!]*/i)
    || t.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b[^.?!]*/i) || [''])[0].trim().slice(0, 80);
  const svc = (t.match(/\b(?:book|schedule|reserve|set up|come in for)\s+(?:an?\s+)?([a-z][a-z ]{2,28}?)(?:\s+(?:for|on|at|appointment|please|tomorrow|today)|[.?!]|$)/i) || [])[1];
  return { name, service: (svc || 'appointment').trim().toLowerCase(), when, party_size, note: 'Booking request' };
}
