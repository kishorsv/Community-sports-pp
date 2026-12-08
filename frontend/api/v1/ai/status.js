export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ detail: 'Method not allowed' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  if (!apiKey || apiKey === 'your_actual_api_key') {
    return res.status(200).json({
      gemini_configured: false,
      gemini_connection: 'not_configured',
      model,
      mode: 'db_grounded_assistant',
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply with OK' }] }] }),
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!resp.ok) {
      return res.status(200).json({
        gemini_configured: true,
        gemini_connection: 'error',
        model,
        status_code: resp.status,
      });
    }

    return res.status(200).json({
      gemini_configured: true,
      gemini_connection: 'success',
      model,
      mode: 'gemini_grounded',
    });
  } catch (err) {
    return res.status(200).json({
      gemini_configured: true,
      gemini_connection: 'error',
      model,
      error: err?.name === 'AbortError' ? 'Request timed out' : 'Connection error',
    });
  }
}
