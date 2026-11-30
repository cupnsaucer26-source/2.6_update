/**
 * Browser geolocation + Nominatim wrapper built on locationCache.js.
 */

import { advisoryAddressAt, currentPosition, locationSupported } from './location.js'
import {
  DETECTED_LOCATION_KEY,
  DETECTED_LOCATION_TTL_MS,
  LOCATION_DETECTED_EVENT,
  clearDetectedLocation,
  filterDistrictsForPicker,
  filterLocationSuggestions,
  filterSettlementsForPicker,
  filterStatesForPicker,
  formatSuggestionOptionLabel,
  readDetectedLocation,
  reverseGeocodeAndCache as baseReverseGeocodeAndCache,
  sanitizeDetectedLocationPayload,
  saveDetectedLocation,
} from './locationCache.js'

export {
  DETECTED_LOCATION_KEY,
  DETECTED_LOCATION_TTL_MS,
  LOCATION_DETECTED_EVENT,
  clearDetectedLocation,
  filterDistrictsForPicker,
  filterLocationSuggestions,
  filterSettlementsForPicker,
  filterStatesForPicker,
  formatSuggestionOptionLabel,
  readDetectedLocation,
  sanitizeDetectedLocationPayload,
  saveDetectedLocation,
}

export function reverseGeocodeAndCache(point, opts = {}) {
  return baseReverseGeocodeAndCache(point, { reverseGeocode: advisoryAddressAt, ...opts })
}

export async function detectLocationViaGps({
  visitorId,
  storage,
  getPosition = currentPosition,
  reverseGeocode = advisoryAddressAt,
} = {}) {
  if (!locationSupported && getPosition === currentPosition) {
    throw new Error('Location is not supported in this browser. Please select your State, District and village.')
  }
  const point = await getPosition()
  const { resolved, geocodeFailed, geocodeUnavailable, rawAddress } = await baseReverseGeocodeAndCache(point, {
    visitorId,
    storage,
    reverseGeocode,
  })
  return {
    point,
    resolved,
    geocodeFailed,
    geocodeUnavailable: Boolean(geocodeUnavailable),
    rawAddress: rawAddress || {},
  }
}
