import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export default function PasswordInput({ className = '', ...props }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={`password-field${className ? ` ${className}` : ''}`}>
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className="password-field__input"
      />
      <button
        type="button"
        className="password-field__toggle"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        onClick={() => setVisible((prev) => !prev)}
        disabled={props.disabled}
      >
        {visible ? (
          <EyeOff size={18} strokeWidth={1.9} aria-hidden="true" />
        ) : (
          <Eye size={18} strokeWidth={1.9} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
