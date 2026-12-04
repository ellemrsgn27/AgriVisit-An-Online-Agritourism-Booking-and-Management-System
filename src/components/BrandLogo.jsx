import { useId } from 'react';

const PIN_PATH =
  'M7.8 14.7 A9.2 9.2 0 1 1 26.2 14.7 C26.2 20.6 20.8 25.4 17 29.2 C13.2 25.4 7.8 20.6 7.8 14.7 Z';

export function BrandEmblem({ size = 34, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `agrivisit-bg-${uid}`;
  const sheenId = `agrivisit-sheen-${uid}`;
  const badgeClipId = `agrivisit-badge-clip-${uid}`;
  const pinClipId = `agrivisit-pin-clip-${uid}`;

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
            <stop offset="0%" stopColor="#183a29" />
            <stop offset="100%" stopColor="#275b41" />
          </linearGradient>
          <linearGradient id={sheenId} x1="17" y1="0" x2="17" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={badgeClipId}>
            <rect x="0.5" y="0.5" width="33" height="33" rx="10" />
          </clipPath>
          <clipPath id={pinClipId}>
            <path d={PIN_PATH} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${badgeClipId})`}>
          <rect x="0.5" y="0.5" width="33" height="33" rx="10" fill={`url(#${bgId})`} />
          <ellipse cx="17" cy="4.5" rx="16" ry="7.5" fill={`url(#${sheenId})`} />

          {/* Location Pin × Terraced Ridges */}
          <path d={PIN_PATH} fill="#d8f3e5" />

          <g clipPath={`url(#${pinClipId})`}>
            {/* Three sweeping contoured farm terrace curves */}
            <path
              d="M7 17.8 C10.8 15.8 14.4 16.4 17.6 18.1 C20.8 19.7 23.8 18.8 27 16.9 V30 H7 Z"
              fill="#a3dec0"
            />
            <path
              d="M7 20.4 C10.4 18.7 14.2 19.4 17.6 21.1 C21 22.8 24 21.8 27 19.8 V30 H7 Z"
              fill="#3f8a64"
            />
            <path
              d="M7 23.2 C10.8 21.6 14.4 22.3 17.8 23.9 C21 25.4 24 24.5 27 22.8 V30 H7 Z"
              fill="#2a6849"
            />
          </g>

          <path
            d={PIN_PATH}
            stroke="#d8f3e5"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />

          {/* 4-point terracotta compass star beacon */}
          <path
            d="M17 8.4 L17.95 11.05 L20.6 12 L17.95 12.95 L17 15.6 L16.05 12.95 L13.4 12 L16.05 11.05 Z"
            fill="#ee8449"
          />
          <circle cx="17" cy="12" r="1.05" fill="#ffb082" />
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
