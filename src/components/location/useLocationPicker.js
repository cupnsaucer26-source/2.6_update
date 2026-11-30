import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { showToast } from '../../storefront/toast'
import { locationSupported } from '../../storefront/location'
import {
  LOCATION_DETECTED_EVENT,
  detectLocationViaGps,
  filterLocationSuggestions,
  formatSuggestionOptionLabel,
  readDetectedLocation,
} from '../../storefront/locationSuggestions'
import { resolveLocationInput } from '../../shared/advisoryGeo'

export function useLocationPicker({
  value = '',
  parts = {},
  lang = 'en',
  onChange,
  onClearError,
  initialShowSuggestions = false,
} = {}) {
  const [openSuggestions, setOpenSuggestions] = useState(initialShowSuggestions)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [detectedSuggestion, setDetectedSuggestion] = useState(() => readDetectedLocation())
  const containerRef = useRef(null)

  useEffect(() => {
    const syncDetected = event => {
      setDetectedSuggestion(event?.detail || readDetectedLocation())
    }
    window.addEventListener(LOCATION_DETECTED_EVENT, syncDetected)
    return () => window.removeEventListener(LOCATION_DETECTED_EVENT, syncDetected)
  }, [])

  useEffect(() => {
    if (!openSuggestions) return undefined
    const onDocDown = event => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpenSuggestions(false)
      }
    }
    document.addEventListener('pointerdown', onDocDown)
    return () => document.removeEventListener('pointerdown', onDocDown)
  }, [openSuggestions])

  const suggestions = useMemo(() => filterLocationSuggestions(value, { limit: 10 }), [value])

  const resolution = useMemo(() => {
    const cleanVal = String(value || '').trim()
    if (!cleanVal && !parts?.village && !parts?.district) return null
    return resolveLocationInput({
      raw: cleanVal,
      village: parts?.village || '',
      district: parts?.district || '',
      state: parts?.state || '',
      pincode: parts?.pincode || '',
      source: parts?.locationSource || 'manual',
    })
  }, [value, parts?.village, parts?.district, parts?.state, parts?.pincode, parts?.locationSource])

  const selectSuggestion = useCallback(item => {
    if (!item) return
    const label = formatSuggestionOptionLabel(item, lang)
    onChange?.(label, {
      village: item.village || '',
      district: item.district || '',
      state: item.state || '',
      pincode: '',
      locationSource: 'manual',
    })
    onClearError?.()
    setOpenSuggestions(false)
  }, [lang, onChange, onClearError])

  const applyDetected = useCallback(detected => {
    if (!detected) return
    const label = (lang === 'ta' ? detected.locationLabelTa : detected.locationLabel)
      || [detected.village || detected.area, detected.district].filter(Boolean).join(', ')
    onChange?.(label, {
      village: detected.village || detected.area || '',
      district: detected.district || '',
      state: detected.state || '',
      pincode: detected.pincode || '',
      locationSource: 'gps_nominatim',
    })
    onClearError?.()
    setOpenSuggestions(false)
  }, [lang, onChange, onClearError])

  const triggerGps = useCallback(async () => {
    if (gpsBusy) return null
    if (!locationSupported) {
      showToast('Please select or type your village / town.', 'info')
      return null
    }
    setGpsBusy(true)
    try {
      const result = await detectLocationViaGps()
      if (result.resolved) {
        setDetectedSuggestion(result.resolved)
        applyDetected(result.resolved)
        showToast('Location detected via GPS. Please confirm or edit if needed.', 'success')
        return result.resolved
      }
      showToast('GPS captured coordinates, but area name was unavailable. Please choose or type your village.', 'info')
      return null
    } catch (err) {
      showToast(err?.message || 'Could not detect GPS location. Please choose or type your village.', 'info')
      return null
    } finally {
      setGpsBusy(false)
    }
  }, [gpsBusy, applyDetected])

  const handleTextChange = useCallback(nextText => {
    onChange?.(nextText, {
      village: '',
      district: '',
      state: '',
      pincode: '',
      locationSource: 'manual',
    })
    onClearError?.()
    setOpenSuggestions(true)
  }, [onChange, onClearError])

  return {
    containerRef,
    openSuggestions,
    setOpenSuggestions,
    gpsBusy,
    detectedSuggestion,
    suggestions,
    resolution,
    selectSuggestion,
    applyDetected,
    triggerGps,
    handleTextChange,
  }
}
