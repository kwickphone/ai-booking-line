/**
 * Minimal KwickPhone API client (server-side only — the key never reaches the browser).
 * Docs: https://kwickphone.com/integrations/api/reference/
 */
const BASE = process.env.KP_BASE_URL || 'https://kwickphone.com/v1';
const KEY = process.env.KP_API_KEY || '';
const auth = () => ({ Authorization: `Bearer ${KEY}` });

async function json(res) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(body?.error?.message || `HTTP ${res.status}`); e.code = body?.error?.code; throw e; }
  return body;
}

/** Fetch the transcript for a call (JSON shape is KP2's turn transcript). */
export async function getTranscript(callId) {
  return json(await fetch(`${BASE}/calls/${encodeURIComponent(callId)}/transcript`, { headers: auth() }));
}

/** Proxy a call recording → { ok, status, contentType, buffer }. */
export async function getRecording(callId) {
  const res = await fetch(`${BASE}/calls/${encodeURIComponent(callId)}/recording`, { headers: auth() });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, status: 200, contentType: res.headers.get('content-type') || 'audio/mpeg', buffer: Buffer.from(await res.arrayBuffer()) };
}

/** Flatten a transcript (string | array of turns | {turns|transcript:[...]}) into plain text. */
export function transcriptToText(t) {
  if (!t) return '';
  if (typeof t === 'string') return t;
  const turns = Array.isArray(t) ? t : (t.turns || t.transcript || t.messages || null);
  if (Array.isArray(turns)) {
    return turns.map(x => {
      if (typeof x === 'string') return x;
      const who = x.role || x.speaker || x.from || '';
      const said = x.text || x.content || x.message || '';
      return who ? `${who}: ${said}` : said;
    }).join('\n');
  }
  return JSON.stringify(t);
}
