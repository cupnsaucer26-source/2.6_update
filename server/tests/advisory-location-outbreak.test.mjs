import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { ADVISORY_GREETING } from '../../src/shared/advisoryRules.js'

Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: '',
  OTP_HASH_SECRET: 'test-secret',
  AUTH_TOKEN_SECRET: 'test-secret',
  WASENDER_API_KEY: 'test-key',
  WASENDER_API_URL: 'https://wasender.test/api/send-message',
  WASENDER_MIN_GAP_MS: '0',
  WASENDER_GAP_JITTER_MS: '0',
  WASENDER_CHECK_NUMBERS: 'off',
})
for (let slot = 2; slot <= 10; slot++) delete process.env[`WASENDER_API_KEY_${slot}`]

const { db } = await import('../db.js')
const { default: app } = await import('../server.js')
const { signToken } = await import('../security.js')

console.log = () => {}
console.warn = () => {}

const admin = { id: 'U-ADMIN', name: 'Admin', role: 'admin', status: 'active', password: 'hash' }
let subscribers
let users
let orders
let broadcasts
let consentEvents
const kv = new Map()

Object.assign(db, {
  kvGet: async (key) => kv.get(key) ?? null,
  kvSet: async (key, value) => { kv.set(key, value); return value },
  kvDelete: async (key) => kv.delete(key),
  kvGetMany: async (keys) => new Map(keys.filter((k) => kv.has(k)).map((k) => [k, kv.get(k)])),
  kvClaimSlot: async () => 0,
  kvIncrement: async () => 1,
  getUserById: async (id) => (id === admin.id ? admin : structuredClone(users.find(u => u.id === id) || null)),
  getUserByIdentifier: async (identifier, opts = {}) => structuredClone(users.find(u => u.phone === identifier && (!opts.roles || opts.roles.includes(u.role))) || null),
  getProfileFields: async () => [
    { id: 'name', title: 'Full name', type: 'text', required: true, editable: true },
    { id: 'phone', title: 'Mobile number', type: 'tel', required: true, editable: false },
    { id: 'village', title: 'Village / town', type: 'text', required: true, editable: true },
    { id: 'district', title: 'District', type: 'text', required: false, editable: true },
    { id: 'state', title: 'State', type: 'text', required: false, editable: true },
    { id: 'crop', title: 'Your crops', type: 'select', required: false, editable: true },
    { id: 'acreage', title: 'Farm size (acres)', type: 'number', required: false, editable: true },
  ],
  getCatalogOptions: async () => ({ crops: ['Paddy / Rice', 'Cotton', 'Coconut', 'Banana'] }),
  createUser: async (u) => {
    const created = { ...u, id: `USR-${users.length + 1}`, role: u.role || 'farmer', status: 'active', password: u.password || 'hash' }
    users.push(created)
    return structuredClone(created)
  },
  updateUser: async (id, patch) => {
    const u = users.find(x => x.id === id)
    return u ? structuredClone(Object.assign(u, patch)) : null
  },
  setUserSessionId: async (id, sessionId) => {
    const u = users.find(x => x.id === id)
    if (u) u.sessionId = sessionId
    return true
  },
  updateUserProfile: async (id, patch) => {
    const u = users.find(x => x.id === id)
    if (!u) return null
    for (const k of ['name', 'village', 'district', 'state', 'crop', 'acreage']) {
      if (patch[k] !== undefined) u[k] = patch[k]
    }
    return structuredClone(u)
  },
  getAdvisorySubscribers: async () => structuredClone(subscribers),
  getAdvisorySubscriberByPhone: async (phone) => {
    const list = subscribers.filter(s => s.phone === phone).sort((a, b) => new Date(b.subscribedAt || 0) - new Date(a.subscribedAt || 0))
    return structuredClone(list[0] || null)
  },
  getAdvisoryEnrichmentSources: async () => structuredClone({ users, orders }),
  getAdvisoryConsentEvents: async () => structuredClone(consentEvents),
  recordAdvisoryConsentEvent: async (evt) => {
    const item = { ...evt, id: evt.id || `ace-${crypto.randomBytes(3).toString('hex')}`, occurredAt: evt.occurredAt || new Date().toISOString() }
    consentEvents.unshift(item)
    return structuredClone(item)
  },
  upsertAdvisorySubscriber: async (sub, { explicitConsent = false, reconsent = false, expectedStatus = '', restoreSecondaryIds = [], language = 'en', source = 'storefront' } = {}) => {
    const matches = subscribers.filter(s => s.phone === sub.phone)
    matches.sort((a, b) => new Date(b.subscribedAt || 0) - new Date(a.subscribedAt || 0))
    const latest = matches[0]
    if (latest && sub.idempotencyKey && latest.lastIdempotencyKey === sub.idempotencyKey) {
      return { data: structuredClone(latest), created: false, reactivated: false, blockedUnsubscribed: false, idempotentReplay: true }
    }
    const now = new Date().toISOString()
    if (!latest) {
      const created = { ...sub, firstSubscribedAt: sub.subscribedAt || now, updatedAt: now, optedOutAt: null, optOutSource: null, suppressionSource: null, ...(sub.idempotencyKey ? { lastIdempotencyKey: sub.idempotencyKey } : {}) }
      subscribers.unshift(created)
      consentEvents.unshift({ subscriberId: sub.id, phone: sub.phone, event: 'subscribed', source, language, occurredAt: now })
      return { data: structuredClone(created), created: true, reactivated: false, blockedUnsubscribed: false }
    }
    const isUnsub = latest.status === 'Unsubscribed' || Boolean(latest.optedOutAt)
    if (expectedStatus === 'Active' && isUnsub) {
      throw Object.assign(new Error('Subscription was unsubscribed in another session. Please re-subscribe with fresh consent.'), { code: 'SUBSCRIPTION_UNSUBSCRIBED' })
    }
    if (isUnsub && (!explicitConsent || !reconsent)) {
      return { data: structuredClone(latest), created: false, reactivated: false, blockedUnsubscribed: true }
    }
    if (isUnsub && reconsent && Array.isArray(latest.secondaryLocations) && restoreSecondaryIds.length) {
      const wantSet = new Set(restoreSecondaryIds)
      latest.secondaryLocations.forEach(sec => {
        if (sec && wantSet.has(sec.locationId) && sec.active === false && ['user_unsubscribed', 'whatsapp_stop'].includes(sec.inactiveReason)) {
          sec.active = true
          sec.inactiveReason = null
          sec.restoredAt = now
        }
      })
    }
    Object.assign(latest, {
      ...(sub.idempotencyKey ? { lastIdempotencyKey: sub.idempotencyKey } : {}),
      crop: sub.crop,
      profileCrops: sub.profileCrops || latest.profileCrops,
      cropKeys: Array.isArray(sub.cropKeys) ? [...new Set(sub.cropKeys)] : (latest.cropKeys || []),
      ...(sub.village || sub.district || sub.locationRaw ? {
        village: sub.village, villageTa: sub.villageTa, villageKey: sub.villageKey,
        district: sub.district, districtTa: sub.districtTa, districtKey: sub.districtKey,
        districtLgdCode: sub.districtLgdCode || null, districtLookupKey: sub.districtLookupKey || null,
        state: sub.state, stateKey: sub.stateKey, stateLgdCode: sub.stateLgdCode || null,
        locationRaw: sub.locationRaw, locationLevel: sub.locationLevel || 'district',
        settlementType: sub.settlementType || null, locationConfidence: sub.locationConfidence, locationStatus: sub.locationStatus,
      } : {}),
      updatedAt: now,
      ...(explicitConsent ? { consent: sub.consent, preferences: sub.preferences } : {}),
      ...(isUnsub && explicitConsent ? { status: 'Active', optedOutAt: null, optOutSource: null, suppressionSource: null, subscribedAt: now } : {}),
    })
    consentEvents.unshift({
      subscriberId: latest.id, phone: sub.phone,
      event: (isUnsub && explicitConsent) ? 'reconsented' : 'location_changed',
      source, language, occurredAt: now,
    })
    return { data: structuredClone(latest), created: false, reactivated: isUnsub && explicitConsent, blockedUnsubscribed: false }
  },
  linkAdvisorySubscriberToUser: async (user) => {
    let count = 0
    subscribers.filter(s => s.phone === user.phone).forEach(s => {
      Object.assign(s, { userId: user.id, profileLinkStatus: 'linked', linkedAt: s.linkedAt || new Date().toISOString() })
      count += 1
    })
    return count
  },
  syncActiveAdvisoryProfile: async (user, { locationChanged = true, cropChanged = true } = {}) => {
    const matches = subscribers.filter(s => s.phone === user.phone)
    if (!matches.length) return { synced: false }
    const latest = matches[0]
    if (latest.status === 'Unsubscribed' || latest.optedOutAt) return { synced: false, reason: 'unsubscribed' }
    if (user.name) latest.name = user.name
    if (locationChanged !== false) {
      if (user.village) latest.village = user.village
      if (user.district) latest.district = user.district
    }
    if (cropChanged !== false && user.crop) {
      latest.crop = user.crop
      latest.profileCrops = user.crop.split(',').map(c => c.trim()).filter(Boolean)
    }
    if (Number(user.acreage) > 0) latest.acreage = user.acreage
    return { synced: true }
  },
  getFarmerLocationEvents: async () => [],
  confirmPrimaryFarmLocation: async (userId, locInput, { confirmationSource = 'manual', expectedVersion = '' } = {}) => {
    const { validatePrimaryFarmLocation } = await import('../../src/shared/advisoryGeo.js')
    const check = validatePrimaryFarmLocation(locInput)
    if (!check.ok) throw Object.assign(new Error(check.error), { code: 'INVALID_LOCATION' })
    const u = users.find(x => x.id === userId)
    if (!u) return null
    if (expectedVersion && u.primaryFarmLocation?.confirmedAt && expectedVersion !== u.primaryFarmLocation.confirmedAt) {
      throw Object.assign(new Error('Location changed elsewhere'), { code: 'LOCATION_VERSION_CONFLICT' })
    }
    const r = check.resolved
    u.village = r.village || r.district
    u.district = r.district
    u.state = r.state || u.state || ''
    u.primaryFarmLocation = { ...r, confirmed: true, confirmationStatus: 'confirmed', confirmationSource, confirmedAt: new Date(Date.now() + 5).toISOString() }
    return structuredClone(u)
  },
  addSecondaryAdvisoryLocation: async (user, input = {}) => {
    const { MAX_SECONDARY_ADVISORY_LOCATIONS, locationCanonicalKey, resolvePrimaryFarmLocation, resolveSecondaryAdvisoryLocations, validatePrimaryFarmLocation } = await import('../../src/shared/advisoryGeo.js')
    const { cropKey, splitCropText } = await import('../../src/shared/advisoryEngine.js')
    const sub = subscribers.filter(s => s.phone === user.phone)[0]
    if (!sub) throw Object.assign(new Error('Not subscribed'), { code: 'NOT_SUBSCRIBED' })
    const check = validatePrimaryFarmLocation(input)
    if (!check.ok) throw Object.assign(new Error(check.error), { code: 'INVALID_LOCATION' })
    const primary = resolvePrimaryFarmLocation(user)
    const cKey = locationCanonicalKey(check.resolved)
    if (primary && primary.canonicalKey === cKey) throw Object.assign(new Error('Already primary'), { code: 'DUPLICATE_LOCATION' })
    const activeSec = resolveSecondaryAdvisoryLocations(sub, primary)
    if (activeSec.some(x => x.canonicalKey === cKey)) throw Object.assign(new Error('Already added'), { code: 'DUPLICATE_LOCATION' })
    if (activeSec.length >= MAX_SECONDARY_ADVISORY_LOCATIONS) throw Object.assign(new Error('Max reached'), { code: 'MAX_LOCATIONS_REACHED' })
    const crops = input.cropMode === 'custom' ? splitCropText(input.crops || []) : []
    const entry = {
      locationId: `advloc-${(sub.secondaryLocations?.length || 0) + 1}`,
      ...check.resolved,
      canonicalKey: cKey,
      cropMode: input.cropMode || 'primary',
      crops,
      cropKeys: crops.map(c => cropKey(c)),
      active: true,
    }
    sub.secondaryLocations = [...activeSec, entry]
    return structuredClone(sub)
  },
  updateSecondaryAdvisoryLocation: async (user, locationId, patch = {}) => {
    const { cropKey, splitCropText } = await import('../../src/shared/advisoryEngine.js')
    const sub = subscribers.filter(s => s.phone === user.phone)[0]
    const entry = sub?.secondaryLocations?.find(x => x.locationId === locationId && x.active !== false)
    if (!entry) return null
    entry.cropMode = patch.cropMode || 'primary'
    entry.crops = entry.cropMode === 'custom' ? splitCropText(patch.crops || []) : []
    entry.cropKeys = entry.crops.map(c => cropKey(c))
    return structuredClone(sub)
  },
  removeSecondaryAdvisoryLocation: async (user, locationId) => {
    const sub = subscribers.filter(s => s.phone === user.phone)[0]
    const entry = sub?.secondaryLocations?.find(x => x.locationId === locationId)
    if (!entry) return null
    entry.active = false
    return structuredClone(sub)
  },
  promoteSecondaryAdvisoryLocation: async (user, locationId, { keepPreviousPrimary = false } = {}) => {
    const { resolvePrimaryFarmLocation, resolveSecondaryAdvisoryLocations } = await import('../../src/shared/advisoryGeo.js')
    const sub = subscribers.filter(s => s.phone === user.phone)[0]
    const entry = sub?.secondaryLocations?.find(x => x.locationId === locationId && x.active !== false)
    if (!entry) return null
    const prevPrimary = resolvePrimaryFarmLocation(user)
    entry.active = false
    const u = await db.confirmPrimaryFarmLocation(user.id, { village: entry.village, district: entry.district, state: entry.state }, { confirmationSource: 'secondary_promotion' })
    if (keepPreviousPrimary && prevPrimary && resolveSecondaryAdvisoryLocations(sub, resolvePrimaryFarmLocation(u)).length < 2) {
      await db.addSecondaryAdvisoryLocation(u, { village: prevPrimary.village, district: prevPrimary.district, state: prevPrimary.state, cropMode: 'primary' })
    }
    return { user: u, subscriber: structuredClone(sub) }
  },
  handleLegacyAdvisoryLocationCandidate: async (user, { action = 'dismiss' } = {}) => {
    const sub = subscribers.filter(s => s.phone === user.phone)[0]
    if (!sub) return null
    if (action === 'keep_secondary') {
      await db.addSecondaryAdvisoryLocation(user, { village: sub.village, district: sub.district, state: sub.state, cropMode: 'primary' })
    }
    sub.dismissedLegacyLocationKey = `${sub.districtKey || ''}:${sub.villageKey || ''}` || 'dismissed'
    return { user: null, action }
  },
  saveVisitorLocation: async (payload) => { kv.set(`visitor:${payload.visitorId}`, structuredClone(payload)) },
  updateAdvisorySubscriber: async (id, patch) => {
    const sub = subscribers.find(s => s.id === id)
    return sub ? structuredClone(Object.assign(sub, patch)) : null
  },
  setAdvisoryStatusByPhone: async (phone, status, opts = {}) => {
    const now = new Date().toISOString()
    const optedOutAt = status === 'Unsubscribed' ? now : null
    if (status === 'Unsubscribed') {
      const suppressionSource = opts.suppressionSource || (opts.source === 'whatsapp_webhook' ? 'phone_level_stop' : opts.source === 'admin_panel' ? 'admin_panel' : 'storefront_optout')
      const optOutSource = opts.optOutSource !== undefined
        ? opts.optOutSource
        : (suppressionSource === 'admin_panel' ? null : (opts.source || 'storefront_account'))
      const inactiveReason = opts.inactiveReason || (suppressionSource === 'phone_level_stop' ? 'whatsapp_stop' : suppressionSource === 'admin_panel' ? 'admin_paused' : 'user_unsubscribed')
      subscribers.filter(s => s.phone === phone).forEach(s => {
        Object.assign(s, {
          status,
          optedOutAt,
          suppressionSource,
          optOutSource,
        })
        if (Array.isArray(s.secondaryLocations)) {
          s.secondaryLocations.forEach(sec => {
            if (sec && sec.active !== false) {
              sec.active = false
              sec.inactiveReason = inactiveReason
            }
          })
        }
      })
    } else {
      subscribers.filter(s => s.phone === phone).forEach(s => {
        Object.assign(s, { status, optedOutAt: null, suppressionSource: null, optOutSource: null })
      })
    }
  },
  createAdvisoryBroadcast: async (b) => { broadcasts.set(b.id, structuredClone(b)); return structuredClone(b) },
  getAdvisoryBroadcast: async (id) => structuredClone(broadcasts.get(id) || null),
  getAdvisoryBroadcasts: async () => [...broadcasts.values()].map(({ recipients, ...rest }) => rest),
  claimBroadcastRecipient: async (id) => {
    const b = broadcasts.get(id)
    const r = b?.status === 'sending' && b.recipients.find(x => x.status === 'queued')
    if (!r) return null
    Object.assign(r, { status: 'sending', claimedAt: new Date().toISOString() })
    return structuredClone(r)
  },
  setBroadcastRecipient: async (id, phone, fields) => Object.assign(broadcasts.get(id).recipients.find(r => r.phone === phone), fields),
  failStaleBroadcastRecipients: async () => {},
  cancelAdvisoryBroadcast: async () => {},
  updateAdvisoryBroadcast: async (id, patch) => Object.assign(broadcasts.get(id), patch),
})

