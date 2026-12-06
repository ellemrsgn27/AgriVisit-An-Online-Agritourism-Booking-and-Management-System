import { useEffect, useRef, useState } from 'react';
import { X, Send, Copy } from 'lucide-react';
import { askAviAssistant, buildLocationLabel } from '../services/aviService.js';

export function AviEmblem({ size = 18, className = '' }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 20C4 13.5 7.4 9.2 13 8.4C12.5 14 8.8 18.2 4 20Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.5 20.5L10 14"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M18 2.6L18.9 5.1L21.4 6L18.9 6.9L18 9.4L17.1 6.9L14.6 6L17.1 5.1Z"
        fill="currentColor"
      />
    </svg>
  );
}

const QUICK_PROMPTS = [
  'Suggest weekend pricing',
  'Draft weekday promo',
  'Summarize booking trends',
];

export default function AviOwnerDrawer({ open, onClose, farmContext }) {
  const [messages, setMessages] = useState(() => [
    {
      id: 'avi-welcome',
      role: 'assistant',
      text: `Hi ${farmContext?.owner?.split(' ')[0] || 'there'}! I'm AVI, your farm co-pilot for ${farmContext?.name || 'your farm'}. Pick a quick prompt below or ask about pricing, promos, or booking trends.`,
    },
  ]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length !== 1 || prev[0].id !== 'avi-welcome') return prev;
      const nextText = `Hi ${farmContext?.owner?.split(' ')[0] || 'there'}! I'm AVI, your farm co-pilot for ${farmContext?.name || 'your farm'}. Pick a quick prompt below or ask about pricing, promos, or booking trends.`;
      if (prev[0].text === nextText) return prev;
      return [{ ...prev[0], text: nextText }];
    });
  }, [farmContext?.owner, farmContext?.name]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 220);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, open]);

  const messageCounterRef = useRef(0);
  const createMessageId = (prefix) => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
    messageCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${messageCounterRef.current}`;
  };

  async function sendPrompt(text) {
    const cleaned = text.trim();
    if (!cleaned || loading) return;

    const userMessage = {
      id: createMessageId('user'),
      role: 'user',
      text: cleaned,
    };
    const nextHistory = [...messages.filter((m) => m.id !== 'avi-welcome'), userMessage];
    setMessages((prev) => [...prev, userMessage]);
    setPrompt('');
    setLoading(true);

    try {
      const response = await askAviAssistant({ prompt: cleaned, farmContext, history: nextHistory });
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('avi'),
          role: 'assistant',
          text: response.reply,
          actionLabel: response.actionLabel,
          suggestedCopy: response.suggestedCopy,
        },
      ]);
    } catch (err) {
      const isSafety = err?.code === 'SAFETY_BLOCK' || err?.code === 'EMPTY_CANDIDATE';
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId('avi-err'),
          role: 'assistant',
          text: isSafety
            ? err.message
            : 'Unable to reach AVI right now. Please try your prompt again in a moment.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    sendPrompt(prompt);
  }

  async function handleCopy(messageId, text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      document.execCommand('copy');
      document.body.removeChild(helper);
    }
    setCopiedId(messageId);
    window.setTimeout(() => {
      setCopiedId((current) => (current === messageId ? null : current));
    }, 1800);
  }

  return (
    <div
      className={`avi-drawer-layer${open ? ' is-open' : ''}`}
      aria-hidden={!open}
    >
      <div className="avi-drawer__backdrop" onClick={onClose} />
      <aside
        className="avi-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="AVI Farm Owner Co-Pilot"
      >
        <header className="avi-drawer__header">
          <div className="avi-drawer__identity">
            <span className="avi-drawer__badge" aria-hidden="true">
              <AviEmblem size={20} />
            </span>
            <div>
              <h2 className="avi-drawer__title">AVI Co-Pilot</h2>
              <p className="avi-drawer__subtitle">
                {farmContext?.name || 'Farm workspace'}
                {buildLocationLabel(farmContext)
                  ? ` · ${buildLocationLabel(farmContext)}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            className="avi-drawer__close"
            type="button"
            aria-label="Close AVI drawer"
            onClick={onClose}
            tabIndex={open ? 0 : -1}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </header>

        <div className="avi-drawer__prompts" aria-label="Quick prompts">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              className="avi-chip"
              type="button"
              disabled={loading}
              tabIndex={open ? 0 : -1}
              onClick={() => sendPrompt(chip)}
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="avi-drawer__messages" aria-live="polite">
          {messages.map((message) => {
            if (message.role === 'assistant') {
              return (
                <div key={message.id} className="avi-message-row">
                  <span className="avi-msg-avatar" aria-hidden="true">
                    <AviEmblem size={15} />
                  </span>
                  <div className="avi-message avi-message--assistant">
                    <p className="avi-message__text">{message.text}</p>
                    {message.suggestedCopy && (
                      <div className="avi-suggestion">
                        <div className="avi-suggestion__head">
                          <span className="avi-suggestion__label">
                            {message.actionLabel || 'Suggested copy'}
                          </span>
                          <button
                            className={`avi-copy-button${copiedId === message.id ? ' is-copied' : ''}`}
                            type="button"
                            tabIndex={open ? 0 : -1}
                            onClick={() => handleCopy(message.id, message.suggestedCopy)}
                          >
                            {copiedId === message.id ? (
                              '✓ Copied'
                            ) : (
                              <>
                                <Copy size={14} strokeWidth={2} aria-hidden="true" />
                                Copy suggestion
                              </>
                            )}
                          </button>
                        </div>
                        <p className="avi-suggestion__copy">{message.suggestedCopy}</p>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={message.id}
                className="avi-message avi-message--user"
              >
                <p className="avi-message__text">{message.text}</p>
              </div>
            );
          })}

          {loading && (
            <div className="avi-message-row avi-message-row--thinking" role="status" aria-label="AVI is typing">
              <span className="avi-msg-avatar avi-msg-avatar--thinking" aria-hidden="true">
                <AviEmblem size={15} />
              </span>
              <div className="avi-message avi-message--assistant avi-message--typing">
                <span className="avi-typing-dots" aria-hidden="true">
                  <span className="avi-typing-dot" />
                  <span className="avi-typing-dot" />
                  <span className="avi-typing-dot" />
                </span>
                <span className="visually-hidden">AVI is typing…</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} aria-hidden="true" />
        </div>

        <form className="avi-drawer__composer" onSubmit={handleSubmit}>
          <label className="visually-hidden" htmlFor="avi-prompt-input">
            Ask AVI anything about your farm
          </label>
          <input
            ref={inputRef}
            id="avi-prompt-input"
            className="avi-drawer__input"
            type="text"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask about pricing, promos, or guest notes…"
            disabled={loading}
            tabIndex={open ? 0 : -1}
          />
          <button
            className="avi-drawer__send"
            type="submit"
            disabled={loading || !prompt.trim()}
            aria-label="Send prompt to AVI"
            tabIndex={open ? 0 : -1}
          >
            <Send size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
      </aside>
    </div>
  );
}
