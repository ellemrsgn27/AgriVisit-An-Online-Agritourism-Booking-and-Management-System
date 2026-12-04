import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useInRouterContext, useLocation } from 'react-router-dom';
import * as catalogApi from '../lib/catalog';
import * as authApi from '../context/AuthContext';
import './AiTripPlanner.css';

/* ------------------------------------------------------------------ */
/* Crash-proof wrappers (a mismatch here can never blank the site)     */
/* ------------------------------------------------------------------ */

async function safeCall(fn) {
  if (typeof fn !== 'function') return { data: [], error: new Error('catalog function missing') };
  try {
    const res = await fn();
    if (Array.isArray(res)) return { data: res, error: null };
    return { data: res?.data ?? [], error: res?.error ?? null };
  } catch (error) {
    return { data: [], error };
  }
}
const fetchApprovedFarms = () => safeCall(catalogApi.fetchApprovedFarms);
const fetchPublishedExperiences = () => safeCall(catalogApi.fetchPublishedExperiences);
const fetchCategories = () => safeCall(catalogApi.fetchCategories);
const formatPeso = (v) =>
  typeof catalogApi.formatPeso === 'function'
    ? catalogApi.formatPeso(v)
    : `₱${Number(v || 0).toLocaleString('en-PH')}`;
const formatDuration = (m) =>
  typeof catalogApi.formatDuration === 'function'
    ? catalogApi.formatDuration(m)
    : `${Math.round(Number(m || 0))} min`;

function useSafeAuth() {
  try {
    return (typeof authApi.useAuth === 'function' && authApi.useAuth()) || {};
  } catch {
    return {};
  }
}

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
const CATALOG_TTL_MS = 5 * 60 * 1000;
const SUGGESTIONS = [
  'Family day trip under ₱1,500',
  'Something relaxing and hands-on',
  'Best activity for kids',
];
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'want', 'need', 'looking', 'find', 'any', 'some',
  'trip', 'under', 'below', 'budget', 'than', 'less', 'can', 'you', 'please',
  'this', 'that', 'have', 'our', 'about', 'something', 'activity', 'experience',
  'peso', 'pesos', 'php', 'per', 'guest', 'person', 'maximum', 'max', 'upto',
]);

/* ------------------------------------------------------------------ */
/* Catalog helpers                                                     */
/* ------------------------------------------------------------------ */

function slotsLeftOf(s) {
  const direct = [
    s.slotsLeft,
    s.slots_left,
    s.spots_left,
    s.available_slots,
    s.available_spots,
    s.remaining,
  ].find((v) => v !== undefined && v !== null);
  if (direct !== undefined) return Number(direct);
  if (s.capacity != null && (s.bookedCount != null || s.booked != null)) {
    return Number(s.capacity) - Number(s.bookedCount ?? s.booked);
  }
  if (s.max_guests != null && s.booked_guests != null) {
    return Number(s.max_guests) - Number(s.booked_guests);
  }
  return null; // unknown -> treat as available
}

