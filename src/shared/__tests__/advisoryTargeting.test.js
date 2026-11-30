import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropGroupKey } from '../advisoryRules.js'
import {
  formatSubscriberLocation,
  matchesLocationTarget,
  resolveLocationInput,
} from '../advisoryGeo.js'
import {
  ADVISORY_TEMPLATES,
  CROP_TA_LABELS,
  OPT_OUT_FOOTER,
  renderAdvisoryTemplate,
} from '../advisoryTemplates.js'
import {
  cropKey,
  cropKeysForSubscriber,
  enrichSubscribersWithProfiles,
  evaluateBroadcastAudience,
  evaluateSubscriberProfileCompleteness,
  getSubscriberIdentityBadge,
  hasVerifiedConsentForCategory,
  isBroadcastExpired,
  parseAdvisoryBroadcastRequest,
  resolveAdvisoryRenderMode,
  splitCropText,
} from '../advisoryEngine.js'

test('South Indian geo resolver handles English, Tamil aliases, derived towns, and unresolved free text', () => {
  const explicit = resolveLocationInput({ raw: 'Pollachi, Coimbatore' })
  assert.equal(explicit.villageKey, 'pollachi')
  assert.equal(explicit.districtKey, 'coimbatore')
  assert.equal(explicit.stateKey, 'tamil-nadu')
  assert.equal(explicit.confidence, 'explicit_town')
  assert.equal(explicit.locationStatus, 'resolved')

  const derived = resolveLocationInput({ raw: 'பொள்ளாச்சி' })
  assert.equal(derived.villageKey, 'pollachi')
  assert.equal(derived.districtKey, 'coimbatore')
  assert.equal(derived.confidence, 'derived_town')

  const kovai = resolveLocationInput({ raw: 'கோவை மாவட்டம்' })
  assert.equal(kovai.districtKey, 'coimbatore')
  assert.equal(kovai.confidence, 'exact_district')

  const partial = resolveLocationInput({ raw: 'Kallakurichi side' })
  assert.equal(partial.districtKey, null)
  assert.equal(partial.villageKey, null)
  assert.equal(partial.locationStatus, 'unresolved')
  assert.equal(partial.confidence, 'unresolved')

  // Matches both district outbreak and village outbreak cleanly.
  assert.equal(matchesLocationTarget(explicit, { locations: [{ type: 'district', key: 'coimbatore' }] }), true)
  assert.equal(matchesLocationTarget(explicit, { locations: [{ type: 'village', key: 'pollachi' }] }), true)
  assert.equal(matchesLocationTarget(explicit, { locations: [{ type: 'district', key: 'madurai' }] }), false)
})

test('Multi-crop splitter preserves compound crop names while separating lists', () => {
  assert.deepEqual(splitCropText('Paddy / Rice, Cotton, Coconut'), ['Paddy / Rice', 'Cotton', 'Coconut'])
  assert.equal(cropKey('Coconut'), 'coconut')
  assert.equal(cropKey('தேங்காய்'), 'coconut')
  assert.equal(cropKey('Banana'), 'banana')
  assert.equal(cropKey('Arecanut'), 'arecanut')
  assert.deepEqual(cropKeysForSubscriber({ crop: 'Paddy / Rice', profileCrops: ['Cotton', 'Coconut'] }), ['paddy-rice', 'cotton', 'coconut'])
  // Existing cropGroupKey stays unchanged.
  assert.equal(cropGroupKey('Groundnut'), 'other')
})