let sent
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('https://wasender.test/')) return realFetch(url, init)
  const body = JSON.parse(init.body)
  sent.push(body)
  return new Response(JSON.stringify({ success: true }), { status: 200 })
}

let server
let base
const token = signToken(admin.id, admin.password)

before(async () => {
  server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => { server.closeAllConnections(); server.close() })

beforeEach(() => {
  kv.clear()
  sent = []
  broadcasts = new Map()
  consentEvents = []
  users = [
    { id: 'USR-10', name: 'Mala', phone: '9876500011', role: 'farmer', status: 'active', password: 'hash', village: 'Panruti', district: 'Cuddalore', state: 'Tamil Nadu', crop: 'Coconut, Paddy / Rice', acreage: 6 },
    { id: 'USR-99', name: 'Siva', phone: '9876500099', role: 'farmer', status: 'active', password: 'hash', village: '', district: '', state: '', crop: '' },
  ]
  orders = [
    { id: 'ORD-10', phone: '9876500010', district: 'Chennai' },
  ]
  subscribers = [
    {
      id: 'adv-cbe',
      name: 'Kumar',
      phone: '9876500010',
      crop: 'Coconut',
      village: 'Pollachi',
      district: 'Coimbatore',
      villageKey: 'pollachi',
      districtKey: 'coimbatore',
      acreage: 3,
      status: 'Active',
      subscribedAt: '2026-10-01T00:00:00Z',
    },
    {
      id: 'adv-cud',
      name: 'Farmer Partner',
      phone: '9876500011',
      crop: 'Paddy / Rice',
      status: 'Active',
      subscribedAt: '2026-10-02T00:00:00Z',
    },
  ]
})

async function call(method, path, body, auth = token) {
  const res = await realFetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
    body: body && JSON.stringify(body),
  })
  return { status: res.status, data: await res.json() }
}

