import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import jsQR from 'jsqr';
import { Camera, CameraOff, Check, Upload } from 'lucide-react';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import {
  checkInTicket,
  completeBooking,
  fetchOwnerWorkspace,
} from '../../lib/owner.js';

const CAMERA_UNAVAILABLE_MSG =
  'Camera unavailable — upload a QR pass image or enter the ticket code on the right';

function normalizeLookupInput(rawValue = '') {
  const trimmed = String(rawValue).trim();
  if (!trimmed) return '';

  if (/^AGV-PASS:\s*/i.test(trimmed)) {
    const stripped = trimmed.replace(/^AGV-PASS:\s*/i, '').trim();
    if (stripped) return stripped.toUpperCase();
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const candidate =
        parsed?.code ||
        parsed?.ticketCode ||
        parsed?.ticket_code ||
        parsed?.ref ||
        parsed?.bookingRef ||
        parsed?.booking_ref;
      if (candidate) return String(candidate).replace(/^AGV-PASS:\s*/i, '').trim().toUpperCase();
    } catch {
      // Fall through to URL / pattern matching
    }
  }

  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    /[?&](ticket|code|ref)=/i.test(trimmed)
  ) {
    try {
      const parsedUrl = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('/') ? trimmed : `/${trimmed}`, 'https://agrivisit.local');
      const queryTicket =
        parsedUrl.searchParams.get('ticket') ||
        parsedUrl.searchParams.get('code') ||
        parsedUrl.searchParams.get('ref');
      if (queryTicket) {
        return String(queryTicket).replace(/^AGV-PASS:\s*/i, '').trim().toUpperCase();
      }
    } catch {
      // Fall through to pattern matching
    }
  }

  const ticketMatch = trimmed.match(/TKT-AGV-[A-Z0-9-]+/i);
  if (ticketMatch) return ticketMatch[0].toUpperCase();

  const refMatch = trimmed.match(/AGV-[A-Z0-9-]+/i);
  if (refMatch) return refMatch[0].toUpperCase();

  return trimmed.toUpperCase();
}

function createNativeQrDetector() {
  if (typeof window === 'undefined' || typeof window.BarcodeDetector !== 'function') {
    return null;
  }
  try {
    return new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

function formatCheckedInTime(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-PH', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

async function decodeImageFile(file) {
  const detector = createNativeQrDetector();
  if (detector && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const results = await detector.detect(bitmap);
        const match = results?.find((item) => item?.rawValue);
        if (match?.rawValue) {
          return match.rawValue;
        }
      } finally {
        bitmap.close?.();
      }
    } catch {
      // Fall back to jsQR decoding below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const naturalWidth = img.naturalWidth || img.width;
        const naturalHeight = img.naturalHeight || img.height;
        if (!naturalWidth || !naturalHeight) {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
          return;
        }

        const attempts = [1600, 960, 560];
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        for (const maxDim of attempts) {
          const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
          const width = Math.max(1, Math.round(naturalWidth * scale));
          const height = Math.max(1, Math.round(naturalHeight * scale));
          canvas.width = width;
          canvas.height = height;
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          const decoded = jsQR(imageData.data, width, height, {
            inversionAttempts: 'attemptBoth',
          });
          if (decoded?.data) {
            URL.revokeObjectURL(objectUrl);
            resolve(decoded.data);
            return;
          }
        }

        URL.revokeObjectURL(objectUrl);
        resolve(null);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image file.'));
    };

    img.src = objectUrl;
  });
}