function openSlotsOf(exp) {
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
  return (exp.slots || [])
    .filter((s) => s.isOpen !== false && s.is_open !== false)
    .map((s) => ({
      slotId: String(s.id),
      date: String(s.slotDate ?? s.slot_date ?? s.date ?? s.start_date ?? '').slice(0, 10),
      time: String(s.startsAt ?? s.start_time ?? s.time ?? ''),
      slotsLeft: slotsLeftOf(s),
    }))
    .filter((s) => (s.slotsLeft === null || s.slotsLeft > 0) && (!s.date || s.date >= today))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

function buildCatalog(farms, experiences, categories) {
  const farmMap = new Map((farms || []).map((f) => [String(f.id), f]));
  const catMap = new Map((categories || []).map((c) => [String(c.id), c.name]));

  return (experiences || []).map((exp) => {
    const embedded = Array.isArray(exp.farms) ? exp.farms[0] : exp.farms;
    const rawFarmId = exp.farmId ?? exp.farm_id ?? embedded?.id ?? '';
    const farm = { ...(farmMap.get(String(rawFarmId)) || {}), ...(embedded || {}) };

    const categoryNames = Array.isArray(exp.categories)
      ? exp.categories
          .map((c) => {
            if (typeof c === 'string') return c;
            if (c?.name) return c.name;
            if (c?.categories?.name) return c.categories.name;
            return catMap.get(String(c?.category_id ?? c?.id));
          })
          .filter(Boolean)
      : [exp.categoryLabel || catMap.get(String(exp.categoryId ?? exp.category_id))].filter(Boolean);

    const city = String(farm.city || exp.farmCity || '').trim();
    const province = String(farm.province || exp.farmProvince || '').trim();
    const address = String(farm.address || exp.farmAddress || '').trim();
    const includeProvince =
      province && !city.toLowerCase().includes(province.toLowerCase());
    const location =
      farm.location ||
      [farm.barangay, city, farm.municipality, includeProvince ? province : '']
        .filter(Boolean)
        .join(', ') ||
      address ||
      '';

    return {
      experienceId: String(exp.id),
      experienceName: exp.name || 'Experience',
      description: exp.description || '',
      category: categoryNames.join(', '),
      pricePerGuest: Number(exp.price ?? exp.price_per_guest ?? 0),
      durationMinutes: Number(exp.durationMinutes ?? exp.duration_minutes ?? 0),
      maxGuests: exp.maxGuests ?? exp.max_guests ?? null,
      farmId: String(rawFarmId || farm.id || ''),
      farmName: farm.name || exp.farmName || 'Farm',
      location,
      openSlots: openSlotsOf(exp),
    };
  });
}

function summarizeForAi(catalog) {
  return catalog.map((c) => ({
    experienceId: c.experienceId,
    experienceName: c.experienceName,
    description: c.description.slice(0, 160),
    category: c.category,
    pricePerGuest: c.pricePerGuest,
    durationMinutes: c.durationMinutes,
    farmId: c.farmId,
    farmName: c.farmName,
    location: c.location,
    openSlots: c.openSlots.slice(0, 3),
  }));
}

function fmtDate(date) {
  if (!date) return '';
  const d = new Date(`${date}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
}

function fmtTime(time) {
  if (!time) return '';
  const [h, m] = time.split(':');
  const hour = Number(h);
  if (Number.isNaN(hour)) return time;
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${((hour + 11) % 12) + 1}:${(m || '00').slice(0, 2)} ${suffix}`;
}

/* ------------------------------------------------------------------ */
/* Offline fallback: keyword + budget filter                           */
/* ------------------------------------------------------------------ */

function parseBudget(text) {
  const m = text.match(
    /(?:under|below|less than|budget(?:\s+of|\s+is)?|max(?:imum)?|up to|within|₱|php)\s*₱?\s*(\d[\d,.]*)\s*(k)?/i,
  );
  if (!m) return null;
  let value = parseFloat(m[1].replace(/,/g, ''));
  if (Number.isNaN(value)) return null;
  if (m[2]) value *= 1000;
  return value;
}

function localRecommend(query, catalog) {
  if (!catalog.length) {
    return { message: 'There are no experiences available to recommend yet. Please check back soon.', recommendations: [] };
  }
  const budget = parseBudget(query);
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t) && !/^\d+$/.test(t));

  let pool = budget ? catalog.filter((c) => c.pricePerGuest <= budget) : catalog;
  const scored = pool
    .map((c) => {
      const name = c.experienceName.toLowerCase();
      const rest = `${c.description} ${c.category} ${c.farmName} ${c.location}`.toLowerCase();
      const score = tokens.reduce(
        (sum, t) => sum + (name.includes(t) ? 2 : 0) + (rest.includes(t) ? 1 : 0),
        0,
      );
      return { c, score };
    })
    .sort((a, b) => b.score - a.score || a.c.pricePerGuest - b.c.pricePerGuest);

  const matched = scored.filter((s) => s.score > 0);
  const top = (matched.length ? matched : scored).slice(0, 3).map((s) => s.c);

  if (!top.length) {
    return {
      message: budget
        ? `I couldn't find experiences at or under ${formatPeso(budget)} per guest. Try a higher budget.`
        : 'I couldn\'t find a match. Try describing the activity or your budget.',
      recommendations: [],
    };
  }

  const recommendations = top.map((c) => ({
    farmId: c.farmId,
    experienceId: c.experienceId,
    slotId: c.openSlots[0]?.slotId || '',
    reason: budget
      ? `${formatPeso(c.pricePerGuest)} per guest, within your ${formatPeso(budget)} budget.`
      : `${c.category || 'Farm experience'} at ${c.farmName}.`,
  }));

  return {
    message: matched.length
      ? 'Here are the closest matches I found:'
      : 'I couldn\'t find an exact match, but these are good options to start with:',
    recommendations,
  };
}