test('mandatory OTP authentication, complete profile gate, idempotency, and STOP reactivation protection', async () => {
  // Unauthenticated guest is blocked with 401.
  const guestBlocked = await call('POST', '/api/advisory/subscribe', {
    phone: '9876500099', crop: 'Banana', location: 'Pollachi', explicitConsent: true,
  }, '')
  assert.equal(guestBlocked.status, 401)

  const incompleteToken = signToken('USR-99', 'hash')

  // Authenticated farmer missing location/crop -> ADVISORY_PROFILE_INCOMPLETE.
  const incomplete = await call('POST', '/api/advisory/subscribe', {
    explicitConsent: true,
  }, incompleteToken)
  assert.equal(incomplete.status, 400)
  assert.equal(incomplete.data.code, 'ADVISORY_PROFILE_INCOMPLETE')
  assert.ok(incomplete.data.missingFields.includes('location'))

  // Authenticated farmer missing consent checkbox -> CONSENT_REQUIRED.
  const noConsent = await call('POST', '/api/advisory/subscribe', {
    crop: 'Banana', location: 'பொள்ளாச்சி, கோவை', explicitConsent: false,
  }, incompleteToken)
  assert.equal(noConsent.status, 400)
  assert.equal(noConsent.data.code, 'CONSENT_REQUIRED')

  // Complete verified submission subscribes cleanly & ignores spoofed phone in body.
  const sub = await call('POST', '/api/advisory/subscribe', {
    phone: '9000000000', // must be ignored in favour of authenticated req.user.phone
    crop: 'Banana',
    location: 'பொள்ளாச்சி, கோவை',
    explicitConsent: true,
    language: 'ta',
    idempotencyKey: 'retry-key-1',
  }, incompleteToken)
  assert.equal(sub.status, 200)
  assert.equal(sub.data.data.phone, '9876500099')
  assert.equal(sub.data.data.villageKey, 'pollachi')
  assert.equal(sub.data.data.districtKey, 'coimbatore')
  assert.equal(sub.data.data.consent.whatsapp.formVersion, 'advisory-v2')

  // Idempotent retry produces zero duplicate rows and zero duplicate consent events.
  const countBefore = consentEvents.length
  const replay = await call('POST', '/api/advisory/subscribe', {
    crop: 'Banana',
    location: 'பொள்ளாச்சி, கோவை',
    explicitConsent: true,
    idempotencyKey: 'retry-key-1',
  }, incompleteToken)
  assert.equal(replay.status, 200)
  assert.equal(replay.data.idempotentReplay, true)
  assert.equal(consentEvents.length, countBefore)

  // Updating profile syncs Active subscriber, NEVER reactivates Unsubscribed.
  const profSync = await call('PUT', '/api/profile', { village: 'Attur', district: 'Salem', crop: 'Banana, Coconut', acreage: 5 }, incompleteToken)
  assert.equal(profSync.status, 200)
  assert.equal(subscribers.find(s => s.phone === '9876500099').district, 'Salem')

  await call('POST', '/api/advisory/unsubscribe', {}, incompleteToken)
  await call('PUT', '/api/profile', { village: 'Erode', district: 'Erode' }, incompleteToken)
  assert.equal(subscribers.find(s => s.phone === '9876500099').status, 'Unsubscribed')

  // Explicit fresh storefront consent reactivates & logs reconsented.
  const reactivated = await call('POST', '/api/advisory/subscribe', {
    crop: 'Coconut', location: 'Pollachi', explicitConsent: true, language: 'ta', idempotencyKey: 'retry-key-2',
  }, incompleteToken)
  assert.equal(reactivated.status, 200)
  assert.equal(reactivated.data.reactivated, true)
  assert.equal(consentEvents[0].event, 'reconsented')
})