export default function OwnerQrCheckinPage() {
  const { account } = useAuth();
  const [searchParams] = useSearchParams();
  const ticketParam =
    searchParams.get('ticket') || searchParams.get('code') || searchParams.get('ref') || '';

  const [farm, setFarm] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState(() => normalizeLookupInput(ticketParam));
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [noteTone, setNoteTone] = useState('info');
  const [checkingIn, setCheckingIn] = useState(false);
  const [verificationHighlighted, setVerificationHighlighted] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [decodingImage, setDecodingImage] = useState(false);
  const [scanSuccessLabel, setScanSuccessLabel] = useState('');

  const isMountedRef = useRef(true);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const scanBusyRef = useRef(false);
  const fileInputRef = useRef(null);
  const verifyFormRef = useRef(null);
  const verifyButtonRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const scrollTimerRef = useRef(null);
  const autoVerifiedParamRef = useRef('');
  const farmRef = useRef(null);
  const rowsRef = useRef([]);
  const lastScanRef = useRef({ value: '', at: 0 });

  useEffect(() => {
    farmRef.current = farm;
  }, [farm]);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    scanBusyRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (isMountedRef.current) {
      setCameraActive(false);
      setCameraStarting(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopCamera();
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (scrollTimerRef.current) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, [stopCamera]);

  const triggerVerificationHighlight = useCallback(() => {
    setVerificationHighlighted(true);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setVerificationHighlighted(false);
      }
    }, 2200);
  }, []);

  const scrollToVerifyPass = useCallback(() => {
    triggerVerificationHighlight();
    if (scrollTimerRef.current) {
      window.clearTimeout(scrollTimerRef.current);
    }

    window.requestAnimationFrame(() => {
      scrollTimerRef.current = window.setTimeout(() => {
        if (!isMountedRef.current) return;
        const target = verifyButtonRef.current || verifyFormRef.current;
        if (!target) return;
        const rect = target.getBoundingClientRect();
        const absoluteTop = window.scrollY + rect.top - Math.max(96, window.innerHeight * 0.35);
        window.scrollTo({ top: Math.max(0, absoluteTop), behavior: 'smooth' });
        if (typeof target.focus === 'function') {
          target.focus({ preventScroll: true });
        }
      }, 180);
    });
  }, [triggerVerificationHighlight]);

  const verifyCode = useCallback((rawInput, sourceLabel = '', bookingList = null) => {
    const query = normalizeLookupInput(rawInput);
    if (!query) {
      setNote('Enter a ticket code (TKT-AGV-*) or booking reference (AGV-*).');
      setNoteTone('error');
      return false;
    }

    setCode(query);

    const activeFarmId = farmRef.current?.id || null;
    const rawSearchRows = Array.isArray(bookingList) ? bookingList : rowsRef.current;
    const farmScopedRows = activeFarmId
      ? rawSearchRows.filter((booking) => !booking.farmId || booking.farmId === activeFarmId)
      : rawSearchRows;

    const found = farmScopedRows.find(
      (booking) =>
        booking.ref.toUpperCase() === query ||
        (booking.ticket?.code && booking.ticket.code.toUpperCase() === query)
    );

    if (!found) {
      setSelectedId(null);
      setNote('Invalid ticket for this farm.');
      setNoteTone('error');
      return false;
    }

    setSelectedId(found.id);
    const prefix = sourceLabel ? `${sourceLabel}: ` : '';
    if (found.status === 'checked_in' || found.status === 'completed' || found.ticket?.usedAt) {
      setNote(
        `${prefix}Already checked in${
          found.checkedInAt || found.ticket?.usedAt
            ? ` on ${formatCheckedInTime(found.checkedInAt || found.ticket?.usedAt)}`
            : ''
        }.`
      );
      setNoteTone('warning');
    } else if (found.status === 'confirmed' && found.ticket) {
      setNote(`${prefix}Valid pass found. Review details below and tap "Confirm guest check-in".`);
      setNoteTone('success');
    } else if (found.status === 'pending') {
      setNote(
        `${prefix}This booking is still awaiting host confirmation. Confirm it in Bookings first.`
      );
      setNoteTone('warning');
    } else {
      setNote(`${prefix}Pass is not valid (${found.status}).`);
      setNoteTone('error');
    }
    return true;
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (!isMountedRef.current) return;
    if (error) {
      setLoadError(sanitizeErrorMessage(error, 'We could not load gate passes right now.'));
      setLoading(false);
      return;
    }

    setFarm(data.farm);
    farmRef.current = data.farm;
    const loadedBookings = (data.bookings || []).filter(
      (booking) => !data.farm?.id || !booking.farmId || booking.farmId === data.farm.id
    );
    rowsRef.current = loadedBookings;
    setRows(loadedBookings);
    setSelectedId((current) => {
      if (current && loadedBookings.some((item) => item.id === current)) return current;
      const firstActive = loadedBookings.find(
        (item) =>
          item.status === 'confirmed' ||
          item.status === 'checked_in' ||
          item.status === 'completed'
      );
      return firstActive?.id || null;
    });
    setLoading(false);
  }, [account?.id]);

  useEffect(() => {
    let active = true;

    async function run() {
      if (!account?.id) return;
      setLoading(true);
      setLoadError('');
      const { data, error } = await fetchOwnerWorkspace(account.id);
      if (!active) return;
      if (error) {
        setLoadError(sanitizeErrorMessage(error, 'We could not load gate passes right now.'));
        setLoading(false);
        return;
      }

      setFarm(data.farm);
      farmRef.current = data.farm;
      const loadedBookings = (data.bookings || []).filter(
        (booking) => !data.farm?.id || !booking.farmId || booking.farmId === data.farm.id
      );
      rowsRef.current = loadedBookings;
      setRows(loadedBookings);

      const normalizedParam = normalizeLookupInput(ticketParam);
      if (!normalizedParam) {
        const firstActive = loadedBookings.find(
          (item) =>
            item.status === 'confirmed' ||
            item.status === 'checked_in' ||
            item.status === 'completed'
        );
        if (firstActive) {
          setSelectedId(firstActive.id);
          setCode(firstActive.ticket?.code || firstActive.ref);
        }
      }
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (loading || loadError || !farm) return;
    const normalizedParam = normalizeLookupInput(ticketParam);
    if (!normalizedParam) return;
    if (autoVerifiedParamRef.current === normalizedParam) return;

    autoVerifiedParamRef.current = normalizedParam;
    setScanSuccessLabel(`Loaded ${normalizedParam}`);
    verifyCode(ticketParam, 'QR pass', rowsRef.current);
    scrollToVerifyPass();
  }, [loading, loadError, farm, ticketParam, verifyCode, scrollToVerifyPass]);

  const startCamera = useCallback(async () => {
    if (cameraStarting || cameraActive) return;
    setCameraError('');
    setScanSuccessLabel('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(CAMERA_UNAVAILABLE_MSG);
      return;
    }

    setCameraStarting(true);
    let stream = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      if (!isMountedRef.current) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      setCameraActive(true);
      setCameraStarting(false);

      const nativeDetector = createNativeQrDetector();

      window.requestAnimationFrame(() => {
        if (!isMountedRef.current) return;
        const video = videoRef.current;
        if (!video || !streamRef.current) return;
        video.srcObject = streamRef.current;
        video.play().catch(() => {});

        if (scanTimerRef.current) {
          window.clearInterval(scanTimerRef.current);
        }

        scanTimerRef.current = window.setInterval(async () => {
          if (scanBusyRef.current || !isMountedRef.current) return;
          const activeVideo = videoRef.current;
          const canvas = canvasRef.current;
          if (!activeVideo || !canvas || activeVideo.readyState < 2) return;
          const width = activeVideo.videoWidth;
          const height = activeVideo.videoHeight;
          if (!width || !height) return;

          scanBusyRef.current = true;
          try {
            let decodedText = '';

            if (nativeDetector) {
              try {
                const barcodes = await nativeDetector.detect(activeVideo);
                const match = barcodes?.find((item) => item?.rawValue);
                if (match?.rawValue) {
                  decodedText = match.rawValue;
                }
              } catch {
                // Fall back to jsQR below
              }
            }

            if (!decodedText) {
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(activeVideo, 0, 0, width, height);
                const imageData = ctx.getImageData(0, 0, width, height);
                const decoded = jsQR(imageData.data, width, height, {
                  inversionAttempts: 'dontInvert',
                });
                if (decoded?.data) {
                  decodedText = decoded.data;
                }
              }
            }

            if (decodedText && isMountedRef.current) {
              const normalized = normalizeLookupInput(decodedText);
              const now = Date.now();
              if (
                normalized &&
                (lastScanRef.current.value !== normalized || now - lastScanRef.current.at > 2500)
              ) {
                lastScanRef.current = { value: normalized, at: now };
                setScanSuccessLabel(`Scanned ${normalized}`);
                verifyCode(decodedText, 'Camera scan');
                stopCamera();
                scrollToVerifyPass();
              }
            }
          } finally {
            scanBusyRef.current = false;
          }
        }, 250);
      });
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      stopCamera();
      if (isMountedRef.current) {
        setCameraError(CAMERA_UNAVAILABLE_MSG);
      }
    }
  }, [cameraActive, cameraStarting, stopCamera, verifyCode, scrollToVerifyPass]);

  async function handleUploadQrImage(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setCameraError('');
    setScanSuccessLabel('');
    setDecodingImage(true);
    try {
      const decoded = await decodeImageFile(file);
      if (!isMountedRef.current) return;
      if (!decoded) {
        setCameraError(
          'No QR code detected in that image — try a clearer pass screenshot or enter the code on the right.'
        );
        return;
      }
      const normalized = normalizeLookupInput(decoded);
      setScanSuccessLabel(`Decoded ${normalized}`);
      verifyCode(decoded, 'Image scan');
      stopCamera();
      scrollToVerifyPass();
    } catch {
      if (isMountedRef.current) {
        setCameraError(
          'Could not read that image file — try a PNG or JPG screenshot of the QR pass.'
        );
      }
    } finally {
      if (isMountedRef.current) {
        setDecodingImage(false);
      }
    }
  }

  const selected = rows.find((booking) => booking.id === selectedId) || null;
  const gateBookings = rows.filter(
    (booking) =>
      booking.status === 'confirmed' ||
      booking.status === 'checked_in' ||
      booking.status === 'completed'
  );
  const checkedInCount = gateBookings.filter(
    (booking) =>
      booking.status === 'checked_in' ||
      booking.status === 'completed' ||
      Boolean(booking.ticket?.usedAt)
  ).length;

  function handleLookup(event) {
    event.preventDefault();
    setScanSuccessLabel('');
    verifyCode(code);
    scrollToVerifyPass();
  }

  async function handleCheckIn() {
    if (!selected || !farm?.id || checkingIn) return;

    if (selected.farmId && selected.farmId !== farm.id) {
      setNote('Invalid ticket for this farm.');
      setNoteTone('error');
      return;
    }

    if (
      selected.status === 'checked_in' ||
      selected.status === 'completed' ||
      selected.ticket?.usedAt
    ) {
      setNote(`${selected.guestName} is already checked in.`);
      setNoteTone('warning');
      return;
    }
    if (selected.status !== 'confirmed') {
      setNote(`Only confirmed bookings can be checked in (current status: ${selected.status}).`);
      setNoteTone('error');
      return;
    }

    setCheckingIn(true);
    setNote('');

    const result = selected.ticket?.id
      ? await checkInTicket(selected.ticket.id, farm.id, selected.ticket.code)
      : await completeBooking(selected.id, farm.id);

    if (!isMountedRef.current) return;

    if (result.error) {
      setNote(sanitizeErrorMessage(result.error, 'Check-in failed. Please try again.'));
      setNoteTone('error');
      setCheckingIn(false);
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setNote(`${selected.guestName} (${selected.guests} guests) checked in. Welcome to the farm!`);
    setNoteTone('success');
    setCheckingIn(false);
  }

  const isCheckedIn = Boolean(
    selected &&
      (selected.status === 'checked_in' ||
        selected.status === 'completed' ||
        selected.ticket?.usedAt)
  );
  const isValidReady = Boolean(selected && selected.status === 'confirmed' && !isCheckedIn);
  const checkedInTimestamp = selected
    ? formatCheckedInTime(selected.checkedInAt || selected.ticket?.usedAt)
    : '';

  return (
    <OwnerLayout title="QR check-in">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">QR check-in</h1>
        </div>
      </div>

      {loadError && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{loadError}</span>
          <div className="auth-alert__actions">
            <button className="auth-alert__action" type="button" onClick={loadWorkspace}>
              Try again
            </button>
          </div>
        </div>
      )}

      {loading && (
        <p className="catalog-state" role="status">
          Loading gate passes and arrivals…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Once your farm accepts bookings and issues QR passes, you can verify and check guests in
            at the gate here.
          </p>
          <div>
            <Link className="button button--primary" to="/owner/farm-profile">
              Create farm profile
            </Link>
          </div>
        </article>
      )}

      {!loading && !loadError && farm && (
        <>
          <div className="gate-station">
            <section className="scanner-card gate-scanner">
              <div>
                <p className="gate-panel__eyebrow">Gate scanner</p>
                <h2 className="console-card__title">Verify QR gate pass</h2>
              </div>

              <div
                className={`scanner-card__viewport${cameraActive ? ' is-live' : ''}`}
                aria-label="QR code camera viewfinder"
              >
                <video
                  ref={videoRef}
                  className="scanner-card__video"
                  playsInline
                  muted
                  aria-hidden={!cameraActive}
                />
                <canvas ref={canvasRef} className="scanner-card__canvas" aria-hidden="true" />

                <span className="scanner-card__reticle" aria-hidden="true">
                  <i className="scanner-card__corner scanner-card__corner--tl" />
                  <i className="scanner-card__corner scanner-card__corner--tr" />
                  <i className="scanner-card__corner scanner-card__corner--bl" />
                  <i className="scanner-card__corner scanner-card__corner--br" />
                  {cameraActive && <span className="scanner-card__beam" />}
                </span>

                {!cameraActive && (
                  <div className="scanner-card__standby" aria-hidden="true">
                    <Icon name="scan" className="scanner-card__icon" />
                    <span className="scanner-card__standby-label">
                      {cameraStarting ? 'Starting camera…' : 'Ready to scan gate pass'}
                    </span>
                  </div>
                )}

                {cameraActive && (
                  <span className="scanner-card__live-pill" role="status">
                    <span className="scanner-card__live-dot" aria-hidden="true" />
                    Scanning live…
                  </span>
                )}
              </div>

              <div className="scanner-card__actions">
                <button
                  type="button"
                  className={`button ${cameraActive ? 'button--ghost' : 'button--primary'}`}
                  onClick={cameraActive ? stopCamera : startCamera}
                  disabled={cameraStarting || decodingImage}
                >
                  {cameraActive ? (
                    <>
                      <CameraOff size={15} strokeWidth={2} aria-hidden="true" />
                      Stop camera
                    </>
                  ) : (
                    <>
                      <Camera size={15} strokeWidth={2} aria-hidden="true" />
                      {cameraStarting ? 'Starting…' : 'Start camera'}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={decodingImage}
                >
                  <Upload size={15} strokeWidth={2} aria-hidden="true" />
                  {decodingImage ? 'Decoding…' : 'Upload QR image'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleUploadQrImage}
                  aria-label="Upload QR gate pass image"
                />
              </div>

              {cameraError && (
                <p className="scanner-card__status scanner-card__status--warning" role="status">
                  {cameraError}
                </p>
              )}

              {scanSuccessLabel && !cameraError && (
                <p className="scanner-card__status scanner-card__status--success" role="status">
                  <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                  <span>{scanSuccessLabel}</span>
                </p>
              )}

              <p className="console-card__text">
                Scan a guest&rsquo;s QR pass with your camera, upload a saved QR pass screenshot, or
                enter the ticket code (<code>TKT-AGV-*</code>) in the lookup panel.
              </p>
            </section>

            <section
              ref={verifyFormRef}
              tabIndex={-1}
              className={`console-card gate-ticket-station${
                verificationHighlighted ? ' is-highlighted' : ''
              }`}
            >
              <div>
                <p className="gate-panel__eyebrow">Gate verification</p>
                <h2 className="console-card__title">Look up pass or booking reference</h2>
              </div>
              <form className="gate-lookup" onSubmit={handleLookup}>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="checkin-ref">
                    Ticket code or booking reference
                  </label>
                  <div className="input">
                    <input
                      className="input__control"
                      id="checkin-ref"
                      type="text"
                      placeholder="TKT-AGV-8F3K92A1 or AGV-261205-001"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                    />
                  </div>
                </div>
                <button ref={verifyButtonRef} className="button button--primary" type="submit">
                  Verify pass
                </button>
              </form>

              {note && !selected && (
                <div
                  className={`auth-alert auth-alert--${
                    noteTone === 'error' ? 'error' : noteTone === 'warning' ? 'warning' : 'success'
                  }`}
                  role="status"
                >
                  <span>{note}</span>
                </div>
              )}

              {selected && (
                <div
                  className={`selected-ticket-preview${
                    verificationHighlighted ? ' is-highlighted' : ''
                  }`}
                >
                  <div className="selected-ticket-preview__head">
                    <div>
                      <p className="gate-panel__eyebrow">Selected pass preview</p>
                      <h3>{selected.guestName}</h3>
                      <p className="ticket-result__ref">
                        {selected.ticket?.code
                          ? `${selected.ticket.code} · ${selected.ref}`
                          : selected.ref}
                      </p>
                    </div>
                    <span
                      className={`booking-status booking-status--${
                        isCheckedIn
                          ? 'checked-in'
                          : isValidReady
                            ? 'not-checked-in'
                            : selected.status === 'pending'
                              ? 'pending'
                              : 'cancelled'
                      }`}
                    >
                      {isCheckedIn
                        ? 'Already checked in'
                        : isValidReady
                          ? 'Valid · Not checked in'
                          : selected.status === 'pending'
                            ? 'Pending confirmation'
                            : selected.status}
                    </span>
                  </div>

                  <dl className="gate-ticket-facts">
                    <div>
                      <dt>Group size</dt>
                      <dd>
                        {selected.guests} {selected.guests === 1 ? 'guest' : 'guests'}
                      </dd>
                    </div>
                    <div>
                      <dt>Experience &amp; session</dt>
                      <dd>
                        {selected.experienceName}
                        <br />
                        {selected.slotDateLabel}
                        {selected.slotTimeRange ? ` · ${selected.slotTimeRange}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt>Payment</dt>
                      <dd>
                        {formatPeso(selected.total)} · {selected.paymentMethodLabel}
                        {selected.payment?.status
                          ? ` (${selected.payment.status === 'paid' ? 'Paid' : selected.payment.status})`
                          : ''}
                      </dd>
                    </div>
                  </dl>

                  {isCheckedIn ? (
                    <button
                      className="button selected-ticket-preview__action selected-ticket-preview__action--checked"
                      type="button"
                      disabled
                      aria-disabled="true"
                    >
                      <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                      <span>
                        Checked in{checkedInTimestamp ? ` · ${checkedInTimestamp}` : ''}
                      </span>
                    </button>
                  ) : (
                    <button
                      className="button button--primary selected-ticket-preview__action"
                      type="button"
                      onClick={handleCheckIn}
                      disabled={checkingIn || !isValidReady}
                    >
                      {checkingIn
                        ? 'Checking in…'
                        : isValidReady
                          ? 'Confirm guest check-in'
                          : 'Not ready for check-in'}
                    </button>
                  )}

                  {note && (
                    <p className="ticket-result__note" role="status">
                      {note}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>

          <section className="console-card recent-arrivals-card">
            <div className="recent-arrivals-card__heading">
              <div>
                <p className="gate-panel__eyebrow">{farm.name}</p>
                <h2 className="console-card__title">Confirmed &amp; checked-in passes</h2>
              </div>
              <span className="booking-status booking-status--valid">
                {checkedInCount} checked in
              </span>
            </div>

            {gateBookings.length === 0 ? (
              <p className="console-card__text">
                No confirmed passes yet. Confirm pending bookings to issue digital QR passes.
              </p>
            ) : (
              <div className="recent-arrivals-table-wrap table-scroll">
                <table className="recent-arrivals-table">
                  <thead>
                    <tr>
                      <th>Session</th>
                      <th>Guest</th>
                      <th>Pass code</th>
                      <th>Group</th>
                      <th>Experience</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gateBookings.map((arrival) => {
                      const used =
                        arrival.status === 'checked_in' ||
                        arrival.status === 'completed' ||
                        Boolean(arrival.ticket?.usedAt);
                      return (
                        <tr
                          key={arrival.id}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setSelectedId(arrival.id);
                            setCode(arrival.ticket?.code || arrival.ref);
                            setNote('');
                            setScanSuccessLabel('');
                          }}
                        >
                          <td>
                            {arrival.slotDateLabel}
                            {arrival.slotTimeLabel ? ` · ${arrival.slotTimeLabel}` : ''}
                          </td>
                          <td>{arrival.guestName}</td>
                          <td>{arrival.ticket?.code || arrival.ref}</td>
                          <td>{arrival.guests}</td>
                          <td>{arrival.experienceName}</td>
                          <td>
                            <span
                              className={`booking-status booking-status--${
                                used ? 'checked-in' : 'not-checked-in'
                              }`}
                            >
                              {used ? 'Checked in' : 'Not checked in'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </OwnerLayout>
  );
}
