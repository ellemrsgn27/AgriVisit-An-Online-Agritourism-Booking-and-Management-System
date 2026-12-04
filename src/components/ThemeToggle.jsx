import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

export default function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`theme-pill-toggle${isDark ? ' is-dark' : ''}${className ? ` ${className}` : ''}`}
      onClick={toggleTheme}
    >
      <span className="theme-pill-toggle__track" aria-hidden="true">
        <span className="theme-pill-toggle__icon theme-pill-toggle__icon--sun">
          <Sun size={13} strokeWidth={2.2} />
        </span>
        <span className="theme-pill-toggle__icon theme-pill-toggle__icon--moon">
          <Moon size={13} strokeWidth={2.2} />
        </span>
        <span className="theme-pill-toggle__thumb" />
      </span>
    </button>
  );
}