test('registration opt-in checkbox creates verified subscriber while unchecked signup skips advisory', async () => {
  await db.kvSet('otp-verified:9876500055', { verifiedUntil: Date.now() + 60000 })
  const r1 = await call('POST', '/api/auth/register', {
    name: 'Kannan', phone: '9876500055', village: 'Panruti', district: 'Cuddalore', crop: 'Coconut', acreage: 2, advisoryConsent: false,
  }, '')
  assert.equal(r1.status, 200)
  assert.equal(r1.data.advisoryStatus, 'skipped')
  assert.equal(subscribers.some(s => s.phone === '9876500055'), false)

  await db.kvSet('otp-verified:9876500066', { verifiedUntil: Date.now() + 60000 })
  const r2 = await call('POST', '/api/auth/register', {
    name: 'Selvam', phone: '9876500066', village: 'Alanganallur', district: 'Madurai', crop: 'Paddy / Rice, Banana', acreage: 4, advisoryConsent: true, advisoryLanguage: 'ta',
  }, '')
  assert.equal(r2.status, 200)
  assert.equal(r2.data.advisoryStatus, 'subscribed')
  const createdSub = subscribers.find(s => s.phone === '9876500066')
  assert.equal(createdSub.districtKey, 'madurai')
  assert.ok(createdSub.consent.whatsapp.categories.includes('weather'))

  // Official source required for cyclone warnings; legacy subscribers without v2 excluded from weather.
  const noSource = await call('POST', '/api/advisory/broadcasts', {
    title: 'Cyclone watch',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'cyclone_alert',
    locations: [{ type: 'district', key: 'madurai' }],
    message: 'CYCLONE WARNING — {location}\nHello {name}, protect {crops}.',
  })
  assert.equal(noSource.status, 400)
  assert.match(noSource.data.message, /official warning agency/i)

  const cyc = await call('POST', '/api/advisory/broadcasts', {
    title: 'Madurai Cyclone Warning',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'cyclone_alert',
    locations: [{ type: 'district', key: 'madurai' }],
    sourceAgency: 'IMD Chennai',
    sourceReference: 'IMD-BUL-99',
    language: 'ta',
    templateId: 'cyclone_alert',
    message: 'புயல் எச்சரிக்கை — {location}\nவணக்கம் {name}, உங்கள் {crops} சாகுபடியைப் பாதுகாக்கவும். ({sourceAgency}: {sourceReference})',
  })
  assert.equal(cyc.status, 200)
  assert.equal(cyc.data.data.counts.total, 1)
  await call('POST', `/api/advisory/broadcasts/${cyc.data.data.id}/process`)
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /நெல், வாழை/)
  assert.match(sent[0].text, /அலங்காநல்லூர், மதுரை/)
  assert.match(sent[0].text, /IMD Chennai: IMD-BUL-99/)
})

