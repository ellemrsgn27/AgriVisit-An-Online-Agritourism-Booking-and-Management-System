import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { toIsoDateString } from '../lib/catalog.js';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseIsoDate(value) {
  const raw = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split('-').map((part) => Number.parseInt(part, 10));
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

function formatDateTrigger(value, placeholder = 'Select date') {
  const parsed = parseIsoDate(value);
  if (!parsed) return placeholder;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function normalizeTime24(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return '';
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function formatTime12(hhMm) {
  const normalized = normalizeTime24(hhMm);
  if (!normalized) return '';
  const [hours24, minutes] = normalized.split(':').map((n) => Number.parseInt(n, 10));
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function CustomDatePicker({
  id,
  name,
  value = '',
  onChange,
  min = '',
  max = '',
  placeholder = 'Select date',
  disabled = false,
  align = 'left',
  ariaLabel = 'Choose date',
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `custom-date-${generatedId}`;
  const dialogId = `${baseId}-popover`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const todayIso = useMemo(() => toIsoDateString(new Date()), []);
  const minIso = useMemo(() => (parseIsoDate(min) ? min : ''), [min]);
  const maxIso = useMemo(() => (parseIsoDate(max) ? max : ''), [max]);

  const initialCursor = useMemo(() => {
    const parsed = parseIsoDate(value) || parseIsoDate(minIso) || new Date();
    return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
  }, [value, minIso]);

  const [viewMonth, setViewMonth] = useState(initialCursor);

  useEffect(() => {
    const parsed = parseIsoDate(value);
    if (parsed) {
      setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
  }, [value]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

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

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = toIsoDateString(new Date(year, month, day));
      const isBeforeMin = Boolean(minIso && iso < minIso);
      const isAfterMax = Boolean(maxIso && iso > maxIso);
      cells.push({
        day,
        iso,
        isToday: iso === todayIso,
        isSelected: value === iso,
        isPast: iso < todayIso,
        isDisabled: isBeforeMin || isAfterMax,
      });
    }

    return cells;
  }, [viewMonth, todayIso, value, minIso, maxIso]);

  const monthHeading = viewMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  function shiftMonth(delta) {
    setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  function handleSelect(nextIso) {
    if (disabled) return;
    onChange?.(nextIso);
    setOpen(false);
    triggerRef.current?.focus();
  }

  const canSelectToday =
    (!minIso || todayIso >= minIso) && (!maxIso || todayIso <= maxIso);

  const hasValue = Boolean(parseIsoDate(value));
  const displayLabel = formatDateTrigger(value, placeholder);

  return (
    <div
      ref={rootRef}
      className={`agri-picker agri-custom-date${open ? ' is-open' : ''}${
        disabled ? ' is-disabled' : ''
      }${className ? ` ${className}` : ''}`}
    >
      {name && <input type="hidden" name={name} value={value ?? ''} />}
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        aria-label={ariaLabel}
        className="input agri-picker__input-trigger agri-custom-picker__trigger"
        onClick={() => !disabled && setOpen((current) => !current)}
      >
        <Calendar
          className="input__icon agri-picker__left-icon"
          size={16}
          strokeWidth={2}
          aria-hidden="true"
        />
        <span className={`agri-picker__value${!hasValue ? ' is-placeholder' : ''}`}>
          {displayLabel}
        </span>
        <ChevronDown
          className="input__icon agri-select__chevron"
          size={15}
          strokeWidth={2.1}
          aria-hidden="true"
        />
      </button>

      <div
        id={dialogId}
        role="dialog"
        aria-label="Choose date"
        aria-hidden={!open}
        className={`agri-popover agri-custom-date__popover${
          align === 'right' ? ' agri-popover--right' : ''
        }${open ? ' is-open' : ''}`}
      >
        <div className="agri-date__nav">
          <button
            type="button"
            className="agri-date__nav-btn"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <span className="agri-date__month">{monthHeading}</span>
          <button
            type="button"
            className="agri-date__nav-btn"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight size={16} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="agri-date__weekdays" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="agri-date__grid" role="grid" aria-label={monthHeading}>
          {calendarDays.map((cell, index) =>
            cell ? (
              <button
                key={cell.iso}
                type="button"
                disabled={cell.isDisabled}
                aria-label={cell.iso}
                aria-pressed={cell.isSelected}
                className={`agri-date__day${cell.isSelected ? ' is-selected' : ''}${
                  cell.isToday ? ' is-today' : ''
                }${cell.isPast ? ' is-past' : ''}${cell.isDisabled ? ' is-disabled' : ''}`}
                onClick={() => handleSelect(cell.iso)}
              >
                <span>{cell.day}</span>
              </button>
            ) : (
              <span key={`empty-${index}`} className="agri-date__empty" aria-hidden="true" />
            )
          )}
        </div>

        <div className="agri-custom-date__footer">
          <button
            type="button"
            className="agri-custom-date__action"
            disabled={!canSelectToday}
            onClick={() => {
              const now = new Date();
              setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
              handleSelect(todayIso);
            }}
          >
            Today
          </button>
          <button
            type="button"
            className="agri-date__clear"
            disabled={!hasValue}
            onClick={() => handleSelect('')}
          >
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}

export function CustomTimePicker({
  id,
  name,
  value = '',
  onChange,
  stepMinutes = 30,
  startHour = 6,
  endHour = 21,
  placeholder = 'Select time',
  disabled = false,
  variant = 'default',
  align = 'left',
  ariaLabel = 'Choose time',
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `custom-time-${generatedId}`;
  const listboxId = `${baseId}-listbox`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);

  const normalizedValue = normalizeTime24(value);

  const timeOptions = useMemo(() => {
    const safeStep = Math.max(5, Number(stepMinutes) || 30);
    const startTotal = Math.max(0, Number(startHour) || 6) * 60;
    const endTotal = Math.min(23 * 60 + 55, (Number(endHour) || 21) * 60);
    const valuesSet = new Set();

    for (let totalMins = startTotal; totalMins <= endTotal; totalMins += safeStep) {
      const h = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      valuesSet.add(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    }

    if (normalizedValue) {
      valuesSet.add(normalizedValue);
    }

    return Array.from(valuesSet)
      .sort()
      .map((hhMm) => ({
        value: hhMm,
        label: formatTime12(hhMm),
      }));
  }, [stepMinutes, startHour, endHour, normalizedValue]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  useEffect(() => {
    if (!open) return undefined;

    const frame = window.requestAnimationFrame(() => {
      const selectedEl = menuRef.current?.querySelector('.agri-time__option.is-selected');
      if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
        selectedEl.scrollIntoView({ block: 'nearest' });
      }
    });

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
      window.cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleSelect(nextHhMm) {
    if (disabled) return;
    onChange?.(nextHhMm);
    setOpen(false);
    triggerRef.current?.focus();
  }

  const isCompact = variant === 'compact';
  const displayLabel = normalizedValue ? formatTime12(normalizedValue) : placeholder;

  return (
    <div
      ref={rootRef}
      className={`agri-picker agri-custom-time${isCompact ? ' agri-custom-time--compact' : ''}${
        open ? ' is-open' : ''
      }${disabled ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`}
    >
      {name && <input type="hidden" name={name} value={normalizedValue} />}
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        className={
          isCompact
            ? 'agri-custom-time__trigger--compact'
            : 'input agri-picker__input-trigger agri-custom-picker__trigger'
        }
        onClick={() => !disabled && setOpen((current) => !current)}
      >
        <Clock
          className="input__icon agri-picker__left-icon"
          size={isCompact ? 14 : 16}
          strokeWidth={2}
          aria-hidden="true"
        />
        <span className={`agri-picker__value${!normalizedValue ? ' is-placeholder' : ''}`}>
          {displayLabel}
        </span>
        <ChevronDown
          className="input__icon agri-select__chevron"
          size={isCompact ? 13 : 15}
          strokeWidth={2.1}
          aria-hidden="true"
        />
      </button>

      <div
        ref={menuRef}
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        aria-hidden={!open}
        className={`agri-popover agri-custom-time__menu${
          align === 'right' ? ' agri-popover--right' : ''
        }${open ? ' is-open' : ''}`}
      >
        {timeOptions.map((option) => {
          const isSelected = option.value === normalizedValue;
          return (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`agri-time__option${isSelected ? ' is-selected' : ''}`}
              onClick={() => handleSelect(option.value)}
            >
              <span>{option.label}</span>
              {isSelected && <Check size={14} strokeWidth={2.4} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
