import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Icon from './Icon.jsx';
import './FarmDiscoveryMap.css';

const DEFAULT_CENTER = [13.94, 121.16];
const DEFAULT_ZOOM = 10;

const SPROUT_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21v-9"/><path d="M12 12C12 7 8 4 4 4c0 5 3 8 8 8Z"/><path d="M12 14c0-4 3-7 8-7 0 4-3 7-8 7Z"/></svg>';

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPinPrice(price) {
  if (price == null || Number.isNaN(Number(price))) return 'View';
  return `₱${Number(price).toLocaleString('en-PH')}`;
}

function buildPinIcon(farm, { isSelected, isHovered }) {
  const classes = ['farm-map-pin'];
  if (isSelected) classes.push('is-selected');
  if (isHovered) classes.push('is-hovered');
  const priceLabel = formatPinPrice(farm.price);

  return L.divIcon({
    className: 'farm-map-marker-icon',
    html: `<span class="${classes.join(' ')}" role="button" aria-label="${escapeHtml(farm.name)}, ${escapeHtml(priceLabel)} per guest">${SPROUT_SVG}<span>${escapeHtml(priceLabel)}</span></span>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -42],
  });
}

function buildPopupContent(farm) {
  const farmPath = `/farm/${encodeURIComponent(farm.id)}`;
  const priceText =
    farm.price != null ? `₱${Number(farm.price).toLocaleString('en-PH')} <span>/ guest</span>` : 'View sessions';
  return `
    <div class="farm-map-popup">
      <h3 class="farm-map-popup__name">${escapeHtml(farm.name)}</h3>
      <p class="farm-map-popup__location">${escapeHtml(farm.location || farm.city || '')}</p>
      <div class="farm-map-popup__footer">
        <p class="farm-map-popup__price">${priceText}</p>
        <a class="farm-map-popup__link" href="${farmPath}" data-farm-link="${farmPath}">View farm</a>
      </div>
    </div>
  `;
}

export default function FarmDiscoveryMap({
  farms,
  selectedFarmId,
  hoveredFarmId,
  focusRequest,
  isVisible = true,
  onSelectFarm,
  onHoverFarm,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map());
  const navigate = useNavigate();

  const onSelectRef = useRef(onSelectFarm);
  const onHoverRef = useRef(onHoverFarm);
  onSelectRef.current = onSelectFarm;
  onHoverRef.current = onHoverFarm;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;

    const handlePopupClick = (event) => {
      const link = event.target.closest('a[data-farm-link]');
      if (!link) return;
      event.preventDefault();
      navigate(link.getAttribute('data-farm-link') || '/farm');
    };

    const container = containerRef.current;
    container.addEventListener('click', handlePopupClick);

    return () => {
      container.removeEventListener('click', handlePopupClick);
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [navigate]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentIds = new Set(farms.map((farm) => farm.id));
    for (const [id, marker] of markersRef.current.entries()) {
      if (!currentIds.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    }

    farms.forEach((farm) => {
      if (farm.latitude == null || farm.longitude == null) return;
      if (markersRef.current.has(farm.id)) return;

      const marker = L.marker([farm.latitude, farm.longitude], {
        icon: buildPinIcon(farm, {
          isSelected: farm.id === selectedFarmId,
          isHovered: farm.id === hoveredFarmId,
        }),
        zIndexOffset: farm.id === selectedFarmId ? 1000 : 0,
      }).addTo(map);

      marker.bindPopup(buildPopupContent(farm), {
        maxWidth: 260,
        closeButton: true,
      });

      marker.on('click', () => {
        onSelectRef.current?.(farm, { fromMap: true });
      });

      marker.on('mouseover', () => {
        onHoverRef.current?.(farm.id);
      });

      marker.on('mouseout', () => {
        onHoverRef.current?.(null);
      });

      markersRef.current.set(farm.id, marker);
    });
  }, [farms]);

  useEffect(() => {
    farms.forEach((farm) => {
      const marker = markersRef.current.get(farm.id);
      if (!marker) return;

      const isSelected = farm.id === selectedFarmId;
      const isHovered = farm.id === hoveredFarmId;
      const pin = marker.getElement()?.querySelector('.farm-map-pin');

      if (pin) {
        pin.classList.toggle('is-selected', isSelected);
        pin.classList.toggle('is-hovered', isHovered);
      }

      marker.setZIndexOffset(isSelected ? 1000 : isHovered ? 800 : 0);
    });
  }, [farms, selectedFarmId, hoveredFarmId]);

  const pendingFocusRef = useRef(null);

  const applyFocus = (request) => {
    const map = mapRef.current;
    if (!map || !request?.farmId) return;

    const farm = farms.find((item) => item.id === request.farmId);
    if (!farm) return;

    const targetZoom = Math.max(map.getZoom(), request.zoom ?? 11);
    map.flyTo([farm.latitude, farm.longitude], targetZoom, {
      duration: 0.65,
      easeLinearity: 0.25,
    });

    if (request.openPopup) {
      const marker = markersRef.current.get(farm.id);
      if (marker) marker.openPopup();
    }
  };

  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container || !focusRequest?.farmId) return;

    if (container.offsetParent === null) {
      pendingFocusRef.current = focusRequest;
      return;
    }

    pendingFocusRef.current = null;
    applyFocus(focusRequest);
  }, [focusRequest, farms]);

  useEffect(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container) return undefined;

    const handleResize = () => {
      if (container.offsetParent !== null) {
        requestAnimationFrame(() => {
          map.invalidateSize({ animate: false });
          if (pendingFocusRef.current) {
            const pending = pendingFocusRef.current;
            pendingFocusRef.current = null;
            applyFocus(pending);
          }
        });
      }
    };

    if (isVisible) handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isVisible, farms]);

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();
  const handleRecenter = () => {
    mapRef.current?.flyTo(DEFAULT_CENTER, DEFAULT_ZOOM, { duration: 0.65 });
  };

  return (
    <div className="farm-discovery-map">
      <div
        ref={containerRef}
        className="farm-discovery-map__canvas"
        aria-label="Interactive OpenStreetMap of verified farms in Batangas and Calabarzon"
      />

      <div className="farm-discovery-map__controls" aria-label="Map controls">
        <button
          className="farm-discovery-map__control"
          type="button"
          aria-label="Zoom in"
          onClick={handleZoomIn}
        >
          <Icon name="plus" />
        </button>
        <button
          className="farm-discovery-map__control"
          type="button"
          aria-label="Zoom out"
          onClick={handleZoomOut}
        >
          <Icon name="minus" />
        </button>
        <button
          className="farm-discovery-map__control"
          type="button"
          aria-label="Recenter map on Batangas and Calabarzon"
          onClick={handleRecenter}
        >
          <Icon name="locate" />
        </button>
      </div>

      <div className="farm-discovery-map__legend">
        <span className="farm-discovery-map__legend-dot" aria-hidden="true" />
        <span>Verified farm &middot; Price per guest</span>
      </div>
    </div>
  );
}
