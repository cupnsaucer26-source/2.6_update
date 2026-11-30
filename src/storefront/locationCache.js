/**
 * Privacy-safe 24-hour resolved-location cache and curated suggestion
 * filtering for Sathyam Agro Mart (pure ESM, safe in both Node tests & Vite).
 *
 * Strictly stores ONLY human-readable administrative location labels/keys
 * (never raw latitude/longitude) in localStorage so any form can suggest a
 * detected area across tabs while expiring after 24 hours or on sign-out.
 */

import { visitorId as readBrowserVisitorId } from './visitorId.js'
import {
  LOCATION_SUGGESTIONS,
  formatLocationLabel,
  listDistrictsForState,
  listSettlementsForDistrict,
  listStates,
  normalizeLocationText,
  resolveLocationInput,
} from '../shared/advisoryGeo.js'

export const DETECTED_LOCATION_KEY = 'sb_detected_location_v1'
export const DETECTED_LOCATION_TTL_MS = 24 * 60 * 60 * 1000
export const LOCATION_DETECTED_EVENT = 'sb:location-detected'

const DEFAULT_SHORTLIST_KEYS = [
  'pollachi',
  'kumbakonam',
  'panruti',
  'palani',
  'hosur',
  'alanganallur',
  'coimbatore',
  'madurai',
  'thanjavur',
  'erode',
  'salem',
  'cuddalore',
]

function getStorage(customStorage) {
  if (customStorage !== undefined) return customStorage
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function sanitizeDetectedLocationPayload(raw = {}, { visitorId = '', accuracy = null } = {}) {
  if (!raw || typeof raw !== 'object') return null
  const area = String(raw.area || raw.village || '').trim().slice(0, 80)
  const village = String(raw.village || area).trim().slice(0, 80)
  const district = String(raw.district || '').trim().slice(0, 80)
  const state = String(raw.state || '').trim().slice(0, 80)
  const pincode = String(raw.pincode || '').replace(/\D/g, '').slice(0, 6)
  const resolved = resolveLocationInput({
    raw: String(raw.locationLabel || raw.locationRaw || '').trim(),
    village,
    district,
    state,
    pincode,
    source: raw.source === 'gps_reverse' ? 'gps_reverse' : 'gps_nominatim',
  })

  const finalVillage = resolved.village || area || ''
  const finalDistrict = resolved.district || district || ''
  const finalState = resolved.state || state || ''
  const locationLabel = formatLocationLabel({
    village: finalVillage,
    villageTa: resolved.villageTa,
    district: finalDistrict,
    districtTa: resolved.districtTa,
    state: finalState,
    stateKey: resolved.stateKey || raw.stateKey || null,
    locationRaw: resolved.locationRaw,
  }, { language: 'en' })

  if (!finalVillage && !finalDistrict && !finalState && !locationLabel) return null

  const now = Date.now()
  const cleanAccuracy = Number.isFinite(Number(accuracy ?? raw.accuracy))
    ? Math.max(0, Math.round(Number(accuracy ?? raw.accuracy)))
    : null

  return {
    visitorId: String(visitorId || '').slice(0, 64),
    area: area || finalVillage,
    village: finalVillage,
    villageTa: resolved.villageTa || finalVillage,
    district: finalDistrict,
    districtTa: resolved.districtTa || finalDistrict,
    state: finalState,
    pincode: resolved.pincode || (/^\d{6}$/.test(pincode) ? pincode : null),
    villageKey: resolved.villageKey || null,
    districtKey: resolved.districtKey || raw.districtKey || null,
    districtLgdCode: resolved.districtLgdCode || raw.districtLgdCode || null,
    districtLookupKey: resolved.districtLookupKey || raw.districtLookupKey || null,
    stateKey: resolved.stateKey || raw.stateKey || null,
    stateLgdCode: resolved.stateLgdCode || raw.stateLgdCode || null,
    locationLevel: resolved.locationLevel || raw.locationLevel || 'district',
    settlementType: resolved.settlementType || raw.settlementType || null,
    needsDistrict: !(resolved.districtKey || raw.districtKey),
    locationLabel,
    locationLabelTa: formatLocationLabel({
      village: finalVillage,
      villageTa: resolved.villageTa,
      district: finalDistrict,
      districtTa: resolved.districtTa,
      state: finalState,
      stateKey: resolved.stateKey || raw.stateKey || null,
      locationRaw: resolved.locationRaw,
    }, { language: 'ta' }),
    confidence: resolved.confidence || 'unresolved',
    accuracy: cleanAccuracy,
    poorAccuracy: cleanAccuracy !== null && cleanAccuracy > 5000,
    source: raw.source === 'gps_reverse' ? 'gps_reverse' : 'gps_nominatim',
    detectedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + DETECTED_LOCATION_TTL_MS).toISOString(),
  }
}

export function readDetectedLocation({ visitorId, storage, nowMs = Date.now() } = {}) {
  const store = getStorage(storage)
  if (!store) return null
  try {
    const raw = store.getItem(DETECTED_LOCATION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') {
      store.removeItem(DETECTED_LOCATION_KEY)
      return null
    }
    const expMs = Date.parse(String(parsed.expiresAt || ''))
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      store.removeItem(DETECTED_LOCATION_KEY)
      return null
    }
    const currentVisitor = visitorId !== undefined ? String(visitorId || '') : readBrowserVisitorId()
    if (currentVisitor && parsed.visitorId && parsed.visitorId !== currentVisitor) {
      store.removeItem(DETECTED_LOCATION_KEY)
      return null
    }
    if (!parsed.village && !parsed.district && !parsed.locationLabel) {
      store.removeItem(DETECTED_LOCATION_KEY)
      return null
    }
    // Defense in depth: never expose coordinates even if stale cache had them.
    const { lat, lng, ...clean } = parsed
    return clean
  } catch {
    return null
  }
}

