import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Bell, Check, CheckCircle2, ChevronRight } from 'lucide-react';

const MAX_SEEN_SIGNATURES = 100;

function readSeenState(storageKey) {
  if (!storageKey || typeof window === 'undefined') {
    return { lastSeenAt: null, seenSignatures: [], numericCounts: {} };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { lastSeenAt: null, seenSignatures: [], numericCounts: {} };
    const parsed = JSON.parse(raw);
    return {
      lastSeenAt: parsed?.lastSeenAt || null,
      seenSignatures: Array.isArray(parsed?.seenSignatures)
        ? parsed.seenSignatures.slice(-MAX_SEEN_SIGNATURES)
        : [],
      numericCounts:
        parsed?.numericCounts && typeof parsed.numericCounts === 'object'
          ? parsed.numericCounts
          : {},
    };
  } catch {
    return { lastSeenAt: null, seenSignatures: [], numericCounts: {} };
  }
}

function writeSeenState(storageKey, state) {
  if (!storageKey || typeof window === 'undefined') return;
  try {
    const cappedState = {
      ...state,
      seenSignatures: Array.isArray(state?.seenSignatures)
        ? state.seenSignatures.slice(-MAX_SEEN_SIGNATURES)
        : [],
    };
    window.localStorage.setItem(storageKey, JSON.stringify(cappedState));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function getItemSignature(item) {
  if (!item) return '';
  if (item.readKey) return String(item.readKey);
  return `${item.id || ''}::${item.title || ''}::${item.description || ''}::${item.meta || ''}`;
}

function getNumericContribution(item) {
  if (!item) return null;
  if (typeof item.count === 'number') return Math.max(0, item.count);
  if (typeof item.badge === 'number') return Math.max(0, item.badge);
  return null;
}

export default function NotificationBell({
  items = [],
  totalCount = 0,
  loading = false,
  title = 'Notifications',
  subtitle = '',
  emptyTitle = 'All caught up',
  emptyText = 'No new items need your attention right now.',
  footerLink = null,
  storageKey = '',
  onMarkAllRead = null,
}) {
  const [open, setOpen] = useState(false);
  const [seenState, setSeenState] = useState(() => readSeenState(storageKey));
  const [clearedPendingLoad, setClearedPendingLoad] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false
  );
  const rootRef = useRef(null);
  const popoverRef = useRef(null);
  const popoverId = useId();

  useEffect(() => {
    setSeenState(readSeenState(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mediaQuery = window.matchMedia('(max-width: 768px)');
    const sync = () => setIsMobileViewport(mediaQuery.matches);
    sync();
    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', sync);
      return () => mediaQuery.removeEventListener('change', sync);
    }
    mediaQuery.addListener(sync);
    return () => mediaQuery.removeListener(sync);
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      const clickedRoot = rootRef.current?.contains(event.target);
      const clickedPopover = popoverRef.current?.contains(event.target);
      if (!clickedRoot && !clickedPopover) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const markAllAsRead = useCallback(
    (sourceItems = items) => {
      const seenSignatures = sourceItems
        .map(getItemSignature)
        .filter(Boolean)
        .slice(-MAX_SEEN_SIGNATURES);
      const numericCounts = {};
      sourceItems.forEach((item) => {
        const contribution = getNumericContribution(item);
        if (contribution !== null && item?.id) {
          numericCounts[item.id] = contribution;
        }
      });

      const nextState = {
        lastSeenAt: new Date().toISOString(),
        seenSignatures,
        numericCounts,
      };
      setSeenState(nextState);
      writeSeenState(storageKey, nextState);
      setClearedPendingLoad(false);

      if (typeof onMarkAllRead === 'function') {
        Promise.resolve(onMarkAllRead(nextState)).catch(() => {});
      }
    },
    [items, storageKey, onMarkAllRead]
  );

  useEffect(() => {
    if (!loading && clearedPendingLoad) {
      markAllAsRead(items);
    }
  }, [loading, clearedPendingLoad, items, markAllAsRead]);

  const unreadCount = useMemo(() => {
    if (clearedPendingLoad) return 0;
    if (!seenState.lastSeenAt) {
      return Math.max(0, Number(totalCount) || 0);
    }
    if (!items.length) return 0;

    let unseen = 0;
    items.forEach((item) => {
      const numericContribution = getNumericContribution(item);
      if (numericContribution !== null) {
        const prevCount = seenState.numericCounts?.[item.id];
        if (typeof prevCount === 'number') {
          if (numericContribution > prevCount) {
            unseen += numericContribution - prevCount;
          }
        } else {
          unseen += numericContribution;
        }
        return;
      }

      const signature = getItemSignature(item);
      if (signature && !seenState.seenSignatures.includes(signature)) {
        unseen += 1;
      }
    });

    return Math.max(0, unseen);
  }, [clearedPendingLoad, seenState, totalCount, items]);

  function handleBellClick() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      if (loading) {
        setClearedPendingLoad(true);
      } else {
        markAllAsRead(items);
      }
    }
  }

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  const popoverNode = open ? (
    <div
      ref={popoverRef}
      id={popoverId}
      className="notif-popover"
      role="dialog"
      aria-label={title}
    >
      <div className="notif-popover__head">
        <div className="notif-popover__head-copy">
          <p className="notif-popover__title">{title}</p>
          {subtitle && <p className="notif-popover__sub">{subtitle}</p>}
        </div>
        <div className="notif-popover__head-actions">
          {unreadCount > 0 ? (
            <span className="notif-popover__count">
              {unreadCount} unread
            </span>
          ) : (
            items.length > 0 && (
              <span className="notif-popover__read-pill">
                <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                Caught up
              </span>
            )
          )}
          {items.length > 0 && (
            <button
              type="button"
              className="notif-popover__mark-read"
              onClick={() => markAllAsRead(items)}
              disabled={unreadCount === 0 && Boolean(seenState.lastSeenAt)}
            >
              Mark all as read
            </button>
          )}
        </div>
      </div>

      <div className="notif-popover__body">
        {loading ? (
          <p className="notif-popover__state">Checking latest updates…</p>
        ) : items.length === 0 ? (
          <div className="notif-popover__empty">
            <CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />
            <div>
              <strong>{emptyTitle}</strong>
              <p>{emptyText}</p>
            </div>
          </div>
        ) : (
          <ul className="notif-popover__list">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={item.to}
                  className={`notif-item${item.tone ? ` notif-item--${item.tone}` : ''}`}
                  onClick={() => setOpen(false)}
                >
                  <span className="notif-item__dot" aria-hidden="true" />
                  <div className="notif-item__copy">
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                    {item.meta && <small>{item.meta}</small>}
                  </div>
                  {item.badge != null && (
                    <span className="notif-item__badge">{item.badge}</span>
                  )}
                  <ChevronRight
                    className="notif-item__chevron"
                    size={15}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {footerLink && (
        <div className="notif-popover__footer">
          <Link
            to={footerLink.to}
            className="notif-popover__footer-link"
            onClick={() => setOpen(false)}
          >
            {footerLink.label}
          </Link>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={`notif-bell${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="notif-bell__trigger"
        aria-label={
          unreadCount > 0
            ? `${title}: ${unreadCount} ${unreadCount === 1 ? 'unread notification' : 'unread notifications'}`
            : title
        }
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={handleBellClick}
      >
        <Bell size={18} strokeWidth={1.9} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="notif-bell__badge" aria-hidden="true">
            {badgeLabel}
          </span>
        )}
      </button>

      {open &&
        (isMobileViewport && typeof document !== 'undefined'
          ? createPortal(popoverNode, document.body)
          : popoverNode)}
    </div>
  );
}