test('enriched subscriber view & location outbreak broadcast work end-to-end with mid-batch STOP safety', async () => {
  // Check GET returns bulk-enriched Cuddalore profile from users + separate lastOrderDistrict.
  const list = await call('GET', '/api/advisory/subscribers')
  assert.equal(list.status, 200)
  const cud = list.data.data.find(s => s.phone === '9876500011')
  assert.equal(cud.name, 'Mala')
  assert.equal(cud.farmDistrict, 'Cuddalore')
  assert.equal(cud.villageKey, 'panruti')
  assert.equal(cud.farmSizeTier, 'large')
  const cbe = list.data.data.find(s => s.phone === '9876500010')
  assert.equal(cbe.lastOrderDistrict, 'Chennai')
  assert.equal(cbe.farmDistrict, 'Coimbatore')

  // Server preview for Coimbatore location-only outbreak targets ONLY adv-cbe (Coconut grower in Pollachi).
  const preview = await call('POST', '/api/advisory/broadcasts/preview', {
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'outbreak',
    locations: [{ type: 'district', key: 'coimbatore' }],
  })
  assert.equal(preview.status, 200)
  assert.equal(preview.data.data.eligible, 1)
  assert.equal(preview.data.data.sample.id, 'adv-cbe')

  // Create Coimbatore outbreak broadcast, then simulate STOP before process delivers!
  const created = await call('POST', '/api/advisory/broadcasts', {
    title: 'Coimbatore alert',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'outbreak',
    locations: [{ type: 'district', key: 'coimbatore' }],
    templateId: 'outbreak_alert',
    language: 'ta',
    message: 'வேளாண் எச்சரிக்கை — {location}\nவணக்கம் {name}, {crop} பயிரைச் சரிபார்க்கவும்.',
  })
  assert.equal(created.status, 200)
  assert.equal(created.data.data.counts.total, 1)

  // Mid-batch STOP suppresses delivery even though broadcast was already queued!
  await call('PATCH', '/api/advisory/subscribers/adv-cbe', { status: 'Unsubscribed' })
  const proc = await call('POST', `/api/advisory/broadcasts/${created.data.data.id}/process`)
  assert.equal(proc.status, 200)
  assert.equal(proc.data.data.counts.skipped, 1)
  assert.equal(proc.data.data.counts.sent, 0)
  assert.equal(sent.length, 0)
})

