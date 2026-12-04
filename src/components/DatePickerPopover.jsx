import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { toIsoDateString } from '../lib/catalog.js';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim())) return null;
  const [y, m, d] = value.split('-').map((part) => Number.parseInt(part, 10));
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function formatDisplayDate(value) {
  const clean = String(value || '').trim();
  if (!clean) return 'Any date';
  if (clean === 'this-weekend') return 'This weekend';
  if (clean === 'next-7-days') return 'Next 7 days';
  const parsed = parseIsoDate(clean);
  if (parsed) {
    return parsed.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return clean;
}

export default function DatePickerPopover({
  id,
  name = 'date',
  value = '',
  onChange,
  availableDates = [],
  iconPosition = 'right',
  ariaLabel = 'Visit date',
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `date-picker-${generatedId}`;
  const dialogId = `${baseId}-popover`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const availableSet = useMemo(() => {
    if (availableDates instanceof Set) return availableDates;
    return new Set(availableDates || []);
  }, [availableDates]);

  const initialCursor = useMemo(() => {
    const parsed = parseIsoDate(value);
    if (parsed) return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }, [value]);

  const [viewMonth, setViewMonth] = useState(initialCursor);

  useEffect(() => {
    const parsed = parseIsoDate(value);
    if (parsed) {
      setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
  }, [value]);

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

  const todayIso = useMemo(() => toIsoDateString(new Date()), []);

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
      const dateObj = new Date(year, month, day);
      const iso = toIsoDateString(dateObj);
      cells.push({
        day,
        iso,
        isPast: iso < todayIso,
        isToday: iso === todayIso,
        isSelected: value === iso,
        hasSession: availableSet.has(iso),
      });
    }

    return cells;
  }, [viewMonth, todayIso, value, availableSet]);

  const monthHeading = viewMonth.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  function shiftMonth(delta) {
    setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  function handleSelect(nextValue) {
    onChange?.(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  }

  const displayLabel = formatDisplayDate(value);
  const hasValue = Boolean(String(value || '').trim());

  return (
    <div
      ref={rootRef}
      className={`agri-picker agri-date${open ? ' is-open' : ''}${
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
        {iconPosition === 'left' && (
          <Icon className="input__icon agri-picker__left-icon" name="calendar" />
        )}
        <span className={`agri-picker__value${!hasValue ? ' is-placeholder' : ''}`}>
          {displayLabel}
        </span>
        {iconPosition === 'right' && <Icon className="input__icon" name="calendar" />}
      </button>

      <div
        id={dialogId}
        role="dialog"
        aria-label="Choose visit date"
        aria-hidden={!open}
        className={`agri-popover agri-date__popover${open ? ' is-open' : ''}`}
      >
        <div className="agri-date__presets" role="group" aria-label="Quick date filters">
          {[
            { value: '', label: 'Any date' },
            { value: 'this-weekend', label: 'This weekend' },
            { value: 'next-7-days', label: 'Next 7 days' },
          ].map((preset) => {
            const active = (value || '') === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                className={`agri-date__preset${active ? ' is-active' : ''}`}
                onClick={() => handleSelect(preset.value)}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="agri-date__nav">
          <button
            type="button"
            className="agri-date__nav-btn"
            aria-label="Previous month"
            onClick={() => shiftMonth(-1)}
          >
            &lsaquo;
          </button>
          <span className="agri-date__month">{monthHeading}</span>
          <button
            type="button"
            className="agri-date__nav-btn"
            aria-label="Next month"
            onClick={() => shiftMonth(1)}
          >
            &rsaquo;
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
                aria-label={`${cell.iso}${cell.hasSession ? ', open sessions available' : ''}`}
                aria-pressed={cell.isSelected}
                className={`agri-date__day${cell.isSelected ? ' is-selected' : ''}${
                  cell.isToday ? ' is-today' : ''
                }${cell.isPast ? ' is-past' : ''}${cell.hasSession ? ' has-session' : ''}`}
                onClick={() => handleSelect(cell.iso)}
              >
                <span>{cell.day}</span>
                {cell.hasSession && <span className="agri-date__dot" aria-hidden="true" />}
              </button>
            ) : (
              <span key={`empty-${index}`} className="agri-date__empty" aria-hidden="true" />
            )
          )}
        </div>

        <div className="agri-date__footer">
          <span className="agri-date__legend">
            <span className="agri-date__legend-dot" aria-hidden="true" />
            Open sessions
          </span>
          <button
            type="button"
            className="agri-date__clear"
            onClick={() => handleSelect('')}
          >
            Clear date
          </button>
        </div>
      </div>
    </div>
  );
}
