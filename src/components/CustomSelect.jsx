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
  ariaLabel,
  ariaLabelledBy,
  className = '',
}) {
  const generatedId = useId();
  const baseId = id || `custom-select-${generatedId}`;
  const listboxId = `${baseId}-listbox`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);

  const selectedIndex = useMemo(
    () => options.findIndex((option) => option.value === value),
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
    if (open) {
      setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
    }
  }, [open, selectedIndex]);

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

  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const displayLabel = selectedOption ? selectedOption.label : placeholder;

  function commitSelection(option) {
    if (disabled) return;
    onChange?.(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(event) {
    if (disabled) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (options.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % options.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (options.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
      }
    } else if (event.key === 'Home' && open && options.length > 0) {
      event.preventDefault();
      setHighlightedIndex(0);
    } else if (event.key === 'End' && open && options.length > 0) {
      event.preventDefault();
      setHighlightedIndex(options.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (highlightedIndex >= 0 && options[highlightedIndex]) {
        commitSelection(options[highlightedIndex]);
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
      }${disabled ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`}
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
        onKeyDown={handleTriggerKeyDown}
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
        {options.map((option, index) => {
          const isSelected = option.value === value;
          const isHighlighted = index === highlightedIndex;
          return (
            <button
              key={option.value}
              id={`${baseId}-option-${index}`}
              type="button"
              role="option"
              aria-selected={isSelected}
              tabIndex={-1}
              className={`agri-select__option${isSelected ? ' is-selected' : ''}${
                isHighlighted ? ' is-highlighted' : ''
              }`}
              onMouseEnter={() => setHighlightedIndex(index)}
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
        })}
      </div>
    </div>
  );
}
