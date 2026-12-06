import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, LogOut } from 'lucide-react';

export default function ProfileMenu({
  initials = 'AV',
  name = 'AgriVisit member',
  email = '',
  roleLabel = 'Account',
  links = [],
  onSignOut,
  variant = 'public',
  showName = false,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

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

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  async function handleLogoutClick() {
    setOpen(false);
    if (typeof onSignOut === 'function') {
      await onSignOut();
    }
  }

  return (
    <div className={`profile-menu profile-menu--${variant}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`profile-menu__trigger${open ? ' is-open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${name} account menu`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="profile-menu__avatar" aria-hidden="true">
          {initials}
        </span>
        {showName && <span className="profile-menu__name">{name}</span>}
        <ChevronDown
          size={14}
          strokeWidth={2.2}
          className="profile-menu__chevron"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={menuId}
          className="profile-menu__dropdown"
          role="menu"
          aria-label="Account options"
        >
          <div className="profile-menu__header">
            <div className="profile-menu__identity">
              <strong className="profile-menu__full-name">{name}</strong>
              {email && <span className="profile-menu__email">{email}</span>}
            </div>
            <span className="profile-menu__role-badge">{roleLabel}</span>
          </div>

          {links.length > 0 && (
            <div className="profile-menu__section">
              {links.map((item) => {
                const ItemIcon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    role="menuitem"
                    className="profile-menu__item"
                    onClick={() => setOpen(false)}
                  >
                    {ItemIcon && <ItemIcon size={15} strokeWidth={1.9} aria-hidden="true" />}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}

          <div className="profile-menu__divider" role="separator" />

          <button
            type="button"
            role="menuitem"
            className="profile-menu__item profile-menu__item--logout"
            onClick={handleLogoutClick}
          >
            <LogOut size={15} strokeWidth={2} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      )}
    </div>
  );
}
