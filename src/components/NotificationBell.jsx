import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Bell, CheckCircle2, ChevronRight } from 'lucide-react';

export default function NotificationBell({
  items = [],
  totalCount = 0,
  loading = false,
  title = 'Notifications',
  subtitle = '',
  emptyTitle = 'All caught up',
  emptyText = 'No new items need your attention right now.',
  footerLink = null,
}) {
  const [open, setOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false
  );
  const rootRef = useRef(null);
  const popoverRef = useRef(null);
  const popoverId = useId();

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

  const badgeLabel = totalCount > 99 ? '99+' : String(totalCount);

  const popoverNode = open ? (
    <div
      ref={popoverRef}
      id={popoverId}
      className="notif-popover"
      role="dialog"
      aria-label={title}
    >
      <div className="notif-popover__head">
        <div>
          <p className="notif-popover__title">{title}</p>
          {subtitle && <p className="notif-popover__sub">{subtitle}</p>}
        </div>
        {totalCount > 0 && (
          <span className="notif-popover__count">
            {totalCount} {totalCount === 1 ? 'item' : 'items'}
          </span>
        )}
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
          totalCount > 0
            ? `${title}: ${totalCount} ${totalCount === 1 ? 'unread notification' : 'unread notifications'}`
            : title
        }
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => setOpen((current) => !current)}
      >
        <Bell size={18} strokeWidth={1.9} aria-hidden="true" />
        {totalCount > 0 && (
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

