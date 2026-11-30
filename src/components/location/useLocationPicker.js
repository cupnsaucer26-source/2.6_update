import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { showToast } from '../../storefront/toast'
import { locationSupported } from '../../storefront/location.js'
import {
  LOCATION_DETECTED_EVENT,
  detectLocationViaGps,
  filterDistrictsForPicker,
  filterLocationSuggestions,
  filterSettlementsForPicker,
  filterStatesForPicker,
  formatSuggestionOptionLabel,
  readDetectedLocation,
} from '../../storefront/locationSuggestions.js'
import {
  formatLocationLabel,
  listDistrictsForState,
  listSettlementsForDistrict,
  listStates,
  normalizeLocationText,
  resolveLocationInput,
} from '../../shared/advisoryGeo.js'

const DEFAULT_STATE_KEY = 'tamil-nadu'

function findStateRecord(input = '') {
  const clean = String(input || '').trim()
  if (!clean) return null
  const norm = normalizeLocationText(clean)
  return listStates().find(s =>
    s.stateKey === clean
    || normalizeLocationText(s.label) === norm
    || normalizeLocationText(s.ta) === norm
  ) || null
}

function findDistrictRecord(stateKey = '', input = '') {
  const clean = String(input || '').trim()
  if (!stateKey || !clean) return null
  const norm = normalizeLocationText(clean)
  const list = listDistrictsForState(stateKey)
  return list.find(d =>
    d.districtKey === clean
    || d.lookupKey === clean
    || normalizeLocationText(d.label) === norm
    || normalizeLocationText(d.ta) === norm
    || (d.aliases || []).some(a => normalizeLocationText(a) === norm)
  ) || null
}

function buildDisplayValue({ village = '', district = '', districtTa = '', state = '' } = {}, lang = 'en') {
  const v = String(village || '').trim()
  const d = String(district || '').trim()
  if (v && d && normalizeLocationText(v) !== normalizeLocationText(d)) {
    return `${v}, ${lang === 'ta' && districtTa ? districtTa : d}`
  }
  if (v) return v
  if (d) return lang === 'ta' && districtTa ? districtTa : d
  return String(state || '').trim()
}

