import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Icon from './Icon.jsx';
import { formatFarmLocation, parseCoordinates } from '../lib/catalog.js';
import { formatCoordsPin } from './MapPinPicker.jsx';

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildFarmPinIcon() {
  return L.divIcon({
    className: 'farm-location-map__marker-wrap',
    html: `
      <span class="farm-location-map__marker">
        <span class="farm-location-map__marker-head">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 20v-7" />
            <path d="M12 13c0-3.8-3.1-6.5-7-6.5 0 4 2.8 6.5 7 6.5Z" />
            <path d="M12 14.5c0-3.2 2.5-5.5 6.5-5.5 0 3.4-2.3 5.5-6.5 5.5Z" />
          </svg>
        </span>
        <span class="farm-location-map__marker-pulse"></span>
      </span>
    `,
    iconSize: [36, 46],
    iconAnchor: [18, 44],
    popupAnchor: [0, -40],
  });
}

export default function FarmLocationMap({ farm }) {
  const canvasRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  const coords = useMemo(() => {
    const lat = Number(farm?.latitude);
    const lng = Number(farm?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng };
    }
    const parsed = parseCoordinates(farm?.pin, farm?.province);
    return { lat: parsed.latitude, lng: parsed.longitude };
  }, [farm?.latitude, farm?.longitude, farm?.pin, farm?.province]);

  const locationLabel = formatFarmLocation(farm?.city, farm?.province);
  const coordLabel = farm?.pin?.trim() || formatCoordsPin(coords.lat, coords.lng);
  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${coords.lat},${coords.lng}`
  )}`;

  useEffect(() => {
    if (!canvasRef.current || mapRef.current) return undefined;

    const map = L.map(canvasRef.current, {
      center: [coords.lat, coords.lng],
      zoom: 13,
      zoomControl: false,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    const marker = L.marker([coords.lat, coords.lng], {
      icon: buildFarmPinIcon(),
    }).addTo(map);

    marker.bindPopup(
      `<div class="farm-location-map__popup"><strong>${escapeHtml(
        farm?.name
      )}</strong><span>${escapeHtml(locationLabel)}</span></div>`,
      { closeButton: false, offset: [0, -2] }
    );

    mapRef.current = map;
    markerRef.current = marker;

    const frameId = requestAnimationFrame(() => {
      map.invalidateSize();
    });

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(canvasRef.current);
    }

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    marker.setLatLng([coords.lat, coords.lng]);
    marker.setPopupContent(
      `<div class="farm-location-map__popup"><strong>${escapeHtml(
        farm?.name
      )}</strong><span>${escapeHtml(locationLabel)}</span></div>`
    );
    map.setView([coords.lat, coords.lng], 13, { animate: false });
  }, [coords.lat, coords.lng, farm?.name, locationLabel]);

  return (
    <section className="farm-location-map" aria-label={`Location map for ${farm?.name || 'farm'}`}>
      <div className="farm-location-map__frame">
        <div ref={canvasRef} className="farm-location-map__canvas" />
        <div className="farm-location-map__controls" aria-label="Map controls">
          <button
            type="button"
            className="farm-location-map__ctrl-btn"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn()}
          >
            <Icon name="plus" />
          </button>
          <button
            type="button"
            className="farm-location-map__ctrl-btn"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
          >
            <Icon name="minus" />
          </button>
          <button
            type="button"
            className="farm-location-map__ctrl-btn"
            aria-label="Center on farm"
            onClick={() => mapRef.current?.flyTo([coords.lat, coords.lng], 13, { duration: 0.45 })}
          >
            <Icon name="locate" />
          </button>
        </div>
      </div>

      <div className="farm-location-map__caption">
        <div className="farm-location-map__caption-meta">
          <strong className="farm-location-map__place">{locationLabel}</strong>
          <span className="farm-location-map__coords">{coordLabel}</span>
        </div>
        <a
          className="farm-location-map__directions"
          href={mapsHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          Directions ↗
        </a>
      </div>
    </section>
  );
}
