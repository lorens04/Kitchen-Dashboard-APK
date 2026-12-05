export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { apiKey: clientKey, promptText, mimeType, base64Data, generationConfig } = req.body || {};
    const apiKey = (process.env.GEMINI_API_KEY || clientKey || '').trim();

    if (!apiKey) {
      return res.status(400).json({
        error: 'API Key Gemini belum diatur di server Vercel (GEMINI_API_KEY) maupun di kode.',
      });
    }

    const isVertexExpressKey = apiKey.startsWith('AQ.');
    const endpoints = isVertexExpressKey
      ? [
          `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
          `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.0-flash-001:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
        ]
      : [
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`,
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent`,
        ];

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: promptText },
            {
              inlineData: {
                mimeType: mimeType || 'image/jpeg',
                data: base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: generationConfig || { responseMimeType: 'application/json' },
    };

    let lastErrMsg = 'Gagal memanggil API Gemini';
    for (const url of endpoints) {
      const headers = { 'Content-Type': 'application/json' };
      if (!url.includes('?key=')) {
        headers['x-goog-api-key'] = apiKey;
      }

      const googleRes = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      const data = await googleRes.json().catch(() => ({}));
      if (googleRes.ok) {
        return res.status(200).json(data);
      }
      lastErrMsg = data?.error?.message || `HTTP ${googleRes.status}`;
    }

    return res.status(502).json({ error: lastErrMsg });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
}
