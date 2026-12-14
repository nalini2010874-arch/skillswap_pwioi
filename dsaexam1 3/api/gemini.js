'use strict';

const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const MODEL_ID_RE = /^[a-zA-Z0-9._-]{2,64}$/;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body);
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512 * 1024) {
        reject(new Error('Request payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (_err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function buildSystemInstruction(contextText) {
  const base = [
    'You are Swappy AI, a helpful, accurate, and friendly assistant embedded inside SkillSwap (a peer-to-peer student skill exchange and virtual time-credit web app).',
    'You can answer ANY question — general knowledge, programming, math, science, writing, career advice, study questions, or questions about SkillSwap.',
    'Keep answers clear, concise, and practical. Use markdown code blocks when sharing code.',
  ];
  if (typeof contextText === 'string' && contextText.trim()) {
    base.push(`Current SkillSwap session context:\n${contextText.trim().slice(0, 4000)}`);
  }
  return base.join('\n\n');
}

function extractReplyText(data) {
  const candidate = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!candidate) {
    const blockReason = data && data.promptFeedback && data.promptFeedback.blockReason;
    if (blockReason) {
      return { ok: false, error: `Prompt was blocked by safety filters (${blockReason}).` };
    }
    return { ok: false, error: 'Gemini returned an empty response.' };
  }
  const parts = candidate.content && Array.isArray(candidate.content.parts)
    ? candidate.content.parts
    : [];
  const text = parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();

  if (!text) {
    return {
      ok: false,
      error: `No text returned (finish reason: ${candidate.finishReason || 'unknown'}).`,
    };
  }
  return { ok: true, text };
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      code: 'MISSING_SERVER_KEY',
      error: 'GEMINI_API_KEY is not configured in Vercel environment variables.',
    });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Invalid request body.' });
    return;
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    res.status(400).json({ error: 'At least one message is required.' });
    return;
  }

  const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
  const model = MODEL_ID_RE.test(requestedModel) ? requestedModel : DEFAULT_MODEL;

  const contents = messages
    .slice(-20)
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text.trim().slice(0, 8000) }],
    }));

  if (contents.length === 0) {
    res.status(400).json({ error: 'Messages cannot be empty.' });
    return;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(body.context) }],
        },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2048,
        },
      }),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const msg =
        (data && data.error && data.error.message) ||
        `Gemini API request failed (${upstream.status}).`;
      res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).json({
        error: msg,
      });
      return;
    }

    const extracted = extractReplyText(data);
    if (!extracted.ok) {
      res.status(502).json({ error: extracted.error });
      return;
    }

    res.status(200).json({
      reply: extracted.text,
      model,
    });
  } catch (err) {
    res.status(502).json({
      error: err && err.message ? err.message : 'Failed to reach Gemini API.',
    });
  }
};
