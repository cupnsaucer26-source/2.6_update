/**
 * Pure audience matching, profile enrichment, consent verification, and multi-crop
 * normalization engine for Sathyam Agro Mart crop advisories.
 *
 * Designed alongside advisoryRules.js so legacy crop-group functions stay 100%
 * intact while supporting:
 *   - canonical crop keys alongside legacy crop groups,
 *   - canonical district/village targeting & location-only outbreak mode,
 *   - bulk subscriber enrichment from customer profiles (preserving order location separately),
 *   - farm-size tiering and profile filters,
 *   - strict production consent + phone-level STOP suppression checks.
 */

import { CANONICAL_CROPS } from './cropTaxonomy.js'
import { CROP_GROUPS, OTHER_GROUP, SEASONS, cropGroupKey, cropGroupLabel } from './advisoryRules.js'
import {
  formatMatchedLocationLabel,
  getMatchedAdvisoryLocations,
  hasKnownLocation,
  matchesLocationTarget,
  normalizeLocationFilters,
  resolveEffectiveAdvisoryLocations,
  resolveLocationInput,
  resolveSubscriberLocation,
} from './advisoryGeo.js'
import { ADVISORY_TYPES, OPT_OUT_FOOTER, renderAdvisoryTemplate } from './advisoryTemplates.js'

const VALID_CROP_GROUP_KEYS = new Set([...CROP_GROUPS.map(g => g.key), OTHER_GROUP.key])

export const TARGET_MODES = ['crop', 'location', 'crop_location', 'profile']

export const FARM_SIZE_TIERS = [
  { key: 'small', label: 'Small (≤ 2 ac)', min: 0, max: 2 },
  { key: 'medium', label: 'Medium (2–5 ac)', min: 2, max: 5, exclusiveMin: true },
  { key: 'large', label: 'Large (> 5 ac)', min: 5, max: Infinity, exclusiveMin: true },
]

export const MESSAGE_CATEGORY_LABELS = {
  weekly_crop: 'Weekly crop advisory',
  pest_disease: 'Pest & disease outbreak alerts',
  weather: 'Weather & field alerts',
  farm_profile: 'Profile & farm-size care',
}

const VALID_INDIAN_PHONE = /^[6-9]\d{9}$/

/**
 * Normalizes Indian 10-digit mobile numbers without blindly truncating
 * non-Indian numbers via tail slicing.
 */
export function normalizeIndianPhone(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  let ten = ''
  if (digits.length === 10) {
    ten = digits
  } else if (digits.length === 11 && digits.startsWith('0')) {
    ten = digits.slice(1)
  } else if (digits.length === 12 && digits.startsWith('91')) {
    ten = digits.slice(2)
  } else {
    return null
  }
  return VALID_INDIAN_PHONE.test(ten) ? ten : null
}

export function phoneKeyFor(value) {
  const ten = normalizeIndianPhone(value)
  return ten ? `+91${ten}` : ''
}

const EXTRA_CROP_ALIASES = {
  mixed: ['mixed', 'mixed crop', 'mixed crops', 'mixed crop farmer', 'mixed / other crops'],
  groundnut: ['groundnut', 'peanut', 'verkkadalai', 'நிலக்கடலை'],
  turmeric: ['turmeric', 'manjal', 'மஞ்சள்'],
  onion: ['onion', 'vengayam', 'வெங்காயம்'],
  banana: ['வாழை'],
  coconut: ['தென்னை', 'தேங்காய்'],
  'paddy-rice': ['நெல்'],
  cotton: ['பருத்தி'],
  sugarcane: ['கரும்பு'],
  tomato: ['தக்காளி'],
  arecanut: ['பாக்கு'],
  tapioca: ['மரவள்ளி'],
  tubers: ['கிழங்கு', 'கிழங்கு வகைகள்'],
  pulses: ['pulses', 'pulse', 'gram', 'lentils', 'பருப்பு', 'பருப்பு வகைகள்'],
  spices: ['spices', 'spice', 'மசாலா', 'மசாலா பயிர்கள்'],
  flowers: ['flowers', 'flower', 'floriculture', 'மலர்', 'மலர் பயிர்கள்', 'மலர்கள்'],
  plantation: ['plantation', 'plantation crops', 'தோட்டப் பயிர்கள்'],
  millets: ['millets', 'millet', 'ragi', 'cholam', 'kambu', 'சிறுதானியங்கள்'],
  sunflower: ['sunflower', 'சூரியகாந்தி'],
  sesame: ['sesame', 'gingelly', 'எள்'],
  cardamom: ['cardamom', 'ஏலக்காய்'],
  pepper: ['pepper', 'black pepper', 'மிளகு'],
  tea: ['tea', 'தேயிலை'],
  coffee: ['coffee', 'காபி'],
  mango: ['mango', 'மா'],
  okra: ['okra', 'bhindi', 'ladys finger', 'வெண்டைக்காய்'],
  ginger: ['ginger', 'இஞ்சி'],
}

