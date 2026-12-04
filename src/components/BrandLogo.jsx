import { useId } from 'react';

export function BrandEmblem({ size = 34, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `agrivisit-bg-${uid}`;
  const sheenId = `agrivisit-sheen-${uid}`;
  const clipId = `agrivisit-clip-${uid}`;

  return (
    <span
      className={`agrivisit-brand__emblem${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 34 34"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={bgId} x1="3" y1="2" x2="31" y2="33" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1c4431" />
            <stop offset="100%" stopColor="#2d6a4c" />
          </linearGradient>
          <linearGradient id={sheenId} x1="17" y1="0" x2="17" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect x="0.5" y="0.5" width="33" height="33" rx="10" />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0.5" y="0.5" width="33" height="33" rx="10" fill={`url(#${bgId})`} />
          <ellipse cx="17" cy="4.5" rx="16" ry="7.5" fill={`url(#${sheenId})`} />

          {/* Warm terracotta sun / location beacon */}
          <circle cx="24.5" cy="9" r="4.6" fill="#e87a3e" fillOpacity="0.22" />
          <circle cx="24.5" cy="9" r="2.75" fill="#e87a3e" />

          {/* Rolling terraced hills */}
          <path
            d="M-1 23.2 C7.5 18.6 16 19.2 23.8 22.6 C28.2 24.5 32 23.1 35 20.8 V35 H-1 Z"
            fill="#163928"
            fillOpacity="0.72"
          />
          <path
            d="M-1 26.4 C6.8 24.4 14 23 22.2 25.1 C28 26.6 32 25.4 35 23.8 V35 H-1 Z"
            fill="#112b1e"
          />
          <path
            d="M1.5 25.9 C8.2 24 14.6 23.2 22 25 C27 26.2 30.8 25.4 33 24.3"
            stroke="#a7dbbf"
            strokeOpacity="0.34"
            strokeWidth="1"
            strokeLinecap="round"
          />

          {/* Two-leaf sprout emerging from center furrow */}
          <path
            d="M17 24.4 V14.2"
            stroke="#d8f3e5"
            strokeWidth="2.05"
            strokeLinecap="round"
          />
          <path
            d="M16.8 19.6 C12.1 19.6 9.4 16.9 9.4 12.7 C13.7 12.7 16.8 15.3 16.8 19.6 Z"
            fill="#d8f3e5"
          />
          <path
            d="M17.2 17.4 C17.2 14.1 19.6 12.1 22.8 12.1 C22.8 15.3 20.4 17.4 17.2 17.4 Z"
            fill="#bce9d2"
          />
        </g>

        <rect
          x="0.75"
          y="0.75"
          width="32.5"
          height="32.5"
          rx="9.5"
          stroke="rgba(167, 219, 191, 0.28)"
          strokeWidth="1.2"
        />
      </svg>
    </span>
  );
}

const EMBLEM_SIZES = {
  sm: 28,
  md: 34,
  lg: 42,
};

export default function BrandLogo({
  size = 'md',
  showTagline = false,
  tone = 'auto',
  className = '',
}) {
  const iconSize = EMBLEM_SIZES[size] || EMBLEM_SIZES.md;

  return (
    <span
      className={`agrivisit-brand agrivisit-brand--${size}${
        tone === 'light' ? ' agrivisit-brand--light' : ''
      }${className ? ` ${className}` : ''}`}
    >
      <BrandEmblem size={iconSize} />
      <span className="agrivisit-brand__lockup">
        <span className="agrivisit-brand__wordmark">
          <span className="agrivisit-brand__agri">Agri</span>
          <span className="agrivisit-brand__visit">Visit</span>
        </span>
        {showTagline && (
          <span className="agrivisit-brand__tagline">FARM EXPERIENCES</span>
        )}
      </span>
    </span>
  );
}