test('Round 12 E2E safety: crop replacement, greeting parity, inline name backfill, expiry stop & VoiceAnywhere opt-out', async () => {
  // 1. Inline name repairs generic/missing name cleanly, without overwriting existing valid names.
  users.push({ id: 'USR-GENERIC', name: 'Farmer Partner', phone: '9876500077', role: 'farmer', status: 'active', password: 'hash', village: 'Salem', district: 'Salem', crop: 'Cotton, Banana' })
  const genericTok = signToken('USR-GENERIC', 'hash')
  const firstSub = await call('POST', '/api/advisory/subscribe', {
    name: 'Muthuvel',
    crop: 'Cotton, Banana',
    location: 'Attur, Salem',
    replaceCrops: true,
    explicitConsent: true,
  }, genericTok)
  assert.equal(firstSub.status, 200)
  assert.equal(users.find(u => u.id === 'USR-GENERIC').name, 'Muthuvel')
  assert.equal(firstSub.data.user.name, 'Muthuvel')

  // Replace crop list to Banana only -> cotton must vanish cleanly!
  const replaced = await call('POST', '/api/advisory/subscribe', {
    name: 'Spoofed Rename',
    crop: 'Banana',
    crops: ['Banana'],
    replaceCrops: true,
    location: 'Attur, Salem',
    explicitConsent: true,
  }, genericTok)
  assert.equal(replaced.status, 200)
  assert.equal(users.find(u => u.id === 'USR-GENERIC').name, 'Muthuvel') // legitimate name NOT overwritten
  assert.deepEqual(subscribers.find(s => s.phone === '9876500077').cropKeys, ['banana'])

  // 2. Greeting broadcast uses legacy renderAdvisory() matching Admin Preview.
  const greetRes = await call('POST', '/api/advisory/broadcasts', {
    title: 'Greeting test',
    targetMode: 'crop',
    cropKeys: ['banana'],
    templateId: 'greeting',
    message: ADVISORY_GREETING,
  })
  assert.equal(greetRes.status, 200)
  assert.equal(greetRes.data.data.renderMode, 'legacy')
  await call('POST', `/api/advisory/broadcasts/${greetRes.data.data.id}/process`)
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /Warm greetings from \*Sathyam Agro Mart\*/i)
  assert.match(sent[0].text, /Wishing you a healthy harvest of Banana\./)

  // 3. Expired broadcast stops cleanly mid-batch without sending stale weather alerts.
  sent = []
  const bExp = await call('POST', '/api/advisory/broadcasts', {
    title: 'Cyclone window',
    targetMode: 'location',
    allCrops: true,
    advisoryType: 'cyclone_alert',
    locations: [{ type: 'district', key: 'salem' }],
    sourceAgency: 'IMD',
    sourceReference: 'IMD-EXP-1',
    validUntil: new Date(Date.now() + 60000).toISOString(),
    message: 'Cyclone warning {location} ({sourceAgency}: {sourceReference})',
  })
  assert.equal(bExp.status, 200)
  // Fast-forward validUntil past expiry cleanly on stored job.
  broadcasts.get(bExp.data.data.id).validUntil = new Date(Date.now() - 1000).toISOString()
  const expProc = await call('POST', `/api/advisory/broadcasts/${bExp.data.data.id}/process`)
  assert.equal(expProc.status, 200)
  assert.equal(expProc.data.data.status, 'completed')
  assert.equal(expProc.data.data.counts.skipped, 1)
  assert.equal(sent.length, 0)

  // 4. Community.jsx #newsletterLocation disables VoiceAnywhere overlap with GPS button.
  const communitySource = fs.readFileSync(new URL('../../src/storefront/sections/Community.jsx', import.meta.url), 'utf8')
  const pickerSource = fs.readFileSync(new URL('../../src/components/location/LocationPicker.jsx', import.meta.url), 'utf8')
  const authSource = fs.readFileSync(new URL('../../src/storefront/sections/AuthModal.jsx', import.meta.url), 'utf8')
  assert.match(communitySource, /id="newsletterLocation"[\s\S]{0,180}data-voice="off"/)
  assert.match(pickerSource, /data-voice=\{keepVoice \? undefined : 'off'\}/)
  assert.match(authSource, /data-voice=\{isVillage \? 'off' : undefined\}/)
})

