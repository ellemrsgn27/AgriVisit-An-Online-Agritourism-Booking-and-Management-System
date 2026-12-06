import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title = 'Confirm action',
  description = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !busy) {
        onCancel?.();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, busy, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="confirm-dialog__backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel?.();
        }
      }}
    >
      <section
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
      >
        <div className="confirm-dialog__head">
          <span
            className={`confirm-dialog__icon${destructive ? ' is-destructive' : ''}`}
            aria-hidden="true"
          >
            <AlertTriangle size={20} strokeWidth={2} />
          </span>
          <div className="confirm-dialog__copy">
            <h2 id="confirm-dialog-title" className="confirm-dialog__title">
              {title}
            </h2>
            {description && (
              <p id="confirm-dialog-desc" className="confirm-dialog__desc">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className="confirm-dialog__close"
            aria-label="Close confirmation dialog"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="admin-button"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`admin-button ${destructive ? 'admin-button--destructive' : 'admin-button--primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </section>
    </div>,
    document.body
  );
}