export function useLocationPicker({
  value = '',
  parts = {},
  lang = 'en',
  defaultStateKey = DEFAULT_STATE_KEY,
  onChange,
  onClearError,
  initialShowSuggestions = false,
} = {}) {
  const [openSuggestions, setOpenSuggestions] = useState(initialShowSuggestions)
  const [openDistrictList, setOpenDistrictList] = useState(false)
  const [districtFilterQuery, setDistrictFilterQuery] = useState('')
  const [districtFilterDirty, setDistrictFilterDirty] = useState(false)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const [pendingGpsSuggestion, setPendingGpsSuggestion] = useState(null)
  const [detectedSuggestion, setDetectedSuggestion] = useState(() => readDetectedLocation())

  const containerRef = useRef(null)
  const districtBoxRef = useRef(null)
  const gpsSeqRef = useRef(0)
  const userEditedSinceGpsRef = useRef(false)

  useEffect(() => {
    const syncDetected = event => {
      setDetectedSuggestion(event?.detail || readDetectedLocation())
    }
    window.addEventListener(LOCATION_DETECTED_EVENT, syncDetected)
    return () => window.removeEventListener(LOCATION_DETECTED_EVENT, syncDetected)
  }, [])

  useEffect(() => {
    if (!openSuggestions && !openDistrictList) return undefined
    const onDocDown = event => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpenSuggestions(false)
      }
      if (districtBoxRef.current && !districtBoxRef.current.contains(event.target)) {
        setOpenDistrictList(false)
        setDistrictFilterDirty(false)
        setDistrictFilterQuery('')
      }
    }
    document.addEventListener('pointerdown', onDocDown)
    return () => document.removeEventListener('pointerdown', onDocDown)
  }, [openSuggestions, openDistrictList])

  const allStates = useMemo(() => filterStatesForPicker(''), [])

  // Resolve current hierarchy from explicit parts OR fallback raw text,
  // falling back visually ONLY to defaultStateKey ('tamil-nadu') when empty.
  const resolution = useMemo(() => {
    const cleanVal = String(value || '').trim()
    if (!cleanVal && !parts?.village && !parts?.district && !parts?.state) return null
    return resolveLocationInput({
      raw: cleanVal,
      village: parts?.village || '',
      district: parts?.district || '',
      state: parts?.state || '',
      pincode: parts?.pincode || '',
      source: parts?.locationSource || 'manual',
    })
  }, [value, parts?.village, parts?.district, parts?.state, parts?.pincode, parts?.locationSource])

  const explicitStateRecord = useMemo(() => (
    findStateRecord(parts?.stateKey || parts?.state || '')
    || (resolution?.stateKey ? findStateRecord(resolution.stateKey) : null)
  ), [parts?.stateKey, parts?.state, resolution?.stateKey])

  const defaultStateRecord = useMemo(
    () => findStateRecord(defaultStateKey || DEFAULT_STATE_KEY) || allStates[0] || null,
    [defaultStateKey, allStates],
  )

  const activeState = explicitStateRecord || defaultStateRecord
  const activeStateKey = activeState?.stateKey || ''
  const isStateImplicitDefault = !explicitStateRecord

  const districtsForState = useMemo(
    () => (activeStateKey ? listDistrictsForState(activeStateKey) : []),
    [activeStateKey],
  )

  const activeDistrict = useMemo(() => {
    const cand = parts?.districtKey || parts?.district || resolution?.districtKey || resolution?.district || ''
    return findDistrictRecord(activeStateKey, cand)
  }, [activeStateKey, parts?.districtKey, parts?.district, resolution?.districtKey, resolution?.district])

  const filteredDistricts = useMemo(() => {
    if (!activeStateKey) return []
    return districtFilterDirty
      ? filterDistrictsForPicker(activeStateKey, districtFilterQuery)
      : districtsForState
  }, [activeStateKey, districtFilterDirty, districtFilterQuery, districtsForState])

  const villageInputValue = useMemo(() => {
    if (parts && Object.prototype.hasOwnProperty.call(parts, 'village')) {
      return String(parts.village || '')
    }
    const rawText = String(value || '').trim()
    if (!rawText) return ''
    if (activeDistrict && normalizeLocationText(rawText) === normalizeLocationText(activeDistrict.label)) {
      return ''
    }
    return rawText
  }, [parts, value, activeDistrict])

  const settlementOptions = useMemo(() => {
    if (!activeStateKey || !activeDistrict?.districtKey) return []
    return filterSettlementsForPicker(activeStateKey, activeDistrict.districtKey, villageInputValue)
  }, [activeStateKey, activeDistrict?.districtKey, villageInputValue])

  // Combined suggestion list for Village/Town combobox:
  // - If District is picked -> curated towns inside that District (all matching, untruncated) + custom village option
  // - If District is NOT picked -> search matching Districts & Towns scoped to activeState (if explicitly picked) or all India
  const suggestions = useMemo(() => {
    if (activeDistrict) {
      return settlementOptions.map(t => ({
        type: 'village',
        key: t.villageKey,
        villageKey: t.villageKey,
        village: t.label,
        label: t.label,
        ta: t.ta || t.label,
        display: `${t.label}, ${activeDistrict.label}`,
        district: activeDistrict.label,
        districtTa: activeDistrict.ta || activeDistrict.label,
        districtKey: activeDistrict.districtKey,
        districtLgdCode: activeDistrict.districtLgdCode || null,
        lookupKey: activeDistrict.lookupKey,
        state: activeState?.label || '',
        stateKey: activeState?.stateKey || '',
        settlementType: t.settlementType || 'curated_town',
      }))
    }
    return filterLocationSuggestions(villageInputValue, {
      stateKey: explicitStateRecord ? activeStateKey : '',
      limit: villageInputValue.trim() ? 30 : 12,
    })
  }, [activeDistrict, settlementOptions, villageInputValue, explicitStateRecord, activeStateKey, activeState])

  const customVillageLabel = useMemo(() => {
    const clean = villageInputValue.trim()
    if (!clean || !activeDistrict) return ''
    const norm = normalizeLocationText(clean)
    const exactMatch = suggestions.some(item =>
      normalizeLocationText(item.village || item.label) === norm || normalizeLocationText(item.ta) === norm
    )
    return exactMatch ? '' : clean
  }, [villageInputValue, activeDistrict, suggestions])

  const emitLocation = useCallback((nextParts) => {
    const display = buildDisplayValue({
      village: nextParts.village || '',
      district: nextParts.district || '',
      districtTa: nextParts.districtTa || '',
      state: '',
    }, lang)
    onChange?.(display, nextParts)
    onClearError?.()
  }, [lang, onChange, onClearError])

  const handleStateChange = useCallback(nextStateKey => {
    const st = findStateRecord(nextStateKey)
    userEditedSinceGpsRef.current = true
    setPendingGpsSuggestion(null)
    setGpsError('')
    setOpenDistrictList(false)
    setDistrictFilterDirty(false)
    setDistrictFilterQuery('')
    setOpenSuggestions(false)
    emitLocation({
      village: '',
      villageKey: null,
      district: '',
      districtTa: '',
      districtKey: null,
      districtLgdCode: null,
      districtLookupKey: null,
      state: st?.label || '',
      stateKey: st?.stateKey || null,
      stateLgdCode: st?.stateLgdCode || null,
      pincode: '',
      locationLevel: 'district',
      settlementType: null,
      locationSource: 'manual',
    })
  }, [emitLocation])

  const selectDistrict = useCallback(dist => {
    if (!dist) return
    const st = findStateRecord(dist.stateKey || activeStateKey)
    userEditedSinceGpsRef.current = true
    setPendingGpsSuggestion(null)
    setGpsError('')
    setOpenDistrictList(false)
    setDistrictFilterDirty(false)
    setDistrictFilterQuery('')
    emitLocation({
      village: '',
      villageKey: null,
      district: dist.label || '',
      districtTa: dist.ta || dist.label || '',
      districtKey: dist.districtKey || null,
      districtLgdCode: dist.districtLgdCode || null,
      districtLookupKey: dist.lookupKey || null,
      state: st?.label || activeState?.label || '',
      stateKey: st?.stateKey || activeStateKey || null,
      stateLgdCode: st?.stateLgdCode || activeState?.stateLgdCode || null,
      pincode: '',
      locationLevel: 'district',
      settlementType: null,
      locationSource: 'manual',
    })
  }, [activeState, activeStateKey, emitLocation])

  const clearDistrict = useCallback(() => {
    userEditedSinceGpsRef.current = true
    setDistrictFilterDirty(false)
    setDistrictFilterQuery('')
    setOpenDistrictList(true)
    emitLocation({
      village: '',
      villageKey: null,
      district: '',
      districtTa: '',
      districtKey: null,
      districtLgdCode: null,
      districtLookupKey: null,
      state: activeState?.label || '',
      stateKey: activeStateKey || null,
      stateLgdCode: activeState?.stateLgdCode || null,
      pincode: '',
      locationLevel: 'district',
      settlementType: null,
      locationSource: 'manual',
    })
  }, [activeState, activeStateKey, emitLocation])

  const handleDistrictInput = useCallback(text => {
    userEditedSinceGpsRef.current = true
    setDistrictFilterDirty(true)
    setDistrictFilterQuery(text)
    setOpenDistrictList(true)
  }, [])

  const selectSuggestion = useCallback(item => {
    if (!item) return
    userEditedSinceGpsRef.current = true
    setPendingGpsSuggestion(null)
    setGpsError('')
    const st = findStateRecord(item.stateKey || item.state || activeStateKey)
    const dist = findDistrictRecord(st?.stateKey || activeStateKey, item.districtKey || item.district || '')
    const isDistOnly = item.type === 'district'
    const villageName = isDistOnly ? '' : (item.village || item.label || '')
    emitLocation({
      village: villageName,
      villageKey: isDistOnly ? null : (item.villageKey || item.key || null),
      district: dist?.label || item.district || '',
      districtTa: dist?.ta || item.districtTa || item.district || '',
      districtKey: dist?.districtKey || item.districtKey || null,
      districtLgdCode: dist?.districtLgdCode || item.districtLgdCode || null,
      districtLookupKey: dist?.lookupKey || item.lookupKey || null,
      state: st?.label || item.state || activeState?.label || '',
      stateKey: st?.stateKey || item.stateKey || activeStateKey || null,
      stateLgdCode: st?.stateLgdCode || item.stateLgdCode || activeState?.stateLgdCode || null,
      pincode: '',
      locationLevel: villageName ? 'settlement' : 'district',
      settlementType: villageName ? (item.settlementType || 'curated_town') : null,
      locationSource: 'manual',
    })
    setOpenSuggestions(false)
  }, [activeState, activeStateKey, emitLocation])

  const selectCustomVillage = useCallback(customText => {
    const clean = String(customText || '').trim()
    if (!clean || !activeDistrict) return
    userEditedSinceGpsRef.current = true
    setPendingGpsSuggestion(null)
    emitLocation({
      village: clean,
      villageKey: null,
      district: activeDistrict.label,
      districtTa: activeDistrict.ta || activeDistrict.label,
      districtKey: activeDistrict.districtKey,
      districtLgdCode: activeDistrict.districtLgdCode || null,
      districtLookupKey: activeDistrict.lookupKey || null,
      state: activeState?.label || '',
      stateKey: activeState?.stateKey || null,
      stateLgdCode: activeState?.stateLgdCode || null,
      pincode: parts?.pincode || '',
      locationLevel: 'settlement',
      settlementType: 'custom',
      locationSource: 'manual',
    })
    setOpenSuggestions(false)
  }, [activeDistrict, activeState, parts?.pincode, emitLocation])

  // Typing a village/town STRICTLY preserves the currently selected State and District
  // (whether selected via dropdown OR populated by GPS)! Never wipe District/State on keystroke.
  const handleTextChange = useCallback(nextText => {
    userEditedSinceGpsRef.current = true
    setGpsError('')
    const hasDistrict = Boolean(activeDistrict)
    const hasExplicitState = Boolean(explicitStateRecord)
    const clean = String(nextText || '')
    emitLocation({
      village: clean,
      villageKey: null,
      district: hasDistrict ? activeDistrict.label : '',
      districtTa: hasDistrict ? (activeDistrict.ta || activeDistrict.label) : '',
      districtKey: hasDistrict ? activeDistrict.districtKey : null,
      districtLgdCode: hasDistrict ? (activeDistrict.districtLgdCode || null) : null,
      districtLookupKey: hasDistrict ? (activeDistrict.lookupKey || null) : null,
      state: hasExplicitState || hasDistrict ? (activeState?.label || '') : '',
      stateKey: hasExplicitState || hasDistrict ? (activeState?.stateKey || null) : null,
      stateLgdCode: hasExplicitState || hasDistrict ? (activeState?.stateLgdCode || null) : null,
      pincode: hasDistrict ? (parts?.pincode || '') : '',
      locationLevel: clean.trim() ? 'settlement' : 'district',
      settlementType: clean.trim() ? (hasDistrict ? 'custom' : null) : null,
      locationSource: 'manual',
    })
    setOpenSuggestions(true)
  }, [activeDistrict, explicitStateRecord, activeState, parts?.pincode, emitLocation])

  const applyDetected = useCallback(detected => {
    if (!detected) return
    setGpsError('')
    setPendingGpsSuggestion(null)
    setOpenDistrictList(false)
    setDistrictFilterDirty(false)
    setDistrictFilterQuery('')
    setOpenSuggestions(false)
    const nextState = findStateRecord(detected.stateKey || detected.state || '')
    const nextDistrict = nextState
      ? findDistrictRecord(nextState.stateKey, detected.districtKey || detected.district || '')
      : null
    const nextVillage = String(detected.village || detected.area || '').trim()
    emitLocation({
      village: nextVillage,
      villageKey: detected.villageKey || null,
      district: nextDistrict?.label || detected.district || '',
      districtTa: nextDistrict?.ta || detected.districtTa || detected.district || '',
      districtKey: nextDistrict?.districtKey || detected.districtKey || null,
      districtLgdCode: nextDistrict?.districtLgdCode || detected.districtLgdCode || null,
      districtLookupKey: nextDistrict?.lookupKey || detected.districtLookupKey || null,
      state: nextState?.label || detected.state || '',
      stateKey: nextState?.stateKey || detected.stateKey || null,
      stateLgdCode: nextState?.stateLgdCode || detected.stateLgdCode || null,
      pincode: detected.pincode || '',
      locationLevel: nextVillage ? 'settlement' : 'district',
      settlementType: nextVillage ? (detected.settlementType || 'gps_area') : null,
      locationSource: detected.source === 'gps_reverse' ? 'gps_reverse' : 'gps_nominatim',
      needsDistrict: Boolean(detected.needsDistrict || !nextDistrict),
    })
    if (!nextDistrict && nextState) {
      setGpsError(`GPS detected ${nextState.label}. Please select your District below.`)
    }
  }, [emitLocation])

  const acceptPendingGps = useCallback(() => {
    if (!pendingGpsSuggestion) return
    userEditedSinceGpsRef.current = false
    applyDetected(pendingGpsSuggestion)
  }, [pendingGpsSuggestion, applyDetected])

  const dismissPendingGps = useCallback(() => {
    setPendingGpsSuggestion(null)
  }, [])

  const resetGpsGuard = useCallback(() => {
    gpsSeqRef.current += 1
    userEditedSinceGpsRef.current = false
    setPendingGpsSuggestion(null)
    setGpsError('')
  }, [])

  const triggerGps = useCallback(async () => {
    if (gpsBusy) return null
    if (!locationSupported) {
      const msg = 'GPS is unavailable in this browser. Please choose your State, District and village.'
      setGpsError(msg)
      showToast(msg, 'info')
      return null
    }
    const reqId = ++gpsSeqRef.current
    userEditedSinceGpsRef.current = false
    setPendingGpsSuggestion(null)
    setGpsError('')
    setGpsBusy(true)
    try {
      const result = await detectLocationViaGps()
      if (reqId !== gpsSeqRef.current) return null

      if (result.resolved) {
        setDetectedSuggestion(result.resolved)
        if (userEditedSinceGpsRef.current) {
          setPendingGpsSuggestion(result.resolved)
          showToast('GPS location found — tap "Apply GPS suggestion" if you want to use it.', 'info')
          return result.resolved
        }
        applyDetected(result.resolved)
        if (result.resolved.district) {
          showToast('Location detected via GPS. Please confirm or edit if needed.', 'success')
        } else {
          showToast('GPS detected your State. Please pick your District below.', 'info')
        }
        return result.resolved
      }

      const failMsg = result.geocodeUnavailable
        ? 'Could not look up area name right now. Please select State and District manually.'
        : 'GPS captured coordinates, but village/district could not be matched. Please choose State and District below.'
      setGpsError(failMsg)
      showToast(failMsg, 'info')
      return null
    } catch (err) {
      if (reqId !== gpsSeqRef.current) return null
      const msg = err?.message || 'Could not detect GPS location. Please choose State and District manually.'
      setGpsError(msg)
      showToast(msg, 'info')
      return null
    } finally {
      if (reqId === gpsSeqRef.current) {
        setGpsBusy(false)
      }
    }
  }, [gpsBusy, applyDetected])

  const districtDisplayValue = useMemo(() => {
    if (districtFilterDirty) return districtFilterQuery
    if (!activeDistrict) return ''
    return lang === 'ta' && activeDistrict.ta ? activeDistrict.ta : activeDistrict.label
  }, [districtFilterDirty, districtFilterQuery, activeDistrict, lang])

  const matchedSummaryLabel = useMemo(() => {
    if (!resolution) return ''
    return formatLocationLabel(resolution, { language: lang, includeState: true })
  }, [resolution, lang])

  return {
    containerRef,
    districtBoxRef,
    openSuggestions,
    setOpenSuggestions,
    openDistrictList,
    setOpenDistrictList,
    allStates,
    activeState,
    activeStateKey,
    isStateImplicitDefault,
    districtsForState,
    filteredDistricts,
    activeDistrict,
    districtDisplayValue,
    villageInputValue,
    customVillageLabel,
    settlementOptions,
    suggestions,
    resolution,
    matchedSummaryLabel,
    gpsBusy,
    gpsError,
    pendingGpsSuggestion,
    detectedSuggestion,
    handleStateChange,
    selectDistrict,
    clearDistrict,
    handleDistrictInput,
    selectSuggestion,
    selectCustomVillage,
    applyDetected,
    acceptPendingGps,
    dismissPendingGps,
    resetGpsGuard,
    triggerGps,
    handleTextChange,
    closeDistrictDropdown: () => {
      setOpenDistrictList(false)
      setDistrictFilterDirty(false)
      setDistrictFilterQuery('')
    },
  }
}
