export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ detail: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const message = (body.message || '').trim();
  if (!message) {
    return res.status(400).json({ detail: 'Message cannot be empty' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const language = body.language || 'auto';
  const history = Array.isArray(body.history) ? body.history.slice(-6) : [];

  if (!apiKey || apiKey === 'your_actual_api_key') {
    return res.status(503).json({
      detail: 'GEMINI_API_KEY is not configured in Vercel Project Environment Variables.',
    });
  }

  const langHint =
    language === 'kn'
      ? 'Reply in natural Kannada.'
      : language === 'hi'
      ? 'Reply in natural Hindi.'
      : 'Reply in the same language as the user (English, Kannada, or Hindi).';

  const historyText = history.map((t) => `${String(t.role || 'user').toUpperCase()}: ${t.content}`).join('\n');
  const prompt = [
    'You are PLAYORA AI 2.0 — Sports Ground Discovery, Booking, Community & Support Assistant.',
    langHint,
    'Never invent fake booking confirmations or claim a payment succeeded.',
    'Explain PLAYORA features accurately: Explore Grounds, Live Slot Calendar, Solo/Split Payment, QR Smart Entry, Community Matchmaking, Teams, Tournaments, and Owner Portal.',
    historyText ? `History:\n${historyText}` : '',
    `USER: ${message}`,
    'ASSISTANT:',
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    const data = await resp.json();
    if (!resp.ok) {
      const errMsg = data?.error?.message || `Gemini API error (${resp.status})`;
      return res.status(resp.status === 429 ? 429 : 502).json({ detail: errMsg });
    }

    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!reply) {
      return res.status(502).json({ detail: 'Gemini returned an empty response.' });
    }

    return res.status(200).json({
      ai_mode: 'gemini_grounded',
      language: language === 'auto' ? 'en' : language,
      notice: null,
      reply,
      matched_facilities: [],
      suggested_replies: [
        'How does QR booking work?',
        'How can ground owners register?',
        'How do I join a community match?',
      ],
    });
  } catch (err) {
    return res.status(504).json({
      detail: err?.name === 'AbortError' ? 'Gemini API request timed out.' : 'Failed to reach Gemini API.',
    });
  }
}
