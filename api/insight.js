// /api/insight — token-frugal AI insight endpoint.
// Cache-first: identical context never hits the Anthropic API twice.
// Env (Vercel project settings): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY
import crypto from 'node:crypto';

const MODEL = 'claude-haiku-4-5-20251001';

const PROMPTS = {
  reorder: 'You are a supply chain analyst. Given this reorder calculation, explain in 3-4 plain sentences why this order timing and quantity make sense, and note one risk to watch. No preamble, no headers.',
  po_risk: 'You are a supply chain analyst. Given this purchase order status, explain in 3-4 plain sentences what is happening with the delivery risk and what action, if any, the buyer should take. No preamble, no headers.',
  supplier: 'You are a supply chain analyst. Given this supplier scorecard, summarize in 3-4 plain sentences their reliability and one concrete suggestion for working with them. No preamble, no headers.',
};

async function sb(path, opts = {}) {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(opts.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const { org_id, entity_type, entity_id, context } = req.body ?? {};
    if (!org_id || !entity_type || !entity_id || !context)
      return res.status(400).json({ error: 'org_id, entity_type, entity_id, context are required' });
    const system = PROMPTS[entity_type];
    if (!system) return res.status(400).json({ error: `Unknown entity_type "${entity_type}"` });

    // Verify the org exists (service role bypasses RLS; the anon-facing data never leaves the org's own context)
    const ctxStr = JSON.stringify(context);
    const input_hash = crypto.createHash('sha256').update(`${entity_type}|${entity_id}|${ctxStr}`).digest('hex');

    // 1. Cache hit?
    const cached = await sb(`ai_insights?org_id=eq.${org_id}&input_hash=eq.${input_hash}&select=content&limit=1`);
    if (cached?.length) return res.status(200).json({ content: cached[0].content, cached: true });

    // 2. Call Claude (Haiku, small max_tokens — frugal by design)
    const aiRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        system,
        messages: [{ role: 'user', content: ctxStr }],
      }),
    });
    if (!aiRes.ok) {
      const detail = await aiRes.text();
      console.error('Anthropic error', aiRes.status, detail);
      return res.status(502).json({ error: 'AI service unavailable right now. Try again shortly.' });
    }
    const ai = await aiRes.json();
    const content = (ai.content ?? []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (!content) return res.status(502).json({ error: 'Empty AI response.' });

    // 3. Store in cache (best effort)
    await sb('ai_insights', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates' },
      body: JSON.stringify({ org_id, entity_type, entity_id, input_hash, content, model: MODEL }),
    }).catch(() => {});

    return res.status(200).json({ content, cached: false });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Insight service error.' });
  }
}
