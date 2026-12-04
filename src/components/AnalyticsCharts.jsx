import { useState } from 'react';
import { formatPeso } from '../lib/catalog.js';

function formatAxisPeso(amount) {
  const value = Number(amount) || 0;
  if (value === 0) return '₱0';
  if (value >= 1_000_000) {
    const m = value / 1_000_000;
    return `₱${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (value >= 10_000) {
    const k = value / 1_000;
    return `₱${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return formatPeso(value);
}

function formatCompactPeso(amount) {
  const value = Number(amount) || 0;
  if (value >= 100_000) {
    const k = value / 1_000;
    return `₱${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return formatPeso(value);
}

function computeNiceMax(maxAmount) {
  if (!maxAmount || maxAmount <= 0) return 1000;
  const magnitude = 10 ** Math.floor(Math.log10(maxAmount));
  const normalized = maxAmount / magnitude;
  let niceFactor = 1;
  if (normalized <= 1) niceFactor = 1;
  else if (normalized <= 1.5) niceFactor = 1.5;
  else if (normalized <= 2) niceFactor = 2;
  else if (normalized <= 3) niceFactor = 3;
  else if (normalized <= 5) niceFactor = 5;
  else if (normalized <= 8) niceFactor = 8;
  else niceFactor = 10;
  return Math.ceil((niceFactor * magnitude) / 100) * 100;
}

function parseMonthDate(raw) {
  if (!raw) return null;
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    const [year, month, day] = raw.trim().split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Aggregates bookings by calendar month and pads to at least a 6-month
 * contiguous timeline ending on the latest active month.
 */
export function buildSixMonthSeries(
  bookings = [],
  {
    getDate = (booking) => booking.slotDate || booking.createdAt,
    getAmount = (booking) => Number(booking.total) || 0,
  } = {}
) {
  const byMonth = new Map();

  bookings.forEach((booking) => {
    const date = parseMonthDate(getDate(booking));
    if (!date) return;
    const year = date.getFullYear();
    const monthIndex = date.getMonth();
    const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    const existing = byMonth.get(key) || { year, monthIndex, amount: 0, count: 0 };
    existing.amount += Number(getAmount(booking)) || 0;
    existing.count += 1;
    byMonth.set(key, existing);
  });

  if (byMonth.size === 0) {
    return [];
  }

  const sortedKeys = Array.from(byMonth.keys()).sort();
  const earliest = byMonth.get(sortedKeys[0]);
  const latest = byMonth.get(sortedKeys[sortedKeys.length - 1]);

  const earliestMonthNum = earliest.year * 12 + earliest.monthIndex;
  const latestMonthNum = latest.year * 12 + latest.monthIndex;
  const spanMonths = latestMonthNum - earliestMonthNum + 1;

  const startMonthNum = spanMonths < 6 ? latestMonthNum - 5 : Math.max(earliestMonthNum, latestMonthNum - 11);

  const series = [];
  for (let m = startMonthNum; m <= latestMonthNum; m += 1) {
    const year = Math.floor(m / 12);
    const monthIndex = ((m % 12) + 12) % 12;
    const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    const bucket = byMonth.get(key);
    const date = new Date(year, monthIndex, 1);
    series.push({
      key,
      label: date.toLocaleDateString('en-PH', { month: 'short', year: '2-digit' }),
      fullLabel: date.toLocaleDateString('en-PH', { month: 'long', year: 'numeric' }),
      amount: bucket?.amount || 0,
      count: bucket?.count || 0,
    });
  }

  return series;
}

export function MonthlyBarChart({
  series = [],
  ariaLabel = 'Monthly booking value',
  emptyText = 'No monthly records for this period yet.',
}) {
  const [activeKey, setActiveKey] = useState(null);

  if (!series || series.length === 0) {
    return <p className="console-card__text">{emptyText}</p>;
  }

  const maxRaw = Math.max(...series.map((item) => item.amount), 0);
  const scaleMax = computeNiceMax(maxRaw);
  const midValue = scaleMax / 2;
  const gridTicks = [
    { id: 'max', label: formatAxisPeso(scaleMax), position: 100 },
    { id: 'mid', label: formatAxisPeso(midValue), position: 50 },
    { id: 'zero', label: '₱0', position: 0 },
  ];

  return (
    <div className="agri-bar-chart" role="img" aria-label={ariaLabel}>
      <div className="agri-bar-chart__canvas">
        <div className="agri-bar-chart__y-axis" aria-hidden="true">
          {gridTicks.map((tick) => (
            <span key={tick.id} className="agri-bar-chart__y-tick">
              {tick.label}
            </span>
          ))}
        </div>

        <div className="agri-bar-chart__plot">
          <div className="agri-bar-chart__gridlines" aria-hidden="true">
            <span className="agri-bar-chart__gridline" />
            <span className="agri-bar-chart__gridline" />
            <span className="agri-bar-chart__gridline agri-bar-chart__gridline--base" />
          </div>

          <div
            className="agri-bar-chart__bars"
            style={{ '--bar-cols': series.length }}
          >
            {series.map((item) => {
              const hasValue = item.amount > 0;
              const pct = hasValue
                ? Math.max(8, Math.min(100, Math.round((item.amount / scaleMax) * 100)))
                : 0;
              const isActive = activeKey === item.key;

              return (
                <div
                  key={item.key}
                  className={`agri-bar-chart__col${hasValue ? ' is-filled' : ' is-zero'}${
                    isActive ? ' is-hovered' : ''
                  }`}
                  tabIndex={0}
                  onMouseEnter={() => setActiveKey(item.key)}
                  onMouseLeave={() => setActiveKey((curr) => (curr === item.key ? null : curr))}
                  onFocus={() => setActiveKey(item.key)}
                  onBlur={() => setActiveKey((curr) => (curr === item.key ? null : curr))}
                >
                  {isActive && (
                    <div className="agri-bar-chart__tooltip" role="tooltip">
                      <strong>{item.fullLabel}</strong>
                      <span>
                        {formatPeso(item.amount)} &middot; {item.count}{' '}
                        {item.count === 1 ? 'booking' : 'bookings'}
                      </span>
                    </div>
                  )}

                  <div className="agri-bar-chart__bar-area">
                    {hasValue && (
                      <span className="agri-bar-chart__value-pill">
                        {formatCompactPeso(item.amount)}
                      </span>
                    )}
                    <span
                      className="agri-bar-chart__bar"
                      style={{ height: hasValue ? `${pct}%` : '3px' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="agri-bar-chart__x-row">
        <span className="agri-bar-chart__x-spacer" aria-hidden="true" />
        <div
          className="agri-bar-chart__x-labels"
          style={{ '--bar-cols': series.length }}
        >
          {series.map((item) => (
            <span
              key={item.key}
              className={`agri-bar-chart__x-label${item.amount > 0 ? ' is-active' : ''}`}
            >
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const PAYMENT_SEGMENT_CLASS = {
  gcash: 'agri-donut__seg--gcash',
  maya: 'agri-donut__seg--maya',
  cash: 'agri-donut__seg--cash',
};

export function PaymentDonutChart({
  items = [],
  ariaLabel = 'Revenue by payment method',
  emptyText = 'No confirmed or completed payments in this range yet.',
}) {
  const [hoveredKey, setHoveredKey] = useState(null);

  const totalAmount = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const totalCount = items.reduce((sum, item) => sum + (Number(item.count) || 0), 0);

  if (totalAmount <= 0 && totalCount <= 0) {
    return <p className="console-card__text">{emptyText}</p>;
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let runningFraction = 0;

  const segments = items.map((item) => {
    const amount = Number(item.amount) || 0;
    const count = Number(item.count) || 0;
    const fraction = totalAmount > 0 ? amount / totalAmount : totalCount > 0 ? count / totalCount : 0;
    const pct = Math.round(fraction * 100);
    const dashLength = fraction * circumference;
    const dashOffset = -runningFraction * circumference;
    runningFraction += fraction;

    return {
      ...item,
      amount,
      count,
      fraction,
      pct,
      dashLength,
      dashOffset,
      toneClass: PAYMENT_SEGMENT_CLASS[item.key] || 'agri-donut__seg--gcash',
    };
  });

  const activeSegment = segments.find((seg) => seg.key === hoveredKey) || null;
  const centerLabel = activeSegment ? activeSegment.label : 'Total volume';
  const centerAmount = activeSegment ? activeSegment.amount : totalAmount;
  const centerCount = activeSegment ? activeSegment.count : totalCount;

  return (
    <div className="agri-donut" role="img" aria-label={ariaLabel}>
      <div className="agri-donut__visual">
        <svg className="agri-donut__svg" viewBox="0 0 180 180" aria-hidden="true">
          <circle
            className="agri-donut__track"
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            strokeWidth="22"
          />
          {segments
            .filter((seg) => seg.fraction > 0)
            .map((seg) => {
              const isDimmed = hoveredKey && hoveredKey !== seg.key;
              return (
                <circle
                  key={seg.key}
                  className={`agri-donut__segment ${seg.toneClass}${isDimmed ? ' is-dimmed' : ''}`}
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  strokeWidth={hoveredKey === seg.key ? 25 : 22}
                  strokeDasharray={`${Math.max(seg.dashLength - 2, 0)} ${circumference}`}
                  strokeDashoffset={seg.dashOffset}
                  transform="rotate(-90 90 90)"
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                />
              );
            })}
        </svg>

        <div className="agri-donut__center">
          <span className="agri-donut__center-label">{centerLabel}</span>
          <strong className="agri-donut__center-value">{formatCompactPeso(centerAmount)}</strong>
          <span className="agri-donut__center-sub">
            {centerCount} {centerCount === 1 ? 'booking' : 'bookings'}
          </span>
        </div>
      </div>

      <ul className="agri-donut__legend">
        {segments.map((seg) => (
          <li
            key={seg.key}
            className={`agri-donut__legend-item${hoveredKey === seg.key ? ' is-active' : ''}`}
            onMouseEnter={() => setHoveredKey(seg.key)}
            onMouseLeave={() => setHoveredKey(null)}
          >
            <span className={`agri-donut__swatch ${seg.toneClass}`} aria-hidden="true" />
            <div className="agri-donut__legend-main">
              <strong>{seg.label}</strong>
              <small>
                {seg.count} {seg.count === 1 ? 'transaction' : 'transactions'}
              </small>
            </div>
            <div className="agri-donut__legend-stats">
              <strong>{formatPeso(seg.amount)}</strong>
              <span>{seg.pct}%</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
