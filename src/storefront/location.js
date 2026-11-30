// "Use my current location" at checkout: the phone's GPS point, then the
// address at that point from OpenStreetMap's free Nominatim service (no key;
// one lookup per tap, well inside its usage policy). The point itself goes on
// the order and the saved address (server/geo.js), so delivery staff can open
// it in Maps. Only ever asked when the customer taps the button.

import { STATES } from '../hooks/checkoutRules.js'
import { addressFromOsm } from '../shared/osmAddress.js'

export const locationSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator
  && (typeof window === 'undefined' || window.isSecureContext !== false)

const MESSAGES = {
  1: 'Location is blocked for this site. Allow it in your browser settings, or type your address below.',
  2: "We couldn't find your location. Turn on location (GPS) on your phone and try again.",
  3: 'Finding your location took too long. Please try again, near a window or outdoors.',
}

// Resolves to { lat, lng, accuracy } or rejects with a message for the customer.
// Automatically falls back once from high-accuracy GPS to network/Wi-Fi positioning
// when timed out (3) or unavailable (2), never retrying on permission denied (1).
export async function currentPosition({ geolocation = null, isSupported = locationSupported } = {}) {
  const geo = geolocation || (typeof navigator !== 'undefined' ? navigator.geolocation : null)
  if ((!geolocation && !isSupported) || !geo || typeof geo.getCurrentPosition !== 'function') {
    throw new Error('Location is not available in this browser. Please type your address.')
  }
  const requestOnce = opts => new Promise((resolve, reject) => {
    geo.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: Math.round(coords.accuracy) }),
      error => reject(error),
      opts,
    )
  })
  try {
    return await requestOnce({ enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 })
  } catch (err) {
    if (err && (err.code === 2 || err.code === 3)) {
      try {
        return await requestOnce({ enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 })
      } catch (fallbackErr) {
        throw new Error(MESSAGES[fallbackErr?.code] || MESSAGES[2])
      }
    }
    throw new Error(MESSAGES[err?.code] || MESSAGES[2])
  }
}

// The address at a point, in English so couriers can read it. {} when the
// lookup fails: the point is still kept and the customer types the rest.
export async function addressAt({ lat, lng }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${lat}&lon=${lng}`
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } })
    if (!response.ok) return {}
    const data = await response.json()
    return addressFromOsm(data?.address, STATES)
  } catch {
    return {}
  } finally {
    clearTimeout(timer)
  }
}

// Whole-India advisory reverse geocode via server proxy (POST /api/geo/reverse),
// never sending coordinates in URL query params and gracefully flagging outage.
export async function advisoryAddressAt({ lat, lng, fetchImpl } = {}) {
  const fn = fetchImpl || (typeof fetch === 'function' ? fetch : null)
  if (!fn || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
    return { geocodeUnavailable: true }
  }
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), 9000) : null
  try {
    const response = await fn('/api/geo/reverse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ lat: Number(lat), lng: Number(lng) }),
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!response.ok) return { geocodeUnavailable: true }
    const payload = await response.json().catch(() => null)
    if (!payload?.success || !payload?.data) {
      return { geocodeUnavailable: Boolean(payload?.geocodeUnavailable) }
    }
    return {
      ...payload.data,
      area: payload.data.village || payload.data.area || '',
      geocodeUnavailable: Boolean(payload.geocodeUnavailable),
    }
  } catch {
    return { geocodeUnavailable: true }
  } finally {
    if (timer) clearTimeout(timer)
  }
}
