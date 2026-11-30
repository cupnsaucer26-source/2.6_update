/**
 * Browser geolocation + Nominatim wrapper built on locationCache.js.
 */

import { addressAt, currentPosition, locationSupported } from './location'
import {
  DETECTED_LOCATION_KEY,
  DETECTED_LOCATION_TTL_MS,
  LOCATION_DETECTED_EVENT,
  clearDetectedLocation,
  filterLocationSuggestions,
  formatSuggestionOptionLabel,
  readDetectedLocation,
  reverseGeocodeAndCache as baseReverseGeocodeAndCache,
  sanitizeDetectedLocationPayload,
  saveDetectedLocation,
} from './locationCache'

export {
  DETECTED_LOCATION_KEY,
  DETECTED_LOCATION_TTL_MS,
  LOCATION_DETECTED_EVENT,
  clearDetectedLocation,
  filterLocationSuggestions,
  formatSuggestionOptionLabel,
  readDetectedLocation,
  sanitizeDetectedLocationPayload,
  saveDetectedLocation,
}

export function reverseGeocodeAndCache(point, opts = {}) {
  return baseReverseGeocodeAndCache(point, { reverseGeocode: addressAt, ...opts })
}

export async function detectLocationViaGps({
  visitorId,
  storage,
  getPosition = currentPosition,
  reverseGeocode = addressAt,
} = {}) {
  if (!locationSupported && getPosition === currentPosition) {
    throw new Error('Location is not supported in this browser. Please select or type your village.')
  }
  const point = await getPosition()
  const { resolved, geocodeFailed, rawAddress } = await baseReverseGeocodeAndCache(point, {
    visitorId,
    storage,
    reverseGeocode,
  })
  return {
    point,
    resolved,
    geocodeFailed,
    rawAddress: rawAddress || {},
  }
}
