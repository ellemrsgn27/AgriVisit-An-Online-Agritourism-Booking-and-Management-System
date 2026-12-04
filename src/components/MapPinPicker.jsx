import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Icon from './Icon.jsx';

export const PROVINCE_CENTERS = {
  Batangas: { lat: 13.9411, lng: 121.1639, zoom: 11 },
  Cavite: { lat: 14.2306, lng: 120.9744, zoom: 11 },
  Laguna: { lat: 14.1658, lng: 121.2414, zoom: 11 },
  Quezon: { lat: 13.9314, lng: 121.6172, zoom: 10 },
  Rizal: { lat: 14.6037, lng: 121.3084, zoom: 11 },
};

export function formatCoordsPin(lat, lng) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return '';
  const latDir = latNum >= 0 ? 'N' : 'S';
  const lngDir = lngNum >= 0 ? 'E' : 'W';
  return `${Math.abs(latNum).toFixed(4)}° ${latDir}, ${Math.abs(lngNum).toFixed(4)}° ${lngDir}`;
}

export function parseCoordsPin(rawValue) {
  if (!rawValue) return null;
  const match = String(rawValue).match(
    /(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*,\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?/i
  );
  if (!match) return null;
  let lat = Number.parseFloat(match[1]);
  let lng = Number.parseFloat(match[3]);
  if (match[2]?.toUpperCase() === 'S') lat = -Math.abs(lat);
  if (match[4]?.toUpperCase() === 'W') lng = -Math.abs(lng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}

function buildTerracottaPinIcon(isPinned) {
  return L.divIcon({
    className: 'map-pin-picker__marker-wrap',
    html: `
      <span class="map-pin-picker__marker${isPinned ? ' is-pinned' : ''}">
        <span class="map-pin-picker__marker-head">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 20v-7" />
            <path d="M12 13c0-3.8-3.1-6.5-7-6.5 0 4 2.8 6.5 7 6.5Z" />
            <path d="M12 14.5c0-3.2 2.5-5.5 6.5-5.5 0 3.4-2.3 5.5-6.5 5.5Z" />
          </svg>
        </span>
        <span class="map-pin-picker__marker-pulse"></span>
      </span>
    `,
    iconSize: [34, 44],
    iconAnchor: [17, 42],
  });
}

export default function MapPinPicker({
  value = '',
  province = 'Batangas',
  onChange,
  disabled = false,
}) {
  const canvasRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const disabledRef = useRef(disabled);
  const lastEmittedRef = useRef(null);

  onChangeRef.current = onChange;
  disabledRef.current = disabled;

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');

  const parsedCoords = useMemo(() => parseCoordsPin(value), [value]);
  const provinceCenter = PROVINCE_CENTERS[province] || PROVINCE_CENTERS.Batangas;
  const hasCustomPin = Boolean(parsedCoords);

  useEffect(() => {
    if (!canvasRef.current || mapRef.current) return undefined;

    const initial = parsedCoords || provinceCenter;
    const initialZoom = parsedCoords ? 14 : provinceCenter.zoom;

    const map = L.map(canvasRef.current, {
      center: [initial.lat, initial.lng],
      zoom: initialZoom,
      zoomControl: false,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    const marker = L.marker([initial.lat, initial.lng], {
      draggable: !disabledRef.current,
      icon: buildTerracottaPinIcon(Boolean(parsedCoords)),
    }).addTo(map);

    const commitPoint = (lat, lng, shouldPan = false) => {
      if (disabledRef.current) return;
      setGeoError('');
      lastEmittedRef.current = { lat, lng };
      marker.setLatLng([lat, lng]);
      marker.setIcon(buildTerracottaPinIcon(true));
      if (shouldPan) {
        map.panTo([lat, lng], { animate: true, duration: 0.35 });
      }
      onChangeRef.current?.(formatCoordsPin(lat, lng));
    };

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      commitPoint(pos.lat, pos.lng, true);
    });

    map.on('click', (event) => {
      commitPoint(event.latlng.lat, event.latlng.lng, true);
    });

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

  // Keep draggable state synced with disabled prop
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker?.dragging) return;
    if (disabled) {
      marker.dragging.disable();
    } else {
      marker.dragging.enable();
    }
  }, [disabled]);

  // Sync typed/pasted coordinates -> map pin
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !parsedCoords) return;

    marker.setIcon(buildTerracottaPinIcon(true));

    const last = lastEmittedRef.current;
    const fromSelf =
      last &&
      Math.abs(last.lat - parsedCoords.lat) < 0.0001 &&
      Math.abs(last.lng - parsedCoords.lng) < 0.0001;

    if (fromSelf) {
      lastEmittedRef.current = null;
      return;
    }

    marker.setLatLng([parsedCoords.lat, parsedCoords.lng]);
    map.flyTo([parsedCoords.lat, parsedCoords.lng], Math.max(map.getZoom(), 13), {
      duration: 0.5,
      easeLinearity: 0.25,
    });
  }, [parsedCoords]);

  // Recenter smoothly on province change when no custom pin is dropped yet
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || parsedCoords) return;

    marker.setLatLng([provinceCenter.lat, provinceCenter.lng]);
    marker.setIcon(buildTerracottaPinIcon(false));
    map.flyTo([provinceCenter.lat, provinceCenter.lng], provinceCenter.zoom, {
      duration: 0.65,
      easeLinearity: 0.25,
    });
  }, [provinceCenter.lat, provinceCenter.lng, provinceCenter.zoom, parsedCoords]);

  function handleUseCurrentLocation() {
    if (disabled || locating) return;
    setGeoError('');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Location services are not supported in this browser.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { latitude, longitude } = position.coords;
        const map = mapRef.current;
        const marker = markerRef.current;
        lastEmittedRef.current = { lat: latitude, lng: longitude };
        if (marker) {
          marker.setLatLng([latitude, longitude]);
          marker.setIcon(buildTerracottaPinIcon(true));
        }
        if (map) {
          map.flyTo([latitude, longitude], 15, { duration: 0.7, easeLinearity: 0.25 });
        }
        onChangeRef.current?.(formatCoordsPin(latitude, longitude));
      },
      (err) => {
        setLocating(false);
        if (err?.code === 1) {
          setGeoError('Location permission denied. Click the map to drop your pin manually.');
        } else {
          setGeoError('Unable to detect your location. Click the map to drop a pin.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  function handleClearPin() {
    if (disabled) return;
    setGeoError('');
    lastEmittedRef.current = null;
    onChangeRef.current?.('');
  }

  return (
    <div className={`map-pin-picker${disabled ? ' is-disabled' : ''}`}>
      <div className="map-pin-picker__frame">
        <div
          ref={canvasRef}
          className="map-pin-picker__canvas"
          role="region"
          aria-label="Interactive farm map pin picker"
        />
        <div className="map-pin-picker__zoom" aria-label="Map zoom controls">
          <button
            type="button"
            className="map-pin-picker__zoom-btn"
            aria-label="Zoom in"
            disabled={disabled}
            onClick={() => mapRef.current?.zoomIn()}
          >
            <Icon name="plus" />
          </button>
          <button
            type="button"
            className="map-pin-picker__zoom-btn"
            aria-label="Zoom out"
            disabled={disabled}
            onClick={() => mapRef.current?.zoomOut()}
          >
            <Icon name="minus" />
          </button>
        </div>
      </div>

      <div className="map-pin-picker__bar">
        <button
          type="button"
          className="map-pin-picker__locate"
          disabled={disabled || locating}
          onClick={handleUseCurrentLocation}
        >
          <Icon name="locate" />
          <span>{locating ? 'Locating…' : 'Use my current location'}</span>
        </button>

        <span className="map-pin-picker__hint">
          {hasCustomPin
            ? 'Pin placed · drag marker or click map to adjust'
            : `Showing ${province} · click map or drag pin to drop`}
        </span>

        {hasCustomPin && (
          <button
            type="button"
            className="map-pin-picker__clear"
            disabled={disabled}
            onClick={handleClearPin}
          >
            Clear pin
          </button>
        )}
      </div>

      {geoError && (
        <p className="map-pin-picker__error" role="status">
          {geoError}
        </p>
      )}
    </div>
  );
}
