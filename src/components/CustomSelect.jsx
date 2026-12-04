import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';

export default function CustomSelect({
  id,
  name,
  value,
  options = [],
  onChange,
  icon = null,
  placeholder = 'Select an option',
  variant = 'default',
  align = 'left',
  disabled = false,
  searchable,
  searchPlaceholder = 'Search...',
  ariaLabel,
  ariaLabelledBy,
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `custom-select-${generatedId}`;
  const listboxId = `${baseId}-listbox`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const searchInputRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const isSearchable =
    typeof searchable === 'boolean' ? searchable : options.length > 10;

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!isSearchable || !q) return options;
    return options.filter((option) =>
      String(option.label || '').toLowerCase().includes(q)
    );
  }, [options, isSearchable, searchQuery]);

  const selectedIndex = useMemo(
    () => filteredOptions.findIndex((option) => option.value === value),
    [filteredOptions, value]
  );

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value) || null,
    [options, value]
  );

  const [highlightedIndex, setHighlightedIndex] = useState(() =>
    selectedIndex >= 0 ? selectedIndex : 0
  );

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }

    const idx = filteredOptions.findIndex((option) => option.value === value);
    setHighlightedIndex(idx >= 0 ? idx : 0);

    if (isSearchable) {
      const frame = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    if (selectedIndex >= 0) {
      setHighlightedIndex(selectedIndex);
    } else {
      setHighlightedIndex(filteredOptions.length > 0 ? 0 : -1);
    }
  }, [searchQuery, filteredOptions.length, selectedIndex, open]);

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

  const displayLabel = selectedOption ? selectedOption.label : placeholder;

  function commitSelection(option) {
    if (disabled || !option || option.disabled) return;
    onChange?.(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleMenuNavigationKey(event, { allowSpaceToToggle = true } = {}) {
    if (disabled) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex(
          (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
    } else if (event.key === 'Home' && open && filteredOptions.length > 0 && allowSpaceToToggle) {
      event.preventDefault();
      setHighlightedIndex(0);
    } else if (event.key === 'End' && open && filteredOptions.length > 0 && allowSpaceToToggle) {
      event.preventDefault();
      setHighlightedIndex(filteredOptions.length - 1);
    } else if (event.key === 'Enter' || (allowSpaceToToggle && event.key === ' ')) {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        commitSelection(filteredOptions[highlightedIndex]);
      }
    } else if (event.key === 'Tab' && open) {
      setOpen(false);
    }
  }

  const isCompact = variant === 'compact';

  return (
    <div
      ref={rootRef}
      className={`agri-picker agri-select${open ? ' is-open' : ''}${
        isCompact ? ' agri-select--compact' : ''
      }${isSearchable ? ' agri-select--searchable' : ''}${
        disabled ? ' is-disabled' : ''
      }${className ? ` ${className}` : ''}`}
    >
      {name && <input type="hidden" name={name} value={value ?? ''} />}
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={
          open && highlightedIndex >= 0 ? `${baseId}-option-${highlightedIndex}` : undefined
        }
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        className={
          isCompact
            ? 'agri-select__trigger agri-select__trigger--compact'
            : 'input agri-picker__input-trigger'
        }
        onClick={() => !disabled && setOpen((current) => !current)}
        onKeyDown={(event) => handleMenuNavigationKey(event, { allowSpaceToToggle: true })}
      >
        {(selectedOption?.icon || icon) && (
          <Icon
            className="input__icon agri-picker__left-icon"
            name={selectedOption?.icon || icon}
          />
        )}
        <span className="agri-picker__value">{displayLabel}</span>
        <Icon className="input__icon agri-select__chevron" name="chevron" />
      </button>

      <div
        id={listboxId}
        role="listbox"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-hidden={!open}
        className={`agri-popover agri-select__menu${
          align === 'right' ? ' agri-popover--right' : ''
        }${open ? ' is-open' : ''}`}
      >
        {isSearchable && (
          <div className="agri-select__search">
            <Icon className="agri-select__search-icon" name="search" />
            <input
              ref={searchInputRef}
              type="text"
              className="agri-select__search-input"
              placeholder={searchPlaceholder}
              value={searchQuery}
              aria-label={searchPlaceholder}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => handleMenuNavigationKey(event, { allowSpaceToToggle: false })}
            />
            {searchQuery && (
              <button
                type="button"
                className="agri-select__search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            )}
          </div>
        )}

        {filteredOptions.length > 0 ? (
          filteredOptions.map((option, index) => {
            const isSelected = option.value === value;
            const isHighlighted = index === highlightedIndex;
            const isOptionDisabled = Boolean(option.disabled);
            return (
              <button
                key={option.value}
                id={`${baseId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                aria-disabled={isOptionDisabled || undefined}
                disabled={isOptionDisabled}
                tabIndex={-1}
                className={`agri-select__option${isSelected ? ' is-selected' : ''}${
                  isHighlighted && !isOptionDisabled ? ' is-highlighted' : ''
                }${isOptionDisabled ? ' is-disabled' : ''}`}
                onMouseEnter={() => !isOptionDisabled && setHighlightedIndex(index)}
                onClick={() => commitSelection(option)}
              >
                <span className="agri-select__option-label">
                  {option.icon && (
                    <Icon className="agri-select__option-icon" name={option.icon} />
                  )}
                  <span>{option.label}</span>
                </span>
                {isSelected && <Icon className="agri-select__check" name="check" />}
              </button>
            );
          })
        ) : (
          <p className="agri-select__empty">No matching options</p>
        )}
      </div>
    </div>
  );
}