test('Profile enrichment joins user profiles & orders without confusing farmDistrict and lastOrderDistrict', () => {
  const subs = [
    { id: 'adv-1', name: 'Farmer Partner', phone: '9876543210', crop: 'Coconut', status: 'Active', subscribedAt: '2026-10-01T00:00:00Z' },
    { id: 'adv-2', name: 'Selvi', phone: '9876543211', crop: 'Paddy / Rice', village: 'Cuddalore', district: 'Cuddalore', status: 'Active', subscribedAt: '2026-10-02T00:00:00Z' },
  ]
  const users = [
    { id: 'USR-1', name: 'Arjun', phone: '9876543210', village: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu', crop: 'Coconut, Banana', acreage: 6 },
    { id: 'USR-2', name: 'Farmer 2', phone: '9876543212', district: 'Salem', crop: 'Cotton' },
  ]
  const orders = [
    { id: 'ORD-1', phone: '9876543211', district: 'Villupuram' },
    { id: 'ORD-2', phone: '9876543210', district: 'Madurai' },
  ]

  const enriched = enrichSubscribersWithProfiles(subs, users, orders)
  assert.equal(enriched[0].name, 'Arjun')
  assert.equal(enriched[0].farmDistrict, 'Coimbatore')
  assert.equal(enriched[0].lastOrderDistrict, 'Madurai')
  assert.equal(enriched[0].farmSizeTier, 'large')
  assert.ok(enriched[0].cropKeys.includes('banana'))

  // Order district never overwrites subscriber's farm district.
  assert.equal(enriched[1].farmDistrict, 'Cuddalore')
  assert.equal(enriched[1].lastOrderDistrict, 'Villupuram')
  assert.equal(enriched[1].hasUserProfile, false)
})

test('Consent gating & location unknown exclusion protect broadcast safety', () => {
  const subs = [
    {
      id: 'legacy',
      phone: '9876500001',
      name: 'Murugan',
      crop: 'Paddy / Rice',
      status: 'Active',
      subscribedAt: '2026-09-01',
    },
    {
      id: 'v2-cbe',
      phone: '9876500002',
      name: 'Karthik',
      crop: 'Coconut',
      village: 'Pollachi',
      district: 'Coimbatore',
      villageKey: 'pollachi',
      districtKey: 'coimbatore',
      acreage: 4,
      status: 'Active',
      consent: {
        whatsapp: {
          status: 'confirmed',
          purpose: 'seasonal_advisory',
          categories: ['weekly_crop', 'pest_disease', 'weather', 'farm_profile'],
        },
      },
      subscribedAt: '2026-11-30',
    },
    {
      id: 'unknown-consent',
      phone: '9876500003',
      name: 'Review',
      crop: 'Paddy / Rice',
      districtKey: 'coimbatore',
      consentStatus: 'unknown',
      status: 'Active',
      subscribedAt: '2026-08-01',
    },
  ]

  // Legacy active covers weekly_crop & pest_disease, NOT newly introduced weather.
  assert.equal(hasVerifiedConsentForCategory(subs[0], 'weekly_crop'), true)
  assert.equal(hasVerifiedConsentForCategory(subs[0], 'pest_disease'), true)
  assert.equal(hasVerifiedConsentForCategory(subs[0], 'weather'), false)
  assert.equal(hasVerifiedConsentForCategory(subs[1], 'weather'), true)
  assert.equal(hasVerifiedConsentForCategory(subs[2], 'weekly_crop'), false)

  // Crop-only query includes legacy unknown-location Paddy subscriber.
  const cropOnly = evaluateBroadcastAudience(subs, { targetMode: 'crop', crops: ['paddy'], category: 'weekly_crop' }, { enforceConsent: true })
  assert.deepEqual(cropOnly.eligible.map(s => s.id), ['legacy'])
  assert.equal(cropOnly.excluded.missingConsent, 1)

  // Location outbreak (allCrops: true) hits Coimbatore Coconut subscriber and excludes unknown-location legacy subscriber.
  const locOnly = evaluateBroadcastAudience(subs, {
    targetMode: 'location', allCrops: true, locations: [{ type: 'district', key: 'coimbatore' }], category: 'pest_disease',
  }, { enforceConsent: true })
  assert.deepEqual(locOnly.eligible.map(s => s.id), ['v2-cbe'])
  assert.equal(locOnly.excluded.unknownLocation, 1)

  // Location outbreak with includeUnknownLocation overrides exclusion cleanly.
  const locWithUnknown = evaluateBroadcastAudience(subs, {
    targetMode: 'location', allCrops: true, locations: [{ type: 'district', key: 'coimbatore' }], includeUnknownLocation: true, category: 'pest_disease',
  }, { enforceConsent: true })
  assert.deepEqual(locWithUnknown.eligible.map(s => s.id), ['legacy', 'v2-cbe'])
})

test('Broadcast validation enforces mode boundaries', () => {
  assert.throws(() => parseAdvisoryBroadcastRequest({ message: 'Valid long advisory text', crops: [] }), /at least one crop/)
  assert.throws(() => parseAdvisoryBroadcastRequest({ message: 'Valid long advisory text', targetMode: 'crop', allCrops: true }), /Location/)
  assert.throws(() => parseAdvisoryBroadcastRequest({ message: 'Valid long advisory text', targetMode: 'location', allCrops: true, locations: [] }), /location/i)
  const parsed = parseAdvisoryBroadcastRequest({
    message: 'Coimbatore farmers alert',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'outbreak',
    locations: ['கோவை'],
  })
  assert.equal(parsed.targetMode, 'location')
  assert.equal(parsed.category, 'pest_disease')
  assert.equal(parsed.locations[0].key, 'coimbatore')
})

test('Localized Tamil templates avoid English filler on missing fields and render Pollachi in Tamil', () => {
  const outbreak = ADVISORY_TEMPLATES.find(t => t.id === 'outbreak_alert')
  const renderedTa = renderAdvisoryTemplate(outbreak.languages.ta, {
    name: 'Farmer Partner',
    crop: 'Coconut',
    village: 'Pollachi',
    district: 'Coimbatore',
    villageKey: 'pollachi',
    districtKey: 'coimbatore',
    acreage: 3,
  }, { language: 'ta' })

  assert.match(renderedTa, /பொள்ளாச்சி, கோவை/)
  assert.match(renderedTa, /வணக்கம்,/)
  assert.doesNotMatch(renderedTa, /வணக்கம் Farmer/i)
  assert.match(renderedTa, /தென்னை/)
  assert.ok(renderedTa.endsWith(OPT_OUT_FOOTER))

  const missingLocTa = renderAdvisoryTemplate(outbreak.languages.ta, { name: '', crop: '' }, { language: 'ta' })
  assert.doesNotMatch(missingLocTa, /your area/i)
  assert.match(missingLocTa, /உங்கள் பகுதி/)
  assert.equal(formatSubscriberLocation({ villageKey: 'pollachi', districtKey: 'coimbatore' }, { language: 'ta' }), 'பொள்ளாச்சி, கோவை')
})

test('Multi-crop personalization renders all profile crops in Tamil and English & supports cyclone warnings', () => {
  const multiFarmer = {
    name: 'Karthik Raja',
    crop: 'Paddy / Rice',
    profileCrops: ['Paddy / Rice', 'Cotton', 'Coconut'],
    village: 'Panruti',
    district: 'Cuddalore',
    villageKey: 'panruti',
    districtKey: 'cuddalore',
    acreage: 4.5,
  }
  const cyclone = ADVISORY_TEMPLATES.find(t => t.id === 'cyclone_alert')
  const msgTa = renderAdvisoryTemplate(cyclone.languages.ta, multiFarmer, {
    language: 'ta',
    sourceAgency: 'IMD Chennai',
    sourceReference: 'CYC-2026-09',
  })
  assert.match(msgTa, /நெல், பருத்தி, தென்னை/)
  assert.match(msgTa, /பண்ருட்டி, கடலூர்/)
  assert.match(msgTa, /CYC-2026-09/)
  assert.match(msgTa, /4\.5 ஏக்கர்/)

  const msgEn = renderAdvisoryTemplate(cyclone.languages.en, multiFarmer, {
    language: 'en',
    sourceAgency: 'IMD Chennai',
    sourceReference: 'CYC-2026-09',
  })
  assert.match(msgEn, /Paddy \/ Rice, Cotton, Coconut/)
  assert.match(msgEn, /IMD Chennai \(CYC-2026-09\)/)

  // Unsupported/blank crops in Tamil never leak English words.
  const customOnly = renderAdvisoryTemplate(cyclone.languages.ta, { crop: 'Dragonfruit', profileCrops: ['Dragonfruit'] }, { language: 'ta' })
  assert.doesNotMatch(customOnly, /Dragonfruit/i)
  assert.match(customOnly, /உங்கள் பயிர்கள்/)
})

test('Verified weather/cyclone gate & identity badges enforce safety rules', () => {
  assert.throws(() => parseAdvisoryBroadcastRequest({
    message: 'Cyclone warning for Cuddalore coast today',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'cyclone_alert',
    locations: ['cuddalore'],
  }), /official warning agency/i)

  const ok = parseAdvisoryBroadcastRequest({
    message: 'Cyclone warning for Cuddalore coast today',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'cyclone_alert',
    locations: ['cuddalore'],
    sourceAgency: 'IMD Chennai',
    sourceReference: 'IMD-BUL-14',
  })
  assert.equal(ok.category, 'weather')
  assert.equal(ok.sourceAgency, 'IMD Chennai')

  assert.equal(getSubscriberIdentityBadge({ status: 'Active', hasUserProfile: false }).label, 'Guest · Not OTP verified')
  assert.equal(getSubscriberIdentityBadge({ status: 'Active', hasUserProfile: true, profileCompleteness: 'incomplete' }).label, 'OTP verified · Profile incomplete')
  assert.equal(getSubscriberIdentityBadge({ status: 'Active', hasUserProfile: true, name: 'Arun', phone: '9876543210', village: 'Pollachi', crop: 'Coconut' }).label, 'Verified account · Profile complete')
  assert.equal(getSubscriberIdentityBadge({ status: 'Unsubscribed', hasUserProfile: true }).label, 'Unsubscribed')
  assert.deepEqual(evaluateSubscriberProfileCompleteness({ name: 'Farmer Partner', phone: '123' }).missingFields, ['name', 'phone', 'location', 'crop'])
})

test('Round 12 invariants: renderMode parity, All Crops isolation, Tamil crops, safe delimiters & expiry', () => {
  assert.equal(resolveAdvisoryRenderMode({ templateId: 'greeting', language: undefined, advisoryType: 'seasonal' }), 'legacy')
  assert.equal(resolveAdvisoryRenderMode({ language: 'legacy' }), 'legacy')
  assert.equal(resolveAdvisoryRenderMode({ advisoryType: 'seasonal', message: 'Hello {name}, check your {crop}' }), 'legacy')
  assert.equal(resolveAdvisoryRenderMode({ templateId: 'outbreak_alert', language: 'ta' }), 'template')
  assert.equal(resolveAdvisoryRenderMode({ advisoryType: 'cyclone_alert', message: 'Alert {location}' }), 'template')

  // Safe delimiter splitting preserves unknown compound labels with "&" while splitting known crops.
  assert.deepEqual(splitCropText('Pulses & Oilseeds'), ['Pulses & Oilseeds'])
  assert.deepEqual(splitCropText('Paddy & Cotton'), ['Paddy', 'Cotton'])

  // Tamil crop completeness for all core categories & plantation crops.
  for (const k of ['paddy', 'cotton', 'sugarcane', 'tomato', 'banana', 'coconut', 'arecanut', 'pulses', 'spices', 'flowers', 'plantation', 'millets', 'sunflower', 'sesame', 'cardamom', 'pepper', 'tea', 'coffee']) {
    assert.ok(CROP_TA_LABELS[k], `Missing Tamil crop translation for ${k}`)
  }

  // All Crops subscribers stay excluded from exact single-crop outbreaks unless explicitly opted in.
  const subs = [
    { id: 'all-default', phone: '9876511111', crop: 'All Crops', status: 'Active' },
    { id: 'all-opted', phone: '9876522222', crop: 'All Crops', advisoryPreferences: { allCropAlerts: true }, status: 'Active' },
    { id: 'coconut', phone: '9876533333', crop: 'Coconut', status: 'Active' },
  ]
  const exactRes = evaluateBroadcastAudience(subs, { targetMode: 'crop', cropKeys: ['coconut'] })
  assert.deepEqual(exactRes.eligible.map(s => s.id), ['all-opted', 'coconut'])
  assert.equal(exactRes.excluded.cropMismatch, 1)

  // Removed crop key is replaced, not retained across profile updates.
  const replaced = enrichSubscribersWithProfiles(
    [{ id: 'adv-upd', phone: '9876544444', crop: 'Banana', cropKeys: ['cotton', 'banana'], status: 'Active' }],
    [{ id: 'u1', phone: '9876544444', crop: 'Banana' }],
    []
  )
  assert.deepEqual(replaced[0].cropKeys, ['banana'])

  // Expired validUntil is rejected at creation & flagged by isBroadcastExpired.
  assert.throws(() => parseAdvisoryBroadcastRequest({
    message: 'Cyclone warning test body',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'cyclone_alert',
    locations: ['cuddalore'],
    sourceAgency: 'IMD',
    sourceReference: 'BUL-1',
    validUntil: '2020-01-01T00:00:00Z',
  }), /expired/i)
  assert.equal(isBroadcastExpired({ validUntil: '2020-01-01T00:00:00Z' }), true)
  assert.equal(isBroadcastExpired({ validUntil: '2099-01-01T00:00:00Z' }), false)
})

test('Round 13B unified location: primary/secondary crop isolation, legacy candidate safety, deduplication & GPS cache', async () => {
  const {
    MAX_SECONDARY_ADVISORY_LOCATIONS,
    getMatchedAdvisoryLocations,
    resolveEffectiveAdvisoryLocations,
    validatePrimaryFarmLocation,
  } = await import('../advisoryGeo.js')
  const {
    DETECTED_LOCATION_TTL_MS,
    clearDetectedLocation,
    filterLocationSuggestions,
    readDetectedLocation,
    reverseGeocodeAndCache,
    saveDetectedLocation,
  } = await import('../../storefront/locationCache.js')

  assert.equal(MAX_SECONDARY_ADVISORY_LOCATIONS, 2)

  // 1. Validate auto-derived Pollachi vs unresolved district-missing text.
  const pollachiCheck = validatePrimaryFarmLocation({ village: 'Pollachi' })
  assert.equal(pollachiCheck.ok, true)
  assert.equal(pollachiCheck.resolved.districtKey, 'coimbatore')
  const badCheck = validatePrimaryFarmLocation({ village: 'SomeUnknownHamlet' })
  assert.equal(badCheck.ok, false)
  assert.equal(badCheck.needsDistrict, true)

  // 2. Linked user with incomplete primary MUST NOT auto-promote stale subscriber location.
  const incompleteLinked = resolveEffectiveAdvisoryLocations(
    { id: 'U-INC', village: '', district: '' },
    { id: 'adv-old', village: 'Madurai', district: 'Madurai', villageKey: 'madurai', districtKey: 'madurai', _enrichedFromUser: true, hasUserProfile: true }
  )
  assert.equal(incompleteLinked.primary, null)
  assert.equal(incompleteLinked.effectiveLocations.length, 0)
  assert.equal(incompleteLinked.legacyLocationCandidate?.districtKey, 'madurai')

  // 3. Linked user with Coimbatore/Paddy primary + Thanjavur/Coconut custom secondary + Salem all_alerts:
  const multiFarmer = {
    id: 'adv-multi',
    phone: '9876599901',
    name: 'Karthik',
    crop: 'Paddy / Rice',
    profileCrops: ['Paddy / Rice'],
    cropKeys: ['paddy-rice'],
    village: 'Pollachi',
    district: 'Coimbatore',
    villageKey: 'pollachi',
    districtKey: 'coimbatore',
    hasUserProfile: true,
    _enrichedFromUser: true,
    primaryLocation: {
      locationId: 'primary', role: 'primary', confirmed: true,
      village: 'Pollachi', villageTa: 'பொள்ளாச்சி', villageKey: 'pollachi',
      district: 'Coimbatore', districtTa: 'கோவை', districtKey: 'coimbatore', stateKey: 'tamil-nadu',
    },
    secondaryLocations: [
      {
        locationId: 'advloc-1', village: 'Kumbakonam', district: 'Thanjavur',
        villageKey: 'kumbakonam', districtKey: 'thanjavur', stateKey: 'tamil-nadu',
        cropMode: 'custom', crops: ['Coconut'], cropKeys: ['coconut'], active: true,
      },
      {
        locationId: 'advloc-2', village: 'Salem', district: 'Salem',
        districtKey: 'salem', stateKey: 'tamil-nadu',
        cropMode: 'all_alerts', active: true,
      },
      {
        locationId: 'advloc-overflow', village: 'Erode', district: 'Erode',
        districtKey: 'erode', stateKey: 'tamil-nadu',
        cropMode: 'primary', active: true,
      },
    ],
    status: 'Active',
    subscribedAt: '2026-11-30T00:00:00Z',
  }
  const eff = resolveEffectiveAdvisoryLocations(
    { id: 'U-M', village: 'Pollachi', district: 'Coimbatore', primaryFarmLocation: { confirmed: true, village: 'Pollachi', district: 'Coimbatore', villageKey: 'pollachi', districtKey: 'coimbatore' } },
    multiFarmer
  )
  assert.equal(eff.effectiveLocations.length, 3) // 1 primary + capped 2 secondary
  multiFarmer.effectiveLocations = eff.effectiveLocations

  // Cross-location crop isolation: Coimbatore + Coconut must EXCLUDE farmer!
  const falseCross = evaluateBroadcastAudience([multiFarmer], {
    targetMode: 'crop_location', cropKeys: ['coconut'], locations: [{ type: 'district', key: 'coimbatore' }], category: 'pest_disease',
  })
  assert.equal(falseCross.eligible.length, 0)
  assert.equal(falseCross.excluded.cropMismatch, 1)

  // Thanjavur + Coconut MUST match secondary plot & render Kumbakonam in Tamil!
  const trueSecondary = evaluateBroadcastAudience([multiFarmer], {
    targetMode: 'crop_location', cropKeys: ['coconut'], locations: [{ type: 'district', key: 'thanjavur' }], language: 'ta', category: 'pest_disease',
  })
  assert.equal(trueSecondary.eligible.length, 1)
  assert.deepEqual(trueSecondary.eligible[0].matchedLocationIds, ['advloc-1'])
  const renderedSecondary = renderAdvisoryTemplate(
    ADVISORY_TEMPLATES.find(t => t.id === 'outbreak_alert').languages.ta,
    trueSecondary.eligible[0],
    { language: 'ta' }
  )
  assert.match(renderedSecondary, /கும்பகோணம், தஞ்சாவூர்/)
  assert.doesNotMatch(renderedSecondary, /பொள்ளாச்சி/)

  // all_alerts secondary matches Salem cyclone alert, NEVER Salem Paddy crop broadcast.
  const salemCyc = evaluateBroadcastAudience([multiFarmer], {
    targetMode: 'location', allCrops: true, advisoryType: 'cyclone_alert', locations: [{ type: 'district', key: 'salem' }], category: 'weather',
  })
  assert.equal(salemCyc.eligible.length, 1)
  const salemCrop = evaluateBroadcastAudience([multiFarmer], {
    targetMode: 'crop_location', cropKeys: ['paddy-rice'], locations: [{ type: 'district', key: 'salem' }], category: 'pest_disease',
  })
  assert.equal(salemCrop.eligible.length, 0)

  // Multi-target overlap (Pollachi + Coimbatore) returns 1 deduplicated recipient with both target keys.
  const deduped = evaluateBroadcastAudience([multiFarmer], {
    targetMode: 'location', allCrops: true, advisoryType: 'cyclone_alert',
    locations: [{ type: 'village', key: 'pollachi' }, { type: 'district', key: 'coimbatore' }], category: 'weather',
  })
  assert.equal(deduped.eligible.length, 1)
  assert.deepEqual(deduped.eligible[0].matchedLocationIds, ['primary'])
  assert.ok(deduped.eligible[0].matchedTargetKeys.includes('pollachi'))
  assert.ok(deduped.eligible[0].matchedTargetKeys.includes('coimbatore'))
  assert.equal(getMatchedAdvisoryLocations(eff.effectiveLocations, { locations: ['coimbatore', 'thanjavur'] }).length, 2)

  // 4. Privacy-safe 24h localStorage cache: strips coords, expires at 24h, clears on signout.
  const mem = new Map()
  const store = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  }
  const cached = saveDetectedLocation({ area: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu', lat: 10.65, lng: 77.0, accuracy: 25 }, { visitorId: 'v_test_1', storage: store })
  assert.equal(cached.lat, undefined)
  assert.equal(cached.lng, undefined)
  assert.equal(cached.districtKey, 'coimbatore')
  assert.equal(readDetectedLocation({ visitorId: 'v_test_1', storage: store })?.locationLabel, 'Pollachi, Coimbatore')
  assert.equal(readDetectedLocation({ visitorId: 'v_other', storage: store }), null)
  // Re-save and check 24h expiry.
  saveDetectedLocation({ area: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu' }, { visitorId: 'v_test_2', storage: store })
  assert.equal(readDetectedLocation({ visitorId: 'v_test_2', storage: store, nowMs: Date.now() + DETECTED_LOCATION_TTL_MS + 1000 }), null)
  // Reverse geocode graceful failure returns geocodeFailed: true.
  const failedGeo = await reverseGeocodeAndCache({ lat: 10.6, lng: 77.0 }, { visitorId: 'v_test_3', storage: store, reverseGeocode: async () => ({}) })
  assert.equal(failedGeo.geocodeFailed, true)
  assert.equal(failedGeo.resolved, null)
  clearDetectedLocation({ storage: store })
  assert.ok(filterLocationSuggestions('kovai').some(s => s.key === 'coimbatore'))
})

test('Round 14B Whole-India LGD geo hierarchy, disambiguation, negative state/district mismatch & picker filters', async () => {
  const {
    INDIA_DISTRICTS,
    INDIA_STATES,
    LGD_MANIFEST,
  } = await import('../indiaGeo.js')
  const {
    listStates,
    listDistrictsForState,
    listSettlementsForDistrict,
    searchIndiaLocations,
    validatePrimaryFarmLocation,
  } = await import('../advisoryGeo.js')
  const {
    filterDistrictsForPicker,
    filterSettlementsForPicker,
    filterStatesForPicker,
  } = await import('../../storefront/locationCache.js')

  // 1. Canonical LGD All-India totals (36 States/UTs x 792 Districts).
  assert.equal(LGD_MANIFEST.stateCount, 36)
  assert.equal(LGD_MANIFEST.districtCount, 792)
  assert.equal(INDIA_STATES.length, 36)
  assert.equal(INDIA_DISTRICTS.length, 792)
  assert.equal(listStates().length, 36)
  assert.equal(listDistrictsForState('tamil-nadu').length, 38)
  assert.equal(listDistrictsForState('kerala').length, 14)
  assert.equal(listDistrictsForState('puducherry').length, 4)
  assert.equal(listDistrictsForState('andhra-pradesh').length, 28)
  assert.equal(listDistrictsForState('delhi').length, 13)
  assert.equal(listDistrictsForState('ladakh').length, 8)
  assert.equal(listDistrictsForState('goa').length, 3)
  assert.equal(listDistrictsForState('haryana').length, 23)
  assert.equal(listDistrictsForState('maharashtra').length, 36)

  // Verify Maharashtra modern names & Goa Kushavati + Haryana Hansi exist.
  const mhNames = new Set(listDistrictsForState('maharashtra').map(d => d.label))
  assert.ok(mhNames.has('Chhatrapati Sambhajinagar'))
  assert.ok(mhNames.has('Dharashiv'))
  assert.ok(mhNames.has('Ahilyanagar'))
  assert.ok(listDistrictsForState('goa').some(d => d.label === 'Kushavati'))
  assert.ok(listDistrictsForState('haryana').some(d => d.label === 'Hansi'))

  // Verify no lookupKey collisions across all 792 districts.
  const lookupKeys = new Set(INDIA_DISTRICTS.map(d => d.lookupKey))
  assert.equal(lookupKeys.size, 792)

  // 2. Same-name district disambiguation across States!
  const bilaspurCg = resolveLocationInput({ village: 'Bilaspur', district: 'Bilaspur', state: 'Chhattisgarh' })
  const bilaspurHp = resolveLocationInput({ village: 'Bilaspur', district: 'Bilaspur', state: 'Himachal Pradesh' })
  assert.equal(bilaspurCg.stateKey, 'chhattisgarh')
  assert.equal(bilaspurHp.stateKey, 'himachal-pradesh')
  assert.notEqual(bilaspurCg.districtKey, bilaspurHp.districtKey)
  assert.notEqual(bilaspurCg.districtLookupKey, bilaspurHp.districtLookupKey)

  // 3. Negative cross-state mismatch detection!
  const mismatch = validatePrimaryFarmLocation({ district: 'Cuddalore', state: 'Kerala' })
  assert.equal(mismatch.ok, false)
  assert.equal(mismatch.hierarchyMismatch, true)
  assert.match(mismatch.error, /Tamil Nadu/i)

  // 4. Custom rural hamlet under verified Parent District/State stays valid & preserves state/district!
  const customTown = resolveLocationInput({
    village: 'Kattumannarkoil West',
    district: 'Cuddalore',
    state: 'Tamil Nadu',
  })
  assert.equal(customTown.stateKey, 'tamil-nadu')
  assert.equal(customTown.districtKey, 'cuddalore')
  assert.equal(customTown.village, 'Kattumannarkoil West')
  assert.equal(customTown.settlementType, 'custom')
  assert.equal(customTown.locationLevel, 'settlement')

  // 5. Same-name district target scoping in broadcasts: Chhattisgarh Bilaspur NEVER hits Himachal Pradesh Bilaspur!
  const cgSub = {
    id: 'SUB-CG', phone: '9800011111', crop: 'Paddy / Rice', status: 'Active', optedOutAt: null,
    consent: { whatsapp: { status: 'confirmed' } },
    village: 'Bilaspur', district: 'Bilaspur', state: 'Chhattisgarh',
    stateKey: 'chhattisgarh', districtKey: bilaspurCg.districtKey, districtLookupKey: bilaspurCg.districtLookupKey,
  }
  const hpSub = {
    id: 'SUB-HP', phone: '9800022222', crop: 'Paddy / Rice', status: 'Active', optedOutAt: null,
    consent: { whatsapp: { status: 'confirmed' } },
    village: 'Bilaspur', district: 'Bilaspur', state: 'Himachal Pradesh',
    stateKey: 'himachal-pradesh', districtKey: bilaspurHp.districtKey, districtLookupKey: bilaspurHp.districtLookupKey,
  }
  const evalCg = evaluateBroadcastAudience([cgSub, hpSub], {
    targetMode: 'location', allCrops: true, advisoryType: 'weather_alert',
    locations: [{ type: 'district', key: bilaspurCg.districtKey, stateKey: 'chhattisgarh' }],
    category: 'weather',
  })
  assert.equal(evalCg.eligible.length, 1)
  assert.equal(evalCg.eligible[0].id, 'SUB-CG')

  // 6. Untruncated UI Picker filters (38 TN districts, 14 KL districts, 36 states, Kerala towns).
  assert.equal(filterStatesForPicker('').length, 36)
  assert.equal(filterDistrictsForPicker('tamil-nadu', '').length, 38)
  assert.equal(filterDistrictsForPicker('kerala', '').length, 14)
  assert.ok(filterSettlementsForPicker('kerala', 'palakkad', '').length >= 4)
  assert.ok(listSettlementsForDistrict('tamil-nadu', 'cuddalore').some(t => t.villageKey === 'panruti'))
  assert.ok(searchIndiaLocations({ stateKey: 'maharashtra', query: 'sambhajinagar', limit: 20 }).length >= 1)
})
