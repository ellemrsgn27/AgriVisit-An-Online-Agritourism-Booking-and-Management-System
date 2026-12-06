import { supabase } from './supabase.js';

export const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
export const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];

export const SAFETY_BLOCK_MESSAGE =
  'I can only help with AgriVisit farm trips and experiences. Try asking about available farms, dates, or activities!';

const BLOCKED_FINISH_REASONS = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'RECITATION',
  'IMAGE_SAFETY',
]);

export class GeminiSafetyError extends Error {
  constructor(message = SAFETY_BLOCK_MESSAGE, code = 'SAFETY_BLOCK') {
    super(message);
    this.name = 'GeminiSafetyError';
    this.code = code;
  }
}

export function isValidGeminiKey(key) {
  const trimmed = String(key || '').trim();
  return Boolean(trimmed && trimmed !== 'your_key_here' && trimmed !== 'your-gemini-api-key');
}

export function isValidProxyUrl(url) {
  const trimmed = String(url || '').trim();
  return /^https:\/\/[^\s]+$/i.test(trimmed) || /^\/[^\s]+$/.test(trimmed);
}

function cleanJsonString(text = '') {
  return String(text || '').replace(/^```json|^```|```$/gm, '').trim();
}

export function parseGeminiJsonResponse(data) {
  if (typeof data?.text === 'string') {
    const cleanedProxyText = cleanJsonString(data.text);
    if (!cleanedProxyText) {
      throw new GeminiSafetyError(SAFETY_BLOCK_MESSAGE, 'EMPTY_CANDIDATE');
    }
    return JSON.parse(cleanedProxyText);
  }

  const candidate = data?.candidates?.[0] || null;
  const finishReason = candidate?.finishReason;
  const blockReason = data?.promptFeedback?.blockReason;

  if (blockReason || BLOCKED_FINISH_REASONS.has(finishReason)) {
    throw new GeminiSafetyError(SAFETY_BLOCK_MESSAGE, 'SAFETY_BLOCK');
  }

  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  const text = parts
    .filter((part) => part && !part.thought)
    .map((part) => part.text || '')
    .join('');
  const cleaned = cleanJsonString(text);

  if (!candidate || !cleaned) {
    throw new GeminiSafetyError(SAFETY_BLOCK_MESSAGE, 'EMPTY_CANDIDATE');
  }

  return JSON.parse(cleaned);
}

async function callGeminiProxy({
  proxyUrl,
  systemInstruction,
  contents,
  temperature,
  maxOutputTokens,
  logPrefix,
}) {
  const headers = { 'Content-Type': 'application/json' };
  const anonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (anonKey) {
    headers.apikey = anonKey;
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    } else if (anonKey) {
      headers.Authorization = `Bearer ${anonKey}`;
    }
  } catch {
    if (anonKey) {
      headers.Authorization = `Bearer ${anonKey}`;
    }
  }

  const res = await fetch(proxyUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      systemInstruction,
      contents,
      temperature,
      maxOutputTokens,
      responseMimeType: 'application/json',
      models: GEMINI_MODELS,
    }),
  });

  if (!res.ok) {
    console.warn(`${logPrefix}: Gemini proxy failed with HTTP ${res.status}`);
    throw new Error(`gemini-proxy-${res.status}`);
  }

  const data = await res.json();
  return parseGeminiJsonResponse(data);
}

export async function generateGeminiJson({
  systemInstruction,
  contents,
  temperature = 0.4,
  maxOutputTokens = 512,
  logPrefix = 'AgriVisit AI',
}) {
  const proxyUrl = String(import.meta.env.VITE_GEMINI_PROXY_URL || '').trim();
  const key = String(import.meta.env.VITE_GEMINI_API_KEY || '').trim();

  if (isValidProxyUrl(proxyUrl)) {
    try {
      return await callGeminiProxy({
        proxyUrl,
        systemInstruction,
        contents,
        temperature,
        maxOutputTokens,
        logPrefix,
      });
    } catch (proxyErr) {
      if (proxyErr?.code === 'SAFETY_BLOCK') {
        throw proxyErr;
      }
      if (!isValidGeminiKey(key)) {
        throw proxyErr;
      }
      console.warn(`${logPrefix}: Falling back to direct Gemini API after proxy failure.`);
    }
  }

  if (!isValidGeminiKey(key)) {
    throw new Error('missing-key');
  }

  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature,
      maxOutputTokens,
    },
  });

  let lastError = null;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetch(
        `${GEMINI_BASE_URL}/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
        },
      );
      if (!res.ok) {
        console.warn(`${logPrefix}: Gemini model "${model}" failed with HTTP ${res.status}`);
        lastError = new Error(`gemini-${model}-${res.status}`);
        continue;
      }

      const data = await res.json();
      return parseGeminiJsonResponse(data);
    } catch (err) {
      if (err?.code === 'SAFETY_BLOCK') {
        throw err;
      }
      console.warn(`${logPrefix}: Gemini model "${model}" request failed:`, err?.message || err);
      lastError = err;
    }
  }

  throw lastError || new Error('gemini-unavailable');
}
