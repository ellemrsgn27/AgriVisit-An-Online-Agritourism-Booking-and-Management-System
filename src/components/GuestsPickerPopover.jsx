import { useEffect, useId, useRef, useState } from 'react';
import Icon from './Icon.jsx';

const QUICK_GUEST_OPTIONS = [
  { value: '', label: 'Any' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '4', label: '4' },
  { value: '6', label: '6+' },
];

export default function GuestsPickerPopover({
  id,
  name = 'guests',
  value = '',
  onChange,
  ariaLabel = 'Guests',
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `guests-picker-${generatedId}`;
  const dialogId = `${baseId}-popover`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const numericMatch = String(value || '').match(/\d+/);
  const guestCount = numericMatch ? Number.parseInt(numericMatch[0], 10) : 0;

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function setGuests(nextCount) {
    if (!nextCount || nextCount <= 0) {
      onChange?.('');
      return;
    }
    onChange?.(String(Math.min(20, nextCount)));
  }

  const displayLabel =
    guestCount > 0
      ? `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}`
      : 'Any group size';

  return (
    <div
      ref={rootRef}
      className={`agri-picker agri-guests${open ? ' is-open' : ''}${
        className ? ` ${className}` : ''
      }`}
    >
      {name && <input type="hidden" name={name} value={value ?? ''} />}
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label={ariaLabel}
        className="input agri-picker__input-trigger"
        onClick={() => setOpen((current) => !current)}
      >
        <span className={`agri-picker__value${guestCount === 0 ? ' is-placeholder' : ''}`}>
          {displayLabel}
        </span>
        <Icon className="input__icon" name="users" />
      </button>

      <div
        id={dialogId}
        role="dialog"
        aria-label="Select group size"
        aria-hidden={!open}
        className={`agri-popover agri-guests__popover agri-popover--right${open ? ' is-open' : ''}`}
      >
        <div className="agri-guests__row">
          <div className="agri-guests__copy">
            <strong>Visitors</strong>
            <small>Minimum available spots</small>
          </div>
          <div className="agri-guests__stepper">
            <button
              type="button"
              className="agri-guests__step-btn"
              aria-label="Decrease guests"
              disabled={guestCount <= 0}
              onClick={() => setGuests(guestCount - 1)}
            >
              <Icon name="minus" />
            </button>
            <span className="agri-guests__count" aria-live="polite">
              {guestCount > 0 ? guestCount : 'Any'}
            </span>
            <button
              type="button"
              className="agri-guests__step-btn"
              aria-label="Increase guests"
              disabled={guestCount >= 20}
              onClick={() => setGuests(guestCount + 1)}
            >
              <Icon name="plus" />
            </button>
          </div>
        </div>

        <div className="agri-guests__pills" role="group" aria-label="Quick guest presets">
          {QUICK_GUEST_OPTIONS.map((option) => {
            const isSelected =
              option.value === ''
                ? guestCount === 0
                : guestCount === Number.parseInt(option.value, 10);
            return (
              <button
                key={option.label}
                type="button"
                className={`agri-guests__pill${isSelected ? ' is-active' : ''}`}
                onClick={() => {
                  onChange?.(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