const EXACT_CROP_ALIAS_MAP = new Map()
const EXACT_CROP_LABEL_MAP = new Map()

for (const crop of CANONICAL_CROPS) {
  EXACT_CROP_LABEL_MAP.set(crop.id, crop.title)
  const allAliases = [crop.id, crop.title, crop.filterValue, ...(crop.aliases || []), ...(EXTRA_CROP_ALIASES[crop.id] || [])]
  for (const alias of allAliases) {
    const clean = String(alias || '').toLowerCase().trim()
    if (clean) EXACT_CROP_ALIAS_MAP.set(clean, crop.id)
  }
}
for (const [key, aliases] of Object.entries(EXTRA_CROP_ALIASES)) {
  if (!EXACT_CROP_LABEL_MAP.has(key)) {
    EXACT_CROP_LABEL_MAP.set(key, key === 'mixed' ? 'Mixed / other crops' : key[0].toUpperCase() + key.slice(1))
  }
  for (const alias of aliases) {
    EXACT_CROP_ALIAS_MAP.set(alias.toLowerCase().trim(), key)
  }
}

/**
 * Splits comma/semicolon/newline/pipe crop lists WITHOUT breaking compound
 * crop names ("Paddy / Rice", "Pulses & Oilseeds"). Narrowly splits "&" only
 * when both sides independently resolve to recognized canonical crop aliases.
 */
