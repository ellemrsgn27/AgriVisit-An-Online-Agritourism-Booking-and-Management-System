import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { formatFarmLocation } from '../lib/catalog.js';

export default function LocationPicker({
  id,
  name = 'location',
  value = '',
  onChange,
  farms = [],
  placeholder = 'Any location',
  iconPosition = 'right',
  ariaLabel = 'Location',
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `location-picker-${generatedId}`;
  const listboxId = `${baseId}-suggestions`;
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [open, setOpen] = useState(false);

  const locationOptions = useMemo(() => {
    const seen = new Set();
    const cityItems = [];
    const provinceItems = [];

    farms.forEach((farm) => {
      const formatted = formatFarmLocation(farm.city, farm.province);
      if (formatted && !seen.has(formatted.toLowerCase())) {
        seen.add(formatted.toLowerCase());
        cityItems.push({ value: formatted, label: formatted, kind: 'Town / area' });
      }
      const province = String(farm.province || '').trim();
      if (province && !seen.has(province.toLowerCase())) {
        seen.add(province.toLowerCase());
        provinceItems.push({ value: province, label: province, kind: 'Province' });
      }
    });

    cityItems.sort((a, b) => a.label.localeCompare(b.label));
    provinceItems.sort((a, b) => a.label.localeCompare(b.label));
    return [...cityItems, ...provinceItems];
  }, [farms]);

  const filteredOptions = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (!query) return locationOptions;
    const matches = locationOptions.filter((option) =>
      option.label.toLowerCase().includes(query)
    );
    return matches.length > 0 ? matches : locationOptions;
  }, [locationOptions, value]);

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
        inputRef.current?.blur();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function selectLocation(nextValue) {
    onChange?.(nextValue);
    setOpen(false);
  }

  return (
    <div
      ref={rootRef}
      className={`agri-picker agri-location${open ? ' is-open' : ''}${
        className ? ` ${className}` : ''
      }`}
    >
      <div className="input">
        {iconPosition === 'left' && <Icon className="input__icon agri-picker__left-icon" name="pin" />}
        <input
          ref={inputRef}
          className="input__control"
          id={baseId}
          name={name}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-label={ariaLabel}
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            onChange?.(event.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && !open) {
              setOpen(true);
            } else if (event.key === 'Tab') {
              setOpen(false);
            }
          }}
        />
        {value.trim() && (
          <button
            type="button"
            className="agri-picker__clear"
            aria-label="Clear location"
            onClick={() => {
              onChange?.('');
              inputRef.current?.focus();
              setOpen(true);
            }}
          >
            &times;
          </button>
        )}
        {iconPosition === 'right' && <Icon className="input__icon" name="pin" />}
      </div>

      <div
        id={listboxId}
        role="listbox"
        aria-label="Suggested farm locations"
        aria-hidden={!open}
        className={`agri-popover agri-location__menu${open ? ' is-open' : ''}`}
      >
        <button
          type="button"
          role="option"
          aria-selected={!value.trim()}
          className={`agri-location__option${!value.trim() ? ' is-selected' : ''}`}
          onClick={() => selectLocation('')}
        >
          <span className="agri-location__option-main">
            <span className="agri-location__pin" aria-hidden="true">
              <Icon name="pin" />
            </span>
            <span>
              <strong>Any location</strong>
              <small>All verified farms</small>
            </span>
          </span>
          {!value.trim() && <Icon className="agri-select__check" name="check" />}
        </button>

        {filteredOptions.length > 0 && <div className="agri-popover__divider" />}

        {filteredOptions.map((option) => {
          const isSelected = value.trim().toLowerCase() === option.value.toLowerCase();
          return (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`agri-location__option${isSelected ? ' is-selected' : ''}`}
              onClick={() => selectLocation(option.value)}
            >
              <span className="agri-location__option-main">
                <span className="agri-location__pin" aria-hidden="true">
                  <Icon name="pin" />
                </span>
                <span>
                  <strong>{option.label}</strong>
                  <small>{option.kind}</small>
                </span>
              </span>
              {isSelected && <Icon className="agri-select__check" name="check" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
