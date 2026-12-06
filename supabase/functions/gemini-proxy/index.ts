// Supabase Edge Function: gemini-proxy
// Deploy with: supabase functions deploy gemini-proxy
// Set secret:  supabase secrets set GEMINI_API_KEY=your_server_side_key

const DEFAULT_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!apiKey) {
    return jsonResponse({ error: 'Gemini proxy is not configured.' }, 503);
  }

  let body: {
    systemInstruction?: string;
    contents?: Array<{ role: string; parts: Array<{ text: string }> }>;
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
    models?: string[];
  };

  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (!Array.isArray(body.contents) || body.contents.length === 0) {
    return jsonResponse({ error: 'Prompt contents are required.' }, 400);
  }

  const requestedModels = Array.isArray(body.models)
    ? body.models.filter((model) => DEFAULT_MODELS.includes(model))
    : [];
  const modelsToTry = requestedModels.length > 0 ? requestedModels : DEFAULT_MODELS;

  const payload = {
    ...(body.systemInstruction
      ? {
          system_instruction: {
            parts: [{ text: String(body.systemInstruction).slice(0, 12000) }],
          },
        }
      : {}),
    contents: body.contents.slice(-16),
    generationConfig: {
      ...(body.responseMimeType === 'application/json'
        ? { responseMimeType: 'application/json' }
        : {}),
      temperature: typeof body.temperature === 'number' ? body.temperature : 0.65,
      maxOutputTokens: Math.min(
        typeof body.maxOutputTokens === 'number' ? body.maxOutputTokens : 600,
        1024
      ),
    },
  };

  let lastStatus = 502;
  let lastError = 'The assistant could not complete this request right now.';

  for (const model of modelsToTry) {
    try {
      const response = await fetch(
        `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        const text = (data?.candidates?.[0]?.content?.parts || [])
          .map((part: { text?: string }) => part?.text || '')
          .join('')
          .trim();

        if (text) {
          return jsonResponse({ text, model }, 200);
        }

        lastStatus = 502;
        lastError = 'The assistant returned an empty response.';
        continue;
      }

      lastStatus = response.status;
      if (response.status === 429) {
        lastError = 'The assistant is briefly busy. Please wait a moment and try again.';
        continue;
      }

      if (response.status === 404 || response.status === 400) {
        lastError = 'The assistant model could not process this prompt.';
        continue;
      }

      lastError = 'The assistant service returned an unexpected error.';
      break;
    } catch {
      lastStatus = 504;
      lastError = 'Could not reach the assistant service.';
    }
  }

  return jsonResponse({ error: lastError }, lastStatus);
});
