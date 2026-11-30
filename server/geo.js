/**
 * The GPS point a customer may attach to a delivery address ("Use my current
 * location" at checkout). Optional: an address without one is as valid as
 * before. Only a real point inside India's bounding box is kept, rounded to
 * about 10 cm, with the phone's accuracy in metres.
 */
import crypto from 'node:crypto';
import { resolveIndiaLocationFromReverse, resolveLocationInput } from '../src/shared/advisoryGeo.js';
import { advisoryAddressFromOsm } from '../src/shared/osmAddress.js';

const INDIA = { minLat: 6, maxLat: 37.5, minLng: 68, maxLng: 97.5 };
const REVERSE_CACHE_TTL_MS = 15 * 60 * 1000;
const NOMINATIM_MIN_GAP_MS = 1050;
const reverseCacheMem = new Map();
let nominatimQueue = Promise.resolve();
let lastNominatimCallAt = 0;

function reverseSecretKey(secret) {
  return secret || process.env.AUTH_TOKEN_SECRET || process.env.OTP_HASH_SECRET || 'sathyam-geo-reverse-ephemeral';
}

export function hmacGridCacheKey(lat, lng, secret) {
  const cell = `${Number(lat).toFixed(3)},${Number(lng).toFixed(3)}`;
  const digest = crypto.createHmac('sha256', reverseSecretKey(secret)).update(cell).digest('hex').slice(0, 32);
  return `geo:rev:${digest}`;
}

function enqueueNominatimCall(task, minGapMs = NOMINATIM_MIN_GAP_MS) {
  const run = nominatimQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimCallAt;
    if (elapsed < minGapMs && minGapMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, minGapMs - elapsed));
    }
    lastNominatimCallAt = Date.now();
    return task();
  });
  nominatimQueue = run.catch(() => {});
  return run;
}

/**
 * Privacy-safe server reverse geocoding for Whole-India GPS selection.
 * Validates finite coordinates, caches by one-way HMAC grid key (without storing raw lat/lng),
 * enforces a process-wide 1 req/sec Nominatim throttle queue, and never echoes coords.
 */
