export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { apiKey: clientKey, promptText, mimeType, base64Data, generationConfig } = req.body || {};
    const apiKey = (
      process.env.GROQ_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      process.env.GEMINI_API_KEY ||
      clientKey ||
      ''
    ).trim();

    if (!apiKey) {
      return res.status(400).json({
        error: 'API Key AI belum diatur di server Vercel maupun di kode.',
      });
    }

    const dataUri = `data:${mimeType || 'image/jpeg'};base64,${base64Data}`;

    // 1. JIKA MENGGUNAKAN GROQ API KEY (gsk_...)
    if (apiKey.startsWith('gsk_')) {
      const groqModels = [
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'llama-3.2-90b-vision-preview',
        'llama-3.2-11b-vision-preview',
      ];
      let lastGroqErr = 'Gagal memanggil Groq Vision API';

      for (const model of groqModels) {
        const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'text', text: `${promptText}\n\nWAJIB balas hanya dengan JSON valid.` },
                  { type: 'image_url', image_url: { url: dataUri } },
                ],
              },
            ],
          }),
        });

        const data = await groqRes.json().catch(() => ({}));
        if (groqRes.ok) {
          const contentText = data?.choices?.[0]?.message?.content || '{}';
          return res.status(200).json({
            candidates: [{ content: { parts: [{ text: contentText }] } }],
          });
        }
        lastGroqErr = data?.error?.message || `Groq HTTP ${groqRes.status}`;
      }
      return res.status(502).json({ error: lastGroqErr });
    }

    // 2. JIKA MENGGUNAKAN OPENROUTER API KEY (sk-or-...)
    if (apiKey.startsWith('sk-or-')) {
      const orModels = [
        'google/gemma-3-27b-it:free',
        'google/gemma-3-12b-it:free',
        'meta-llama/llama-3.2-11b-vision-instruct:free',
        'qwen/qwen2.5-vl-72b-instruct:free',
        'openrouter/free',
      ];
      let lastOrErr = 'Gagal memanggil OpenRouter Vision API';

      for (const model of orModels) {
        const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': 'https://kitchen-dashboard-apk.vercel.app',
            'X-Title': 'Kitchen Stock APK Salatiga',
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'text',
                    text: `${promptText}\n\nWAJIB balas HANYA dengan JSON valid tanpa teks pembuka/penutup atau markdown.`,
                  },
                  { type: 'image_url', image_url: { url: dataUri } },
                ],
              },
            ],
          }),
        });

        const data = await orRes.json().catch(() => ({}));
        if (orRes.ok) {
          const contentText = data?.choices?.[0]?.message?.content || '{}';
          return res.status(200).json({
            candidates: [{ content: { parts: [{ text: contentText }] } }],
          });
        }
        lastOrErr = `[${model}] ${data?.error?.message || `OpenRouter HTTP ${orRes.status}`}`;
      }
      return res.status(502).json({ error: lastOrErr });
    }

    // 3. JIKA MENGGUNAKAN GOOGLE GEMINI / VERTEX EXPRESS KEY (AIzaSy... / AQ....)
    const isVertexExpressKey = apiKey.startsWith('AQ.');
    const endpoints = isVertexExpressKey
      ? [
          `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
          `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
          `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
        ]
      : [
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`,
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent`,
        ];

    // Vertex AI Express lebih stabil menggunakan responseMimeType JSON standar tanpa schema kompleks
    const cleanGenConfig = isVertexExpressKey
      ? { responseMimeType: 'application/json', temperature: 0.1 }
      : generationConfig || { responseMimeType: 'application/json' };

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
      generationConfig: cleanGenConfig,
    };

    let lastErrMsg = 'Gagal memanggil API Gemini / Vertex AI';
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