export function saveDetectedLocation(raw, { visitorId, accuracy = null, storage } = {}) {
  const store = getStorage(storage)
  const resolvedVisitor = visitorId !== undefined ? String(visitorId || '') : readBrowserVisitorId()
  const payload = sanitizeDetectedLocationPayload(raw, { visitorId: resolvedVisitor, accuracy })
  if (!payload || !store) return payload
  try {
    store.setItem(DETECTED_LOCATION_KEY, JSON.stringify(payload))
  } catch {
    /* ignore storage quota / private mode */
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(LOCATION_DETECTED_EVENT, { detail: payload }))
    } catch { /* ignore old browsers */ }
  }
  return payload
}

export function clearDetectedLocation({ storage } = {}) {
  const store = getStorage(storage)
  if (!store) return
  try {
    store.removeItem(DETECTED_LOCATION_KEY)
  } catch { /* private mode */ }
}

export async function reverseGeocodeAndCache(point, { visitorId, storage, reverseGeocode } = {}) {
  if (typeof reverseGeocode !== 'function' || !point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lng))) {
    return { resolved: null, geocodeFailed: true, geocodeUnavailable: false }
  }
  try {
    const addr = await reverseGeocode(point)
    const hasFields = Boolean(addr && (addr.village || addr.area || addr.district || addr.state || addr.pincode))
    if (!hasFields) {
      return {
        resolved: null,
        geocodeFailed: true,
        geocodeUnavailable: Boolean(addr?.geocodeUnavailable),
        rawAddress: addr || {},
      }
    }
    const resolved = saveDetectedLocation({
      area: addr.area || addr.village || '',
      village: addr.village || addr.area || '',
      district: addr.district || '',
      districtKey: addr.districtKey || null,
      districtLgdCode: addr.districtLgdCode || null,
      districtLookupKey: addr.districtLookupKey || null,
      state: addr.state || '',
      stateKey: addr.stateKey || null,
      stateLgdCode: addr.stateLgdCode || null,
      locationLevel: addr.locationLevel || 'district',
      settlementType: addr.settlementType || null,
      pincode: addr.pincode || '',
      source: addr.source || 'gps_reverse',
    }, { visitorId, accuracy: point.accuracy, storage })
    return {
      resolved,
      geocodeFailed: !resolved,
      geocodeUnavailable: Boolean(addr?.geocodeUnavailable),
      rawAddress: addr,
    }
  } catch {
    return { resolved: null, geocodeFailed: true, geocodeUnavailable: true, rawAddress: {} }
  }
}

export function formatSuggestionOptionLabel(item, lang = 'en') {
  if (!item) return ''
  if (lang === 'ta' && item.ta) {
    return item.type === 'village' && item.districtTa ? `${item.ta}, ${item.districtTa}` : item.ta
  }
  return item.display || item.label
}

export function filterStatesForPicker(query = '') {
  const needle = normalizeLocationText(query)
  const states = listStates()
  if (!needle) return states
  return states.filter(s =>
    normalizeLocationText(s.label).includes(needle)
    || normalizeLocationText(s.ta).includes(needle)
    || normalizeLocationText(s.stateKey).includes(needle)
  )
}

export function filterDistrictsForPicker(stateInput = '', query = '') {
  const districts = listDistrictsForState(stateInput)
  const needle = normalizeLocationText(query)
  if (!needle) return districts
  return districts.filter(d =>
    normalizeLocationText(d.label).includes(needle)
    || normalizeLocationText(d.ta).includes(needle)
    || normalizeLocationText(d.districtKey).includes(needle)
    || (d.aliases || []).some(alias => normalizeLocationText(alias).includes(needle))
  )
}

export function filterSettlementsForPicker(stateInput = '', districtInput = '', query = '') {
  const towns = listSettlementsForDistrict(stateInput, districtInput)
  const needle = normalizeLocationText(query)
  if (!needle) return towns
  return towns.filter(t =>
    normalizeLocationText(t.label).includes(needle)
    || normalizeLocationText(t.ta).includes(needle)
    || normalizeLocationText(t.villageKey).includes(needle)
    || (t.aliases || []).some(alias => normalizeLocationText(alias).includes(needle))
  )
}

export function filterLocationSuggestions(query = '', { stateKey = '', districtKey = '', limit = 10 } = {}) {
  const needle = normalizeLocationText(query)
  if (!needle && !stateKey && !districtKey) {
    return LOCATION_SUGGESTIONS
      .filter(item => item.type === 'district' || DEFAULT_SHORTLIST_KEYS.includes(item.key))
      .slice(0, limit)
  }
  return LOCATION_SUGGESTIONS
    .filter(item => {
      if (stateKey && item.stateKey !== stateKey) return false
      if (districtKey && item.districtKey !== districtKey) return false
      if (!needle) return true
      return (
        (item.searchText && item.searchText.includes(needle)) ||
        normalizeLocationText(item.display || item.label).includes(needle) ||
        normalizeLocationText(item.ta).includes(needle) ||
        normalizeLocationText(item.district).includes(needle) ||
        normalizeLocationText(item.districtTa).includes(needle) ||
        normalizeLocationText(item.state).includes(needle)
      )
    })
    .slice(0, limit)
}
