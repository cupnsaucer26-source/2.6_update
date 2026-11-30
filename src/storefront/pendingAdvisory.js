// Stores only non-sensitive form choices while a visitor completes WhatsApp
// OTP sign-in or registration to subscribe to advisories. Never holds OTPs,
// tokens, or consent claims.

const KEY = 'sb_pending_advisory'
const MAX_AGE_MS = 15 * 60 * 1000

export function savePendingAdvisory({ crop = '', location = '', village = '', district = '', state = '', pincode = '' } = {}) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({
      crop: String(crop || '').trim().slice(0, 120),
      location: String(location || '').trim().slice(0, 120),
      village: String(village || '').trim().slice(0, 80),
      district: String(district || '').trim().slice(0, 80),
      state: String(state || '').trim().slice(0, 60),
      pincode: String(pincode || '').trim().slice(0, 12),
      requestedAt: Date.now(),
    }))
  } catch { /* private mode */ }
}

export function readPendingAdvisory() {
  try {
    const data = JSON.parse(sessionStorage.getItem(KEY) || 'null')
    if (!data || !Number.isFinite(data.requestedAt) || Date.now() - data.requestedAt > MAX_AGE_MS) {
      sessionStorage.removeItem(KEY)
      return null
    }
    return data
  } catch {
    return null
  }
}

export function clearPendingAdvisory() {
  try { sessionStorage.removeItem(KEY) } catch { /* private mode */ }
}