test('Round 13B unified location E2E APIs: secondary limit, custom crop isolation, partial profile protection, checkout opt-in & visitor geocode', async () => {
  // 1. Visitor GPS ping persists resolvedLocation cleanly.
  const vRes = await call('POST', '/api/visitor-location', {
    visitorId: 'visitor_r13b_1',
    geo: { lat: 10.658, lng: 77.008, accuracy: 20 },
    page: '/',
    lang: 'ta',
    resolvedLocation: { village: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu' },
  }, '')
  assert.equal(vRes.status, 200)
  assert.equal(kv.get('visitor:visitor_r13b_1')?.resolvedLocation?.districtKey, 'coimbatore')

  // 2. Farmer subscribes on Pollachi/Paddy, adds Secondary 1 (Thanjavur/Coconut custom) & Secondary 2 (Salem/all_alerts), blocked at 3rd!
  const malaToken = signToken('USR-10', 'hash')
  const subInit = await call('POST', '/api/advisory/subscribe', {
    crop: 'Paddy / Rice', replaceCrops: true, location: 'Panruti, Cuddalore', explicitConsent: true, language: 'ta',
  }, malaToken)
  assert.equal(subInit.status, 200)

  const dupPrimary = await call('POST', '/api/advisory/secondary-locations', {
    village: 'Panruti', district: 'Cuddalore', cropMode: 'primary',
  }, malaToken)
  assert.equal(dupPrimary.status, 400)

  const sec1 = await call('POST', '/api/advisory/secondary-locations', {
    location: 'Kumbakonam, Thanjavur', cropMode: 'custom', crops: ['Coconut'],
  }, malaToken)
  assert.equal(sec1.status, 200)
  assert.equal(sec1.data.data.secondaryLocations.length, 1)

  const sec2 = await call('POST', '/api/advisory/secondary-locations', {
    location: 'Salem', cropMode: 'all_alerts',
  }, malaToken)
  assert.equal(sec2.status, 200)
  assert.equal(sec2.data.data.secondaryLocations.length, 2)

  const sec3Blocked = await call('POST', '/api/advisory/secondary-locations', {
    location: 'Erode', cropMode: 'primary',
  }, malaToken)
  assert.equal(sec3Blocked.status, 400)
  assert.equal(sec3Blocked.data.code, 'MAX_LOCATIONS_REACHED')

  // 3. Partial PUT /api/profile with acreage ONLY keeps Cuddalore primary & 2 secondary locations intact!
  const acreageOnly = await call('PUT', '/api/profile', { acreage: 8.5 }, malaToken)
  assert.equal(acreageOnly.status, 200)
  const statusCheck = await call('GET', '/api/advisory/my-status', undefined, malaToken)
  assert.equal(statusCheck.data.data.primaryLocation.districtKey, 'cuddalore')
  assert.equal(statusCheck.data.data.secondaryLocations.length, 2)

  // 4. Broadcast for Thanjavur + Coconut matches USR-10 ONCE and renders Kumbakonam, Thanjavur!
  sent = []
  const bcast = await call('POST', '/api/advisory/broadcasts', {
    title: 'Thanjavur Coconut Alert',
    targetMode: 'crop_location',
    cropKeys: ['coconut'],
    locations: [{ type: 'district', key: 'thanjavur' }],
    language: 'ta',
    templateId: 'outbreak_alert',
    message: 'எச்சரிக்கை — {location}: {crops} பாதுகாக்கவும்.',
  })
  assert.equal(bcast.status, 200)
  await call('POST', `/api/advisory/broadcasts/${bcast.data.data.id}/process`)
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /கும்பகோணம், தஞ்சாவூர்/)
  assert.doesNotMatch(sent[0].text, /பண்ருட்டி/)

  // 5. Remove secondary & verify count drops; confirm Checkout Farm opt-in endpoint validates & saves cleanly!
  await call('DELETE', `/api/advisory/secondary-locations/${sec2.data.data.secondaryLocations[1].locationId}`, undefined, malaToken)
  const afterDel = await call('GET', '/api/advisory/my-status', undefined, malaToken)
  assert.equal(afterDel.data.data.secondaryLocations.length, 1)

  const badConfirm = await call('POST', '/api/profile/confirm-farm-location', { village: 'UnknownSpotOnly' }, malaToken)
  assert.equal(badConfirm.status, 400)
  const okConfirm = await call('POST', '/api/profile/confirm-farm-location', {
    village: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu', confirmationSource: 'checkout_farm_optin',
  }, malaToken)
  assert.equal(okConfirm.status, 200)
  assert.equal(okConfirm.data.data.primaryFarmLocation.confirmationSource, 'checkout_farm_optin')
})