/* ------------------------------------------------------------------ */
/* Gemini                                                              */
/* ------------------------------------------------------------------ */

function systemPrompt(catalog, firstName) {
  return [
    'You are the AgriVisit trip planner, a friendly assistant that helps tourists in the Philippines pick farm experiences.',
    `The visitor's name is ${firstName}.`,
    'Recommend ONLY experiences from the CATALOG below. Never invent farms, experiences, prices or slots.',
    'Respect the visitor\'s budget (pricePerGuest, in pesos), interests, group and timing when they mention them.',
    'Recommend at most 3 experiences. If nothing fits, return an empty recommendations array and say so honestly.',
    'For each recommendation use the exact farmId, experienceId and (when available) a slotId from that experience\'s openSlots. Use "" for slotId if there are no open slots.',
    'Reply with strict JSON only, in this shape: {"message": string, "recommendations": [{"farmId": string, "experienceId": string, "slotId": string, "reason": string}]}',
    '"message" is 1-3 short, warm sentences. "reason" is one sentence on why it fits.',
    `CATALOG: ${JSON.stringify(summarizeForAi(catalog))}`,
  ].join('\n');
}

function sanitize(raw, catalog) {
  const byId = new Map(catalog.map((c) => [c.experienceId, c]));
  const recommendations = (Array.isArray(raw?.recommendations) ? raw.recommendations : [])
    .map((r) => {
      const exp = byId.get(String(r.experienceId));
      if (!exp) return null; // drops hallucinated experiences
      const slotOk = exp.openSlots.some((s) => s.slotId === String(r.slotId));
      return {
        farmId: exp.farmId,
        experienceId: exp.experienceId,
        slotId: slotOk ? String(r.slotId) : exp.openSlots[0]?.slotId || '',
        reason: String(r.reason || ''),
      };
    })
    .filter(Boolean)
    .slice(0, 3);
  return { message: String(raw?.message || 'Here is what I found:'), recommendations };
}