export async function reverseGeocodeCoordinates({
  lat,
  lng,
  secret,
  kvGet,
  kvSet,
  fetchImpl = globalThis.fetch,
  minGapMs = NOMINATIM_MIN_GAP_MS,
} = {}) {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (
    !Number.isFinite(nLat)
    || !Number.isFinite(nLng)
    || nLat < INDIA.minLat
    || nLat > INDIA.maxLat
    || nLng < INDIA.minLng
    || nLng > INDIA.maxLng
  ) {
    return { invalid: true, resolved: null, geocodeUnavailable: false };
  }
  const cacheKey = hmacGridCacheKey(nLat, nLng, secret);
  const memHit = reverseCacheMem.get(cacheKey);
  if (memHit && memHit.expiresAt > Date.now()) {
    return { invalid: false, cached: true, resolved: memHit.value, geocodeUnavailable: false };
  }
  if (typeof kvGet === 'function') {
    const kvHit = await kvGet(cacheKey).catch(() => null);
    if (kvHit && typeof kvHit === 'object') {
      reverseCacheMem.set(cacheKey, { value: kvHit, expiresAt: Date.now() + REVERSE_CACHE_TTL_MS });
      return { invalid: false, cached: true, resolved: kvHit, geocodeUnavailable: false };
    }
  }

  if (typeof fetchImpl !== 'function') {
    return { invalid: false, cached: false, resolved: null, geocodeUnavailable: true };
  }

  try {
    const rawResp = await enqueueNominatimCall(async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${nLat}&lon=${nLng}`;
        const res = await fetchImpl(url, {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'SathyamAgroMart/1.0 (https://www.sathyamagromart.com)',
          },
        });
        if (!res || !res.ok) return { failed: true };
        return { failed: false, data: await res.json().catch(() => null) };
      } finally {
        clearTimeout(timer);
      }
    }, minGapMs);

    if (rawResp?.failed || !rawResp?.data?.address) {
      return { invalid: false, cached: false, resolved: null, geocodeUnavailable: true };
    }
    const cleanAddr = advisoryAddressFromOsm(rawResp.data.address);
    const resolved = resolveIndiaLocationFromReverse(cleanAddr);
    if (!resolved) {
      return { invalid: false, cached: false, resolved: null, geocodeUnavailable: false };
    }
    const sanitized = {
      state: resolved.state || '',
      stateKey: resolved.stateKey || null,
      stateLgdCode: resolved.stateLgdCode || null,
      district: resolved.district || '',
      districtTa: resolved.districtTa || '',
      districtKey: resolved.districtKey || null,
      districtLgdCode: resolved.districtLgdCode || null,
      districtLookupKey: resolved.districtLookupKey || null,
      village: resolved.village || '',
      villageTa: resolved.villageTa || '',
      villageKey: resolved.villageKey || null,
      pincode: resolved.pincode || null,
      locationRaw: resolved.locationRaw || '',
      locationLevel: resolved.locationLevel || 'district',
      settlementType: resolved.settlementType || null,
      confidence: resolved.confidence || 'unresolved',
      needsDistrict: Boolean(resolved.needsDistrict),
      source: 'gps_reverse',
    };
    reverseCacheMem.set(cacheKey, { value: sanitized, expiresAt: Date.now() + REVERSE_CACHE_TTL_MS });
    if (reverseCacheMem.size > 500) {
      const oldestKey = reverseCacheMem.keys().next().value;
      if (oldestKey) reverseCacheMem.delete(oldestKey);
    }
    if (typeof kvSet === 'function') {
      await kvSet(cacheKey, sanitized, REVERSE_CACHE_TTL_MS).catch(() => {});
    }
    return { invalid: false, cached: false, resolved: sanitized, geocodeUnavailable: false };
  } catch {
    return { invalid: false, cached: false, resolved: null, geocodeUnavailable: true };
  }
}

export function cleanGeo(value) {
  if (!value || typeof value !== 'object') return null;
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < INDIA.minLat || lat > INDIA.maxLat || lng < INDIA.minLng || lng > INDIA.maxLng) return null;
  const accuracy = Number(value.accuracy);
  return {
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? Math.min(Math.round(accuracy), 100000) : null,
    capturedAt: new Date().toISOString(),
  };
}

// A link that opens the point in Google Maps (app on phones), for staff.
export function mapsUrl(geo) {
  return geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lng)
    ? `https://www.google.com/maps/search/?api=1&query=${geo.lat},${geo.lng}`
    : '';
}

export function validVisitorId(value) {
  const visitorId = String(value || '');
  return /^[A-Za-z0-9_-]{8,64}$/.test(visitorId) ? visitorId : '';
}

export function cleanResolvedVisitorLocation(rawLoc) {
  if (!rawLoc || typeof rawLoc !== 'object') return null;
  const village = String(rawLoc.village || rawLoc.area || '').trim().slice(0, 80);
  const district = String(rawLoc.district || '').trim().slice(0, 80);
  const state = String(rawLoc.state || '').trim().slice(0, 80);
  const pincode = String(rawLoc.pincode || '').replace(/\D/g, '').slice(0, 6);
  const locationRaw = String(rawLoc.locationRaw || rawLoc.locationLabel || '').trim().slice(0, 120);
  if (!village && !district && !state && !locationRaw) return null;
  const resolved = resolveLocationInput({
    raw: locationRaw,
    village,
    district,
    state,
    pincode,
    source: 'gps_nominatim',
  });
  return {
    area: village || resolved.village || '',
    village: resolved.village || village,
    district: resolved.district || district,
    state: resolved.state || state,
    pincode: resolved.pincode || (/^\d{6}$/.test(pincode) ? pincode : null),
    villageKey: resolved.villageKey || null,
    districtKey: resolved.districtKey || null,
    stateKey: resolved.stateKey || null,
    locationLabel: [resolved.village || village, resolved.district || district].filter(Boolean).join(', '),
    confidence: resolved.confidence || 'unresolved',
    source: 'gps_nominatim',
  };
}

// A visitor's location report (POST /api/visitor-location): the browser's own
// random id, the point, and the store page they were on. null if unusable.
export function cleanVisitorPing(body) {
  const visitorId = validVisitorId(body?.visitorId);
  if (!visitorId) return null;
  const geo = cleanGeo(body?.geo);
  if (!geo) return null;
  const page = String(body?.page || '/');
  const resolvedLocation = cleanResolvedVisitorLocation(body?.resolvedLocation);
  return {
    visitorId,
    geo,
    page: page.startsWith('/') ? page.slice(0, 200) : '/',
    lang: ['en', 'ta', 'hi', 'kn', 'te', 'ml', 'tulu'].includes(body?.lang) ? body.lang : 'en',
    ...(resolvedLocation ? { resolvedLocation } : {}),
  };
}

// The browser reporting that the visitor was asked and said no (or the
// browser itself has location blocked for the site): no point, just the fact.
export function cleanVisitorDenied(body) {
  const visitorId = validVisitorId(body?.visitorId);
  return visitorId ? { visitorId } : null;
}