test('Round 14B active-edit, version conflict, unsubscribe race, secondary restore, admin opt-out guard & /api/geo/reverse API', async () => {
  users.push({
    id: 'USR-STEP', name: 'Stephen', phone: '9876501122', role: 'farmer', status: 'active', password: 'hash',
    crop: 'Paddy / Rice', village: '', district: '', state: '', acreage: 4,
  })
  const stephenToken = signToken('USR-STEP', 'hash')

  // 1. Seed initial active subscription with confirmed primary (Panruti, Cuddalore, TN) + 2 secondary areas.
  const sub1 = await call('POST', '/api/advisory/subscribe', {
    crop: 'Paddy / Rice', replaceCrops: true, village: 'Panruti', district: 'Cuddalore', state: 'Tamil Nadu',
    explicitConsent: true, language: 'en',
  }, stephenToken)
  assert.equal(sub1.status, 200)
  const secA = await call('POST', '/api/advisory/secondary-locations', {
    village: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu', cropMode: 'primary',
  }, stephenToken)
  const secB = await call('POST', '/api/advisory/secondary-locations', {
    village: 'Ottapalam', district: 'Palakkad', state: 'Kerala', cropMode: 'custom', crops: ['Banana'],
  }, stephenToken)
  assert.equal(secA.status, 200)
  assert.equal(secB.status, 200)

  const stInitial = await call('GET', '/api/advisory/my-status', undefined, stephenToken)
  assert.equal(stInitial.data.data.hasValidConsent, true)
  const v1 = stInitial.data.data.primaryLocationVersion
  assert.ok(v1)

  // 2. Negative cross-state mismatch -> 400 INVALID_LOCATION.
  const mismatchRes = await call('POST', '/api/advisory/subscribe', {
    crop: 'Paddy / Rice', village: 'Kochi', district: 'Cuddalore', state: 'Kerala',
    locationIntent: 'change_primary', confirmPrimary: true, expectedStatus: 'Active',
  }, stephenToken)
  assert.equal(mismatchRes.status, 400)
  assert.equal(mismatchRes.data.code, 'INVALID_LOCATION')

  // 3. Crop-only active edit (OMITS explicitConsent cleanly; preserves primary Cuddalore!).
  const cropOnlyEdit = await call('POST', '/api/advisory/subscribe', {
    crop: 'Banana', crops: ['Banana'], replaceCrops: true,
    village: 'Panruti', district: 'Cuddalore', state: 'Tamil Nadu',
    locationIntent: 'keep_primary', expectedStatus: 'Active',
  }, stephenToken)
  assert.equal(cropOnlyEdit.status, 200)
  assert.equal(cropOnlyEdit.data.user.district, 'Cuddalore')
  assert.equal(cropOnlyEdit.data.user.crop, 'Banana')

  // 4. Primary location change via Active Edit with optimistic version -> updates to Attur, Salem cleanly!
  const changePrimary = await call('POST', '/api/advisory/subscribe', {
    crop: 'Banana', crops: ['Banana'], replaceCrops: true,
    village: 'Attur', district: 'Salem', state: 'Tamil Nadu',
    locationIntent: 'change_primary', confirmPrimary: true, expectedStatus: 'Active',
    expectedPrimaryLocationVersion: v1,
  }, stephenToken)
  assert.equal(changePrimary.status, 200)
  assert.equal(changePrimary.data.user.district, 'Salem')
  assert.equal(changePrimary.data.user.village, 'Attur')

  // 5. Stale primary version -> 409 LOCATION_VERSION_CONFLICT!
  const staleVer = await call('POST', '/api/advisory/subscribe', {
    crop: 'Banana', village: 'Hosur', district: 'Krishnagiri', state: 'Tamil Nadu',
    locationIntent: 'change_primary', confirmPrimary: true, expectedStatus: 'Active',
    expectedPrimaryLocationVersion: v1,
  }, stephenToken)
  assert.equal(staleVer.status, 409)

  // 6. Unsubscribe soft-pauses both secondary areas & exposes restorableSecondaryLocations + blocks stale active edit (409)!
  const unsub = await call('POST', '/api/advisory/unsubscribe', {}, stephenToken)
  assert.equal(unsub.status, 200)
  const afterUnsub = await call('GET', '/api/advisory/my-status', undefined, stephenToken)
  assert.equal(afterUnsub.data.data.subscribed, false)
  assert.equal(afterUnsub.data.data.optOutSource, 'storefront_account')
  assert.equal(afterUnsub.data.data.restorableSecondaryLocations.length, 2)

  const staleTabEdit = await call('POST', '/api/advisory/subscribe', {
    crop: 'Cotton', village: 'Attur', district: 'Salem', state: 'Tamil Nadu',
    locationIntent: 'change_primary', confirmPrimary: true, expectedStatus: 'Active', explicitConsent: true,
  }, stephenToken)
  assert.equal(staleTabEdit.status, 409)

  // 7. Admin CANNOT re-enable a farmer-opted-out subscriber -> 400 OPT_OUT_CONSENT_REQUIRED!
  const subRowId = afterUnsub.data.data.subscription.id
  const adminBlocked = await call('PATCH', `/api/advisory/subscribers/${subRowId}`, { status: 'Active' })
  assert.equal(adminBlocked.status, 400)
  assert.equal(adminBlocked.data.code, 'OPT_OUT_CONSENT_REQUIRED')

  // 8. Re-subscribe with explicit consent + restore ONLY the 2nd secondary area (Palakkad, Kerala).
  const secIdToRestore = afterUnsub.data.data.restorableSecondaryLocations[1].locationId
  const resub = await call('POST', '/api/advisory/subscribe', {
    crop: 'Banana', village: 'Attur', district: 'Salem', state: 'Tamil Nadu',
    explicitConsent: true, reconsent: true, restoreSecondaryIds: [secIdToRestore],
  }, stephenToken)
  assert.equal(resub.status, 200)
  const afterResub = await call('GET', '/api/advisory/my-status', undefined, stephenToken)
  assert.equal(afterResub.data.data.subscribed, true)
  assert.equal(afterResub.data.data.secondaryLocations.length, 1)
  assert.equal(afterResub.data.data.secondaryLocations[0].districtKey, 'palakkad')

  // 9. Admin pause + Admin resume works cleanly when farmer hasn't opted out!
  const adminPause = await call('PATCH', `/api/advisory/subscribers/${subRowId}`, { status: 'Unsubscribed' })
  assert.equal(adminPause.status, 200)
  const adminResume = await call('PATCH', `/api/advisory/subscribers/${subRowId}`, { status: 'Active' })
  assert.equal(adminResume.status, 200)

  // 10. POST /api/geo/reverse rejects invalid coords with 400 and never echoes valid coords back.
  const badReverse = await call('POST', '/api/geo/reverse', { lat: 51.5, lng: -0.1 }, '')
  assert.equal(badReverse.status, 400)

  const prevFetch = globalThis.fetch
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('nominatim.openstreetmap.org')) {
      return {
        ok: true,
        json: async () => ({ address: { town: 'Alwaye', state_district: 'Ernakulam District', state: 'Kerala', postcode: '683101' } }),
      }
    }
    return prevFetch(url, opts)
  }
  try {
    const okReverse = await call('POST', '/api/geo/reverse', { lat: 10.1076, lng: 76.3516 }, '')
    assert.equal(okReverse.status, 200)
    assert.equal(okReverse.data.data.stateKey, 'kerala')
    assert.equal(okReverse.data.data.districtKey, 'ernakulam')
    assert.equal(okReverse.data.data.lat, undefined)
    assert.equal(okReverse.data.data.lng, undefined)
  } finally {
    globalThis.fetch = prevFetch
  }
})