async function askGemini(history, catalog, firstName) {
  const key = String(import.meta.env.VITE_GEMINI_API_KEY || '').trim();
  if (!key || key === 'your_key_here' || key === 'your-gemini-api-key') {
    throw new Error('missing-key');
  }

  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: systemPrompt(catalog, firstName) }] },
    contents: history.slice(-8).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    })),
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.4,
      maxOutputTokens: 512,
      thinkingConfig: { thinkingLevel: 'LOW' },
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
        console.warn(`AiTripPlanner: Gemini model "${model}" failed with HTTP ${res.status}`);
        lastError = new Error(`gemini-${model}-${res.status}`);
        continue;
      }

      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || [])
        .filter((p) => !p.thought)
        .map((p) => p.text || '')
        .join('');
      const cleaned = text.replace(/^```json|^```|```$/gm, '').trim();
      return sanitize(JSON.parse(cleaned), catalog);
    } catch (err) {
      console.warn(`AiTripPlanner: Gemini model "${model}" request failed:`, err?.message || err);
      lastError = err;
    }
  }

  throw lastError || new Error('gemini-unavailable');
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

function PlannerInner() {
  const { pathname } = useLocation();
  const { user, account } = useSafeAuth();

  const [open, setOpen] = useState(false);
  const [catalogState, setCatalogState] = useState({ status: 'idle', items: [], loadedAt: 0 });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const firstName = account?.first_name || (user ? 'there' : 'there');
  const hidden =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/owner') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/pending');

  const loadCatalog = useCallback(async () => {
    setCatalogState((s) => ({ ...s, status: 'loading' }));
    try {
      const [farms, experiences, categories] = await Promise.all([
        fetchApprovedFarms(),
        fetchPublishedExperiences(),
        fetchCategories(),
      ]);
      if (experiences.error) throw experiences.error;
      setCatalogState({
        status: 'ready',
        items: buildCatalog(farms.data, experiences.data, categories.data),
        loadedAt: Date.now(),
      });
    } catch (err) {
      console.error('AiTripPlanner: could not load catalog', err);
      setCatalogState((s) => ({ ...s, status: 'error' }));
    }
  }, []);

  // Fetch live data when the drawer opens (refresh if older than 5 minutes).
  useEffect(() => {
    if (!open) return;
    const stale = Date.now() - catalogState.loadedAt > CATALOG_TTL_MS;
    if (catalogState.status === 'idle' || (catalogState.status !== 'loading' && stale)) {
      loadCatalog();
    }
    inputRef.current?.focus();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Greeting
  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          text: `Hi ${firstName}! Tell me who is going, what you enjoy and your budget per guest, and I'll suggest farm experiences you can book.`,
          recommendations: [],
        },
      ]);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const catalogById = useMemo(
    () => new Map(catalogState.items.map((c) => [c.experienceId, c])),
    [catalogState.items],
  );

  async function send(text) {
    const trimmed = text.trim();
    if (!trimmed || thinking) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    const nextHistory = [...messages.filter((m) => m.id !== 'welcome'), userMsg];
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setThinking(true);

    // Make sure we have a catalog even if the first load failed or is still running.
    let items = catalogState.items;
    if (catalogState.status !== 'ready') {
      try {
        const [farms, experiences, categories] = await Promise.all([
          fetchApprovedFarms(),
          fetchPublishedExperiences(),
          fetchCategories(),
        ]);
        if (!experiences.error) {
          items = buildCatalog(farms.data, experiences.data, categories.data);
          setCatalogState({ status: 'ready', items, loadedAt: Date.now() });
        }
      } catch (err) {
        console.error('AiTripPlanner: catalog retry failed', err);
      }
    }

    let result;
    let offline = false;
    try {
      result = await askGemini(nextHistory, items, firstName);
    } catch (err) {
      if (err.message !== 'missing-key') console.warn('AiTripPlanner: using offline fallback', err);
      offline = true;
      result = localRecommend(trimmed, items);
    }

    setMessages((m) => [
      ...m,
      {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: result.message,
        recommendations: result.recommendations,
        offline,
      },
    ]);
    setThinking(false);
  }

  if (hidden) return null;

  return (
    <>
      {!open && (
        <button
          type="button"
          className="aitp-launcher"
          onClick={() => setOpen(true)}
          aria-label="Open AI trip planner"
        >
          <span className="aitp-launcher__badge" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 2.5L14.1 8.9L20.5 11L14.1 13.1L12 19.5L9.9 13.1L3.5 11L9.9 8.9L12 2.5Z"
                fill="currentColor"
              />
              <path
                d="M19 16L19.8 18.2L22 19L19.8 19.8L19 22L18.2 19.8L16 19L18.2 18.2L19 16Z"
                fill="currentColor"
              />
            </svg>
          </span>
          <span className="aitp-launcher__label">Plan my trip</span>
          <span className="aitp-launcher__tag">AI</span>
        </button>
      )}

      {open && (
        <section className="aitp-drawer" role="dialog" aria-label="AI trip planner">
          <header className="aitp-header">
            <div>
              <h2 className="aitp-title">Trip planner</h2>
              <p className="aitp-sub">Suggestions from AgriVisit&apos;s live listings</p>
            </div>
            <button type="button" className="aitp-close" onClick={() => setOpen(false)} aria-label="Close trip planner">
              ×
            </button>
          </header>

          <div className="aitp-messages" ref={listRef} aria-live="polite">
            {catalogState.status === 'loading' && messages.length <= 1 && (
              <p className="aitp-note">Loading the latest experiences…</p>
            )}
            {catalogState.status === 'error' && (
              <p className="aitp-note">Couldn&apos;t load experiences. Check your connection and try again.</p>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`aitp-msg aitp-msg--${m.role}`}>
                <p className="aitp-bubble">{m.text}</p>

                {m.recommendations?.map((r) => {
                  const exp = catalogById.get(r.experienceId);
                  if (!exp) return null;
                  const slot = exp.openSlots.find((s) => s.slotId === r.slotId);
                  const params = new URLSearchParams({ farmId: r.farmId, experienceId: r.experienceId });
                  if (r.slotId) params.set('slotId', r.slotId);
                  return (
                    <article key={`${r.experienceId}-${r.slotId}`} className="aitp-card">
                      <h3 className="aitp-card-title">{exp.experienceName}</h3>
                      <p className="aitp-card-farm">
                        {exp.farmName}
                        {exp.location ? `, ${exp.location}` : ''}
                      </p>
                      <p className="aitp-card-meta">
                        {formatPeso(exp.pricePerGuest)} per guest
                        {exp.durationMinutes ? ` · ${formatDuration(exp.durationMinutes)}` : ''}
                      </p>
                      {slot && (
                        <p className="aitp-card-meta">
                          Next slot: {fmtDate(slot.date)} {fmtTime(slot.time)}
                          {slot.slotsLeft !== null ? ` (${slot.slotsLeft} left)` : ''}
                        </p>
                      )}
                      {r.reason && <p className="aitp-card-reason">{r.reason}</p>}
                      <Link
                        className="aitp-book"
                        to={`/checkout?${params.toString()}`}
                        onClick={() => setOpen(false)}
                      >
                        Book this experience →
                      </Link>
                    </article>
                  );
                })}

                {m.offline && m.role === 'assistant' && (
                  <p className="aitp-offline">Showing keyword matches (AI is unavailable right now).</p>
                )}
              </div>
            ))}

            {thinking && (
              <div className="aitp-msg aitp-msg--assistant" role="status" aria-live="polite">
                <div className="aitp-bubble aitp-typing">
                  <span className="aitp-typing-dots" aria-hidden="true">
                    <span className="aitp-typing-dot" />
                    <span className="aitp-typing-dot" />
                    <span className="aitp-typing-dot" />
                  </span>
                  <span className="visually-hidden">Finding experiences…</span>
                </div>
              </div>
            )}

            {messages.length <= 1 && !thinking && (
              <div className="aitp-chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="aitp-chip" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="aitp-inputrow">
            <input
              ref={inputRef}
              className="aitp-input"
              type="text"
              value={input}
              placeholder="e.g. weekend with kids, under ₱1,000"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  send(input);
                }
              }}
              aria-label="Describe your trip"
            />
            <button
              type="button"
              className="aitp-send"
              onClick={() => send(input)}
              disabled={thinking || !input.trim()}
            >
              Send
            </button>
          </div>
        </section>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Safety shell: error boundary + router check                         */
/* ------------------------------------------------------------------ */

class PlannerBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('AiTripPlanner crashed (the rest of the site is unaffected):', error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function AiTripPlanner() {
  const inRouter = useInRouterContext();
  if (!inRouter) return null;
  return (
    <PlannerBoundary>
      <PlannerInner />
    </PlannerBoundary>
  );
}