export function splitCropText(value) {
  if (Array.isArray(value)) {
    return value.flatMap(item => splitCropText(item))
  }
  const str = String(value ?? '').trim()
  if (!str) return []
  return str
    .split(/[,;\n+|]+/)
    .flatMap(rawPart => {
      const part = rawPart.replace(/\s*farmer$/i, '').replace(/\s+/g, ' ').trim()
      if (!part) return []
      const lower = part.toLowerCase()
      if (EXACT_CROP_ALIAS_MAP.has(lower) || /^mixed\s*\/\s*other/i.test(lower) || !part.includes('&')) {
        return [part]
      }
      const ampParts = part.split('&').map(s => s.replace(/\s*farmer$/i, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
      const allKnown = ampParts.length >= 2 && ampParts.every(seg => EXACT_CROP_ALIAS_MAP.has(seg.toLowerCase()) || EXACT_CROP_ALIAS_MAP.has(seg.toLowerCase().replace(/\s*\/\s*/g, ' / ')))
      return allKnown ? ampParts : [part]
    })
}

/**
 * Exact canonical crop identifier (e.g. 'coconut', 'banana', 'arecanut',
 * 'paddy-rice'). Leaves advisoryRules.cropGroupKey() completely untouched.
 */
export function cropKey(value) {
  const cleaned = String(value ?? '')
    .replace(/\s*farmer$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  if (!cleaned) return 'other'
  if (cleaned === 'all crops' || cleaned === 'all') return 'all'
  if (EXACT_CROP_ALIAS_MAP.has(cleaned)) return EXACT_CROP_ALIAS_MAP.get(cleaned)

  // Compact whitespace around slash ("Paddy/Rice" -> "paddy / rice").
  const slashNorm = cleaned.replace(/\s*\/\s*/g, ' / ')
  if (EXACT_CROP_ALIAS_MAP.has(slashNorm)) return EXACT_CROP_ALIAS_MAP.get(slashNorm)

  // Sub-token fallback for phrases like "Organic Coconut".
  for (const [alias, id] of EXACT_CROP_ALIAS_MAP.entries()) {
    if (alias.length >= 4 && new RegExp(`(^|\\b)${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`, 'i').test(cleaned)) {
      return id
    }
  }
  return cleaned.replace(/[^a-z0-9\u0B80-\u0BFF]+/g, '-').replace(/^-|-$/g, '') || 'other'
}

export function cropKeyLabel(key) {
  return EXACT_CROP_LABEL_MAP.get(key) || key
}

export function cropKeysForSubscriber(sub = {}) {
  const keys = new Set()
  const addFrom = val => {
    for (const part of splitCropText(val)) {
      const k = cropKey(part)
      if (k && k !== 'other') keys.add(k)
    }
  }
  if (Array.isArray(sub.cropKeys)) sub.cropKeys.forEach(k => k && keys.add(String(k).toLowerCase()))
  addFrom(sub.crop)
  addFrom(sub.profileCrops)
  return [...keys]
}

export function exactCropCatalogChoices(subscribers = []) {
  const out = new Map()
  for (const crop of CANONICAL_CROPS) {
    out.set(crop.id, { key: crop.id, label: crop.title })
  }
  for (const sub of subscribers || []) {
    for (const k of cropKeysForSubscriber(sub)) {
      if (k && k !== 'all' && k !== 'mixed' && !out.has(k)) {
        out.set(k, { key: k, label: cropKeyLabel(k) })
      }
    }
  }
  return [...out.values()]
}

export function farmSizeTierOf(acreage) {
  const num = Number(acreage)
  if (!Number.isFinite(num) || num <= 0) return 'small'
  if (num <= 2) return 'small'
  if (num <= 5) return 'medium'
  return 'large'
}

export function inferCategoryFromBroadcast(request = {}) {
  if (request.category && MESSAGE_CATEGORY_LABELS[request.category]) return request.category
  const type = String(request.advisoryType || 'seasonal').toLowerCase()
  if (type === 'outbreak') return 'pest_disease'
  if (type === 'weather' || type === 'cyclone_alert' || type === 'flood_alert') return 'weather'
  if (type === 'farm_profile') return 'farm_profile'
  return 'weekly_crop'
}

export function isGenericFarmerName(name) {
  const clean = String(name ?? '').trim()
  return !clean || /^farmer(?:\s+partner)?$/i.test(clean)
}

export function evaluateSubscriberProfileCompleteness(record = {}) {
  const missingFields = []
  if (isGenericFarmerName(record?.name)) missingFields.push('name')
  if (!normalizeIndianPhone(record?.phone)) missingFields.push('phone')
  const hasPlace = Boolean(
    String(record?.village || '').trim() ||
    String(record?.district || '').trim() ||
    record?.villageKey ||
    record?.districtKey ||
    String(record?.locationRaw || '').trim()
  )
  if (!hasPlace) missingFields.push('location')
  const hasCrop = Boolean(splitCropText(record?.crop).length || (Array.isArray(record?.profileCrops) && record.profileCrops.length))
  if (!hasCrop) missingFields.push('crop')
  return {
    complete: missingFields.length === 0,
    completeness: missingFields.length === 0 ? 'complete' : 'incomplete',
    missingFields,
  }
}

export function getSubscriberIdentityBadge(sub = {}) {
  if (!sub || sub.status === 'Unsubscribed' || sub.optedOutAt) {
    return { key: 'unsubscribed', label: 'Unsubscribed' }
  }
  const hasAccount = Boolean(sub.hasUserProfile || sub.userId || sub.profileLinkStatus === 'linked')
  if (!hasAccount) {
    return { key: 'guest', label: 'Guest · Not OTP verified' }
  }
  const comp = sub.profileCompleteness || evaluateSubscriberProfileCompleteness(sub).completeness
  if (comp !== 'complete') {
    return { key: 'incomplete', label: 'OTP verified · Profile incomplete' }
  }
  return { key: 'verified', label: 'Verified account · Profile complete' }
}

/**
 * Checks whether a subscriber has valid WhatsApp advisory consent for a given
 * advisory category, without falsely unlocking new categories (like weather or
 * farm_profile) for old v1 form subscribers who only opted into weekly crop &
 * disease alerts.
 */
export function hasVerifiedConsentForCategory(sub, category = 'weekly_crop') {
  if (!sub || sub.status === 'Unsubscribed' || sub.optedOutAt) return false

  const explicit = sub.consent?.whatsapp
  if (explicit) {
    if (explicit.status !== 'confirmed') return false
    if (explicit.purpose && explicit.purpose !== 'seasonal_advisory') return false
    if (Array.isArray(explicit.categories)) {
      if (explicit.categories.length && !explicit.categories.includes(category)) return false
    } else if (explicit.categories && typeof explicit.categories === 'object') {
      const catMap = {
        weekly_crop: explicit.categories.weeklyCrop,
        pest_disease: explicit.categories.pestDisease,
        weather: explicit.categories.weatherCyclone ?? explicit.categories.weather,
        farm_profile: explicit.categories.farmProfile ?? explicit.categories.weeklyCrop,
      }
      if (catMap[category] === false) return false
    }
    if (category === 'weekly_crop' && sub.preferences?.seasonalAdvisory === false) return false
    if (category === 'pest_disease' && sub.preferences?.diseaseAlerts === false) return false
    if (category === 'weather' && sub.preferences?.weatherAlerts === false) return false
    if (category === 'farm_profile' && sub.preferences?.farmProfile === false) return false
    return true
  }

  // Explicitly flagged unknown-consent rows require fresh storefront confirmation.
  if (sub.consentStatus === 'unknown' || sub.consentStatus === 'needs_review') return false

  // Verified legacy v1 storefront sign-up disclosed weekly crop + disease & pest alerts.
  if (category === 'weekly_crop' || category === 'pest_disease') return true
  return false
}

/**
 * Production WhatsApp delivery authorization gate. Checks status, phone-level
 * STOP suppressions, valid Indian phone format, and category consent.
 */
export function isAdvisoryEligible(sub, category = 'weekly_crop', { suppressedPhones = new Set() } = {}) {
  if (!sub || sub.status === 'Unsubscribed' || sub.optedOutAt) return false
  const phone = normalizeIndianPhone(sub.phone)
  if (!phone) return false
  if (suppressedPhones instanceof Set && suppressedPhones.has(phone)) return false
  return hasVerifiedConsentForCategory(sub, category)
}

/**
 * Bulk-joins active advisory subscribers with registered farmer profiles and
 * historical order delivery districts (kept strictly separate from farmDistrict).
 * Uses O(1) indexed maps — zero N+1 database queries.
 */
export function enrichSubscribersWithProfiles(subscribers = [], users = [], orders = []) {
  const userByPhone = new Map()
  const userById = new Map()
  for (const user of users || []) {
    if (user?.id) userById.set(String(user.id), user)
    const phone = normalizeIndianPhone(user?.phone)
    if (!phone) continue
    const prev = userByPhone.get(phone)
    // Prefer dedicated farmer/customer account over staff account sharing a phone.
    const isFarmer = !prev || (!['admin', 'staff', 'employee', 'delivery'].includes(user.role) && ['admin', 'staff', 'employee', 'delivery'].includes(prev.role))
    if (isFarmer) userByPhone.set(phone, user)
  }

  const orderSummaryByPhone = new Map()
  for (const order of orders || []) {
    const phone = normalizeIndianPhone(order?.phone || order?.addressDetails?.phone)
    if (!phone) continue
    const district = String(order?.district || order?.addressDetails?.district || '').trim()
    const entry = orderSummaryByPhone.get(phone) || { count: 0, lastOrderDistrict: '' }
    entry.count += 1
    if (district) entry.lastOrderDistrict = district
    orderSummaryByPhone.set(phone, entry)
  }

  return (subscribers || []).map(sub => {
    const phone = normalizeIndianPhone(sub.phone) || String(sub.phone ?? '').replace(/\D/g, '')
    const linkedUser = (sub.userId && userById.get(String(sub.userId))) || (phone ? userByPhone.get(phone) || null : null)
    const orderInfo = phone ? orderSummaryByPhone.get(phone) || null : null

    const effective = resolveEffectiveAdvisoryLocations(linkedUser, {
      ...sub,
      _enrichedFromUser: Boolean(linkedUser),
      hasUserProfile: Boolean(linkedUser),
    })
    const primaryLoc = effective.primary
    const emptyLoc = resolveLocationInput({ source: linkedUser ? 'user_profile' : 'legacy_unknown' })
    const effectiveLoc = primaryLoc || emptyLoc
    const rawName = String(sub.name || '').trim()
    const cleanName = (!rawName || /^farmer partner$/i.test(rawName)) && linkedUser?.name
      ? linkedUser.name
      : (rawName || 'Farmer Partner')

    const subCrops = splitCropText(sub.crop)
    const profileCrops = linkedUser?.crop ? splitCropText(linkedUser.crop) : []
    const mergedCrops = []
    const seenCropKeys = new Set()
    for (const c of [...subCrops, ...profileCrops]) {
      const ck = cropKey(c)
      const sig = ck && ck !== 'other' ? ck : c.toLowerCase()
      if (!sig || seenCropKeys.has(sig)) continue
      seenCropKeys.add(sig)
      mergedCrops.push(c)
    }
    const acreageNum = Number(sub.acreage ?? sub.acres)
    const resolvedAcreage = Number.isFinite(acreageNum) && acreageNum > 0
      ? acreageNum
      : (Number(linkedUser?.acreage) > 0 ? Number(linkedUser.acreage) : 1)

    const villageForCompleteness = linkedUser ? (primaryLoc?.village || '') : (effectiveLoc.village || sub.village || '')
    const districtForCompleteness = linkedUser ? (primaryLoc?.district || '') : (effectiveLoc.district || sub.district || '')
    const completeness = evaluateSubscriberProfileCompleteness({
      name: cleanName,
      phone,
      village: villageForCompleteness,
      district: districtForCompleteness,
      crop: sub.crop,
      profileCrops: mergedCrops,
    })

    const resolvedCropKeys = mergedCrops.length
      ? cropKeysForSubscriber({ profileCrops: mergedCrops })
      : cropKeysForSubscriber(sub)

    return {
      ...sub,
      phone,
      phoneKey: sub.phoneKey || (phone ? `+91${phone}` : ''),
      name: cleanName,
      village: linkedUser ? (primaryLoc?.village || '') : (effectiveLoc.village || sub.village || ''),
      villageTa: effectiveLoc.villageTa || '',
      villageKey: effectiveLoc.villageKey || null,
      district: linkedUser ? (primaryLoc?.district || '') : (effectiveLoc.district || sub.district || ''),
      districtTa: effectiveLoc.districtTa || '',
      districtKey: effectiveLoc.districtKey || null,
      state: linkedUser ? (primaryLoc?.state || '') : (effectiveLoc.state || sub.state || ''),
      stateKey: effectiveLoc.stateKey || null,
      farmDistrict: effectiveLoc.district || '',
      lastOrderDistrict: orderInfo?.lastOrderDistrict || '',
      orderCount: orderInfo?.count || 0,
      locationRaw: effectiveLoc.locationRaw || '',
      locationConfidence: effectiveLoc.confidence || 'unresolved',
      locationStatus: effectiveLoc.locationStatus || 'unresolved',
      locationSource: effectiveLoc.locationSource || sub.location?.source || 'legacy_unknown',
      locationProvenance: primaryLoc?.provenance || 'unresolved',
      primaryLocation: effective.primary,
      secondaryLocations: effective.secondary,
      effectiveLocations: effective.effectiveLocations,
      legacyLocationCandidate: effective.legacyLocationCandidate,
      _enrichedFromUser: Boolean(linkedUser),
      acreage: resolvedAcreage,
      farmSizeTier: farmSizeTierOf(resolvedAcreage),
      profileCrops: mergedCrops,
      cropKeys: resolvedCropKeys,
      hasUserProfile: Boolean(linkedUser),
      userId: linkedUser?.id || sub.userId || null,
      profileLinkStatus: linkedUser || sub.userId ? 'linked' : (sub.profileLinkStatus || 'guest'),
      profileCompleteness: completeness.completeness,
      missingProfileFields: completeness.missingFields,
    }
  })
}

export function buildPhoneSuppressionSet(subscribers = [], consentEvents = []) {
  const suppressed = new Set()
  // Any explicit Unsubscribed record suppresses that phone globally unless a
  // newer active record with explicit reconsent is the canonical latest record.
  const latestByPhone = new Map()
  for (const sub of subscribers || []) {
    const phone = normalizeIndianPhone(sub?.phone)
    if (!phone) continue
    const prev = latestByPhone.get(phone)
    if (!prev || new Date(sub.subscribedAt || 0) >= new Date(prev.subscribedAt || 0)) {
      latestByPhone.set(phone, sub)
    }
  }
  for (const [phone, latest] of latestByPhone.entries()) {
    if (latest.status === 'Unsubscribed' || latest.optedOutAt) {
      suppressed.add(phone)
    }
  }
  for (const evt of consentEvents || []) {
    const phone = normalizeIndianPhone(evt?.phone || evt?.phoneKey)
    if (!phone) continue
    if (evt.event === 'unsubscribed') suppressed.add(phone)
    else if (evt.event === 'reconsented' || evt.event === 'subscribed') suppressed.delete(phone)
  }
  return suppressed
}

/**
 * Authoritative renderer resolver shared between Admin Preview and WhatsApp
 * Delivery Worker so preview and actual delivery never diverge.
 */
export function resolveAdvisoryRenderMode(broadcast = {}) {
  const { renderMode, templateId, language, advisoryType, message } = broadcast || {}
  if (renderMode === 'legacy' || templateId === 'greeting' || language === 'legacy') {
    return 'legacy'
  }
  if (renderMode === 'template') return 'template'
  if (
    (templateId && templateId !== 'greeting') ||
    language === 'ta' ||
    language === 'en' ||
    (advisoryType && advisoryType !== 'seasonal') ||
    /\{(crops|location|village|district|acreage|sourceagency|sourcereference)\}/i.test(String(message || ''))
  ) {
    return 'template'
  }
  return 'legacy'
}

export function isBroadcastExpired(broadcast = {}, nowMs = Date.now()) {
  if (!broadcast?.validUntil) return false
  const ms = Date.parse(String(broadcast.validUntil))
  return Number.isFinite(ms) && ms <= nowMs
}

export function parseAdvisoryBroadcastRequest(body = {}, { legacyCropGroupFn = cropGroupLabel, requireWeatherSource = true } = {}) {
  const targetMode = TARGET_MODES.includes(body.targetMode) ? body.targetMode : (body.targetMode ? null : 'crop')
  if (!targetMode) throw new Error('Invalid targeting mode.')

  const advisoryType = ADVISORY_TYPES.includes(body.advisoryType) ? body.advisoryType : 'seasonal'
  const category = inferCategoryFromBroadcast({ ...body, advisoryType })
  const allCrops = body.allCrops === true

  const sourceAgency = String(body.sourceAgency || '').trim().slice(0, 80)
  const sourceReference = String(body.sourceReference || '').trim().slice(0, 120)
  const severity = ['info', 'advisory', 'watch', 'warning', 'emergency'].includes(body.severity) ? body.severity : (advisoryType === 'cyclone_alert' ? 'warning' : 'advisory')
  let validUntil = ''
  if (body.validUntil) {
    const rawValid = String(body.validUntil).trim().slice(0, 40)
    const parsedMs = Date.parse(rawValid)
    if (!Number.isFinite(parsedMs)) {
      throw new Error('Alert expiry (validUntil) must be a valid date/time.')
    }
    if (parsedMs <= Date.now()) {
      throw new Error('Alert validity window (validUntil) has already expired.')
    }
    validUntil = new Date(parsedMs).toISOString()
  }
  const isWeatherWarning = advisoryType === 'cyclone_alert' || advisoryType === 'weather' || advisoryType === 'flood_alert'
  if (requireWeatherSource && isWeatherWarning && (!sourceAgency || !sourceReference)) {
    throw new Error('Weather & cyclone warnings require an official warning agency and bulletin reference.')
  }

  const crops = Array.isArray(body.crops)
    ? [...new Set(body.crops.map(c => String(c || '').trim().toLowerCase()).filter(c => VALID_CROP_GROUP_KEYS.has(c)))]
    : []
  const cropKeys = Array.isArray(body.cropKeys)
    ? [...new Set(body.cropKeys.map(k => cropKey(k)).filter(k => k && k !== 'other'))]
    : []
  const locations = normalizeLocationFilters(body.locations || [])
  const seasonByLower = new Map(SEASONS.map(s => [s.toLowerCase(), s]))
  const seasons = Array.isArray(body.seasons)
    ? [...new Set(body.seasons.map(s => seasonByLower.get(String(s || '').trim().toLowerCase())).filter(Boolean))]
    : []
  const farmSizes = Array.isArray(body.farmSizes)
    ? [...new Set(body.farmSizes.map(s => String(s || '').trim().toLowerCase()).filter(s => FARM_SIZE_TIERS.some(t => t.key === s)))]
    : []
  const includeUnknownLocation = body.includeUnknownLocation === true
  const onlyRegisteredFarmers = body.onlyRegisteredFarmers === true
  const language = body.language === 'ta' || body.language === 'en' ? body.language : undefined
  const templateId = String(body.templateId || '').trim().slice(0, 40)

  if (targetMode === 'crop') {
    if (allCrops) throw new Error('Switch to Location or Profile mode to target all crops.')
    if (!crops.length && !cropKeys.length) throw new Error('Choose at least one crop group.')
  } else if (targetMode === 'location') {
    if (!allCrops || !locations.length) {
      throw new Error('Choose at least one location and enable All crops for location alerts.')
    }
    if (crops.length || cropKeys.length) {
      throw new Error('Clear specific crop filters in All-crops location mode, or switch to Crop + Location mode.')
    }
  } else if (targetMode === 'crop_location') {
    if ((!crops.length && !cropKeys.length) || !locations.length) {
      throw new Error('Choose at least one crop and at least one location.')
    }
  } else if (targetMode === 'profile') {
    if (!crops.length && !cropKeys.length && !locations.length && !seasons.length && !farmSizes.length && !onlyRegisteredFarmers && !allCrops) {
      throw new Error('Choose at least one farmer profile filter.')
    }
  }

  const message = String(body.message || '').replace(/\r\n?/g, '\n').trim()
  if (message.length < 10) throw new Error('Write at least 10 characters for the advisory message.')
  if (message.length > 1500) throw new Error('Advisory message must stay under 1500 characters.')

  const rawTitle = String(body.title || '').trim().slice(0, 80)
  const firstCropLabel = crops[0]
    ? (legacyCropGroupFn ? legacyCropGroupFn(crops[0]) : crops[0])
    : (cropKeys[0] ? cropKeyLabel(cropKeys[0]) : 'Farmers')
  const title = rawTitle || (locations.length && !crops.length && !cropKeys.length
    ? `${locations.map(l => l.label).slice(0, 2).join(', ')} advisory`
    : `${firstCropLabel} advisory`)

  const renderMode = resolveAdvisoryRenderMode({
    renderMode: body.renderMode,
    templateId,
    language,
    advisoryType,
    message,
  })

  return {
    title,
    message,
    targetMode,
    advisoryType,
    category,
    templateId,
    renderMode,
    language,
    allCrops,
    crops,
    cropKeys,
    locations,
    seasons,
    farmSizes,
    includeUnknownLocation,
    onlyRegisteredFarmers,
    sourceAgency,
    sourceReference,
    severity,
    validUntil,
  }
}

const ALL_ALERTS_ALLOWED_TYPES = new Set([
  'weather',
  'weather_alert',
  'cyclone_alert',
  'flood_alert',
  'general_area_alert',
])

function isAllAlertsBroadcastEligible(filters = {}, hasCropRestriction = false) {
  if (hasCropRestriction) return false
  const advType = String(filters?.advisoryType || '').toLowerCase()
  return filters?.category === 'weather' || ALL_ALERTS_ALLOWED_TYPES.has(advType)
}

function doesLocationMatchCrops(loc, sub, { crops, cropKeys, cropGroupFn }) {
  if (loc?.role === 'secondary' && loc.cropMode === 'all_alerts') {
    return false
  }
  if (loc?.role === 'secondary' && loc.cropMode === 'custom') {
    const locCropList = splitCropText(loc.crops || [])
    const locKeys = new Set([
      ...(Array.isArray(loc.cropKeys) ? loc.cropKeys.map(k => cropKey(k)) : []),
      ...locCropList.map(c => cropKey(c)).filter(k => k && k !== 'other'),
    ])
    const locGroups = locCropList.map(c => (cropGroupFn ? cropGroupFn(c) : 'other'))
    const groupHit = locGroups.some(g => crops.has(g))
    const exactHit = [...cropKeys].some(k => locKeys.has(k))
    const allCropsLoc = locKeys.has('all')
    const allCropOptIn = loc.allCropAlerts === true || sub?.advisoryPreferences?.allCropAlerts === true
    return Boolean(groupHit || exactHit || (allCropsLoc && (crops.size > 0 || allCropOptIn)))
  }

  const subCropKeys = new Set(cropKeysForSubscriber(sub))
  const subGroup = cropGroupFn ? cropGroupFn(sub.crop) : 'other'
  const subProfileGroups = (sub.profileCrops || []).map(c => (cropGroupFn ? cropGroupFn(c) : 'other'))
  const groupHit = crops.has(subGroup) || subProfileGroups.some(g => crops.has(g))
  const exactHit = [...cropKeys].some(k => subCropKeys.has(k))
  const allCropsFarmer = subCropKeys.has('all')
  const allCropOptIn = sub.advisoryPreferences?.allCropAlerts === true
  return Boolean(groupHit || exactHit || (allCropsFarmer && (crops.size > 0 || allCropOptIn)))
}

function summarizeMatchedLocations(matched = [], language = 'en') {
  const seenIds = new Set()
  const matchedLocationIds = []
  const matchedTargetKeys = new Set()
  const matchedLocations = []
  for (const loc of matched || []) {
    const id = String(loc.locationId || (loc.role === 'primary' ? 'primary' : loc.canonicalKey || 'loc'))
    if (!seenIds.has(id)) {
      seenIds.add(id)
      matchedLocationIds.push(id)
      matchedLocations.push({
        locationId: id,
        role: loc.role || 'primary',
        village: loc.village || '',
        villageTa: loc.villageTa || '',
        villageKey: loc.villageKey || null,
        district: loc.district || '',
        districtTa: loc.districtTa || '',
        districtKey: loc.districtKey || null,
        state: loc.state || '',
        stateKey: loc.stateKey || null,
        cropMode: loc.cropMode || 'primary',
      })
    }
    for (const tk of loc.matchedTargetKeys || []) {
      if (tk) matchedTargetKeys.add(tk)
    }
  }
  return {
    matchedLocations,
    matchedLocationIds,
    matchedTargetKeys: [...matchedTargetKeys],
    matchedLocationLabel: formatMatchedLocationLabel(matchedLocations, { language }),
  }
}

/**
 * Evaluates full audience eligibility and exclusion counts so admin previews
 * and broadcast creation produce identical server-authoritative numbers.
 */
export function evaluateBroadcastAudience(
  subscribers = [],
  filters = {},
  { cropGroupFn = cropGroupKey, suppressedPhones = new Set(), enforceConsent = false } = {}
) {
  const excluded = {
    unsubscribed: 0,
    missingConsent: 0,
    unknownLocation: 0,
    locationMismatch: 0,
    cropMismatch: 0,
    seasonMismatch: 0,
    farmSizeMismatch: 0,
    profileOnlyMismatch: 0,
    invalidPhone: 0,
    duplicates: 0,
  }

  // Deduplicate keeping newest record per phone.
  const latestByPhone = new Map()
  let dupCount = 0
  for (const sub of subscribers || []) {
    const phone = normalizeIndianPhone(sub?.phone)
    if (!phone) {
      excluded.invalidPhone += 1
      continue
    }
    const prev = latestByPhone.get(phone)
    if (!prev) {
      latestByPhone.set(phone, sub)
    } else {
      dupCount += 1
      if (new Date(sub.subscribedAt || 0) >= new Date(prev.subscribedAt || 0)) {
        latestByPhone.set(phone, sub)
      }
    }
  }
  excluded.duplicates = dupCount

  const category = inferCategoryFromBroadcast(filters)
  const crops = new Set((filters.crops || []).map(c => String(c).toLowerCase()))
  const cropKeys = new Set((filters.cropKeys || []).map(k => cropKey(k)))
  const hasCropRestriction = filters.allCrops !== true && (crops.size > 0 || cropKeys.size > 0)
  const locations = normalizeLocationFilters(filters.locations || [])
  const seasons = new Set((filters.seasons || []).map(s => String(s).toLowerCase()))
  const farmSizes = new Set((filters.farmSizes || []).map(s => String(s).toLowerCase()))
  const lang = filters.language === 'ta' ? 'ta' : 'en'

  const eligible = []
  for (const sub of latestByPhone.values()) {
    const phone = normalizeIndianPhone(sub.phone)
    if (sub.status === 'Unsubscribed' || sub.optedOutAt || suppressedPhones.has(phone)) {
      excluded.unsubscribed += 1
      continue
    }
    if (enforceConsent && !hasVerifiedConsentForCategory(sub, category)) {
      excluded.missingConsent += 1
      continue
    }
    if (filters.onlyRegisteredFarmers && !sub.hasUserProfile) {
      excluded.profileOnlyMismatch += 1
      continue
    }

    const effectiveLocs = Array.isArray(sub.effectiveLocations)
      ? sub.effectiveLocations
      : resolveEffectiveAdvisoryLocations(null, sub).effectiveLocations

    let matchedSummary = null
    if (locations.length) {
      if (!effectiveLocs.length) {
        if (!filters.includeUnknownLocation) {
          excluded.unknownLocation += 1
          continue
        }
        if (hasCropRestriction && !doesLocationMatchCrops(null, sub, { crops, cropKeys, cropGroupFn })) {
          excluded.cropMismatch += 1
          continue
        }
      } else {
        const matchedByGeo = getMatchedAdvisoryLocations(effectiveLocs, { locations })
        if (!matchedByGeo.length) {
          excluded.locationMismatch += 1
          continue
        }
        if (hasCropRestriction) {
          const matchedBoth = matchedByGeo.filter(loc => doesLocationMatchCrops(loc, sub, { crops, cropKeys, cropGroupFn }))
          if (!matchedBoth.length) {
            excluded.cropMismatch += 1
            continue
          }
          matchedSummary = summarizeMatchedLocations(matchedBoth, lang)
        } else {
          const matchedAllowed = matchedByGeo.filter(
            loc => loc.cropMode !== 'all_alerts' || isAllAlertsBroadcastEligible(filters, hasCropRestriction)
          )
          if (!matchedAllowed.length) {
            excluded.locationMismatch += 1
            continue
          }
          matchedSummary = summarizeMatchedLocations(matchedAllowed, lang)
        }
      }
    } else if (hasCropRestriction) {
      const locsToCheck = effectiveLocs.length ? effectiveLocs : [null]
      const anyCropHit = locsToCheck.some(loc => doesLocationMatchCrops(loc, sub, { crops, cropKeys, cropGroupFn }))
      if (!anyCropHit) {
        excluded.cropMismatch += 1
        continue
      }
    } else if (filters.allCrops !== true && (filters.targetMode === 'crop' || !filters.targetMode)) {
      // Legacy empty crop array matches nobody.
      excluded.cropMismatch += 1
      continue
    }

    if (seasons.size && !seasons.has(String(sub.season || '').toLowerCase())) {
      excluded.seasonMismatch += 1
      continue
    }

    if (farmSizes.size && !farmSizes.has(sub.farmSizeTier || farmSizeTierOf(sub.acreage ?? sub.acres))) {
      excluded.farmSizeMismatch += 1
      continue
    }

    eligible.push(matchedSummary ? { ...sub, ...matchedSummary } : sub)
  }

  return { eligible, excluded }
}

export { OPT_OUT_FOOTER, renderAdvisoryTemplate }
