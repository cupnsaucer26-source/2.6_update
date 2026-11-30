import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { cmsText } from '../../hooks/useCmsSettings'
import { useStore } from '../StoreContext'
import { showToast } from '../toast'
import { CROP_CHOICES, cropList, joinCrops, toggleCrop } from '../../shared/profileFieldRules'
import { advisoryCropOptions } from '../../utils/catalogUtils'
import { isGenericFarmerName } from '../../shared/advisoryEngine'
import { formatLocationLabel, normalizeLocationText } from '../../shared/advisoryGeo'
import { LOCATION_DETECTED_EVENT, readDetectedLocation } from '../locationSuggestions'
import { clearPendingAdvisory, readPendingAdvisory, savePendingAdvisory } from '../pendingAdvisory'
import { MOBILE_RE, readGuestContact, saveGuestContact } from '../guestContact'
import LocationPicker from '../../components/location/LocationPicker'
import CropSelect from './CropSelect'

// Only testimonials an admin has entered in the CMS are shown - no built-in
// quotes, so nothing appears that a real customer did not say.
export const Testimonials = memo(function Testimonials({ cms }) {
  const sectionTitle    = cmsText(cms, 'testimonialsTitle',    '')
  const sectionSubtitle = cmsText(cms, 'testimonialsSubtitle', '')

  const testimonials = [1, 2, 3].map(n => ({
    quote: cmsText(cms, `testimonial${n}Quote`, ''),
    photo: cmsText(cms, `testimonial${n}Photo`, ''),
    name:  cmsText(cms, `testimonial${n}Name`,  ''),
    place: cmsText(cms, `testimonial${n}Place`, ''),
  })).filter(item => item.quote)

  if (!sectionTitle || !testimonials.length) return null

  return (
    <section className="section" style={{ background: '#ffffff', padding: '50px 0' }}>
      <div className="container">
        <div className="section-header text-center">
          <h2 className="section-title">{sectionTitle}</h2>
          {sectionSubtitle && <p className="section-subtitle">{sectionSubtitle}</p>}
        </div>
        <div className="testimonials-grid">
          {testimonials.map((item, index) => (
            <div key={index} style={{ background: '#FAF9F6', border: '1px solid var(--border-light)', borderRadius: '16px', padding: '20px', boxShadow: 'var(--shadow-sm)' }}>
              <div style={{ color: 'var(--accent-amber)', marginBottom: '8px' }}>★★★★★</div>
              <p style={{ fontSize: '0.88rem', fontStyle: 'italic', color: 'var(--text-main)', lineHeight: 1.5 }}>{item.quote}</p>
              <div style={{ marginTop: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                {item.photo && <img
                  src={item.photo}
                  alt="Farmer"
                  style={{ width: '46px', height: '46px', borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--primary)' }}
                  loading="lazy"
                  decoding="async"
                />}
                <div>
                  <strong style={{ fontSize: '0.9rem', display: 'block', color: 'var(--primary-dark)' }}>{item.name}</strong>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{item.place}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
})

// Every crop the store knows (the sign-up list, then the admin's catalogue
// crops), and a last choice for farmers who grow several.
const MIXED_CROPS = 'Mixed / other crops'

export const Newsletter = memo(function Newsletter({ cms, crops, user }) {
  const { lang } = useLanguage()
  const { setSession, token } = useAuth()
  const store = useStore()
  // Popular: the sign-up crops. More: what only the catalogue has.
  const cropGroups = useMemo(() => {
    const popular = advisoryCropOptions(CROP_CHOICES, [])
    const more = advisoryCropOptions(CROP_CHOICES, crops).slice(popular.length)
    return [
      { title: 'Popular crops', options: popular },
      ...(more.length ? [{ title: 'More crops', options: more }] : []),
      { title: 'Other', options: [MIXED_CROPS] },
    ]
  }, [crops])
  const [myStatus, setMyStatus] = useState(null)
  const [editing, setEditing] = useState(false)
  const [subscribed, setSubscribed] = useState(false)
  const [reactivated, setReactivated] = useState(false)
  const [phone, setPhone] = useState('')
  const [farmerName, setFarmerName] = useState('')
  const [crop, setCrop] = useState(CROP_CHOICES[0])
  const [selectedCrops, setSelectedCrops] = useState([CROP_CHOICES[0]])
  const [location, setLocation] = useState('')
  const [geoParts, setGeoParts] = useState({
    village: '',
    district: '',
    districtKey: null,
    districtLookupKey: null,
    state: '',
    stateKey: null,
    pincode: '',
    locationLevel: 'district',
    settlementType: null,
    locationSource: 'manual',
  })
  const [consent, setConsent] = useState(false)
  const [consentError, setConsentError] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmUnsub, setConfirmUnsub] = useState(false)
  const [restoreSecIds, setRestoreSecIds] = useState([])
  const [showAddSecondary, setShowAddSecondary] = useState(false)
  const [secLocValue, setSecLocValue] = useState('')
  const [secLocParts, setSecLocParts] = useState({ village: '', district: '', state: '', pincode: '', locationSource: 'manual' })
  const [secCropMode, setSecCropMode] = useState('primary')
  const [secCustomCrops, setSecCustomCrops] = useState([])
  const [secBusy, setSecBusy] = useState(false)
  const [editingSecId, setEditingSecId] = useState('')
  const [editSecMode, setEditSecMode] = useState('primary')
  const [editSecCrops, setEditSecCrops] = useState([])
  const idempotencyRef = useRef(`adv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  const touched = useRef({ name: false, phone: false, crop: false, location: false })
  const editSnapshotRef = useRef(null)
  const consentRef = useRef(null)
  const sectionRef = useRef(null)

  const canonicalLocSig = (parts = {}, raw = '') => {
    const s = normalizeLocationText(parts?.stateKey || parts?.state || '')
    const d = normalizeLocationText(parts?.districtKey || parts?.district || '')
    const v = normalizeLocationText(parts?.village || (!d ? raw : '') || '')
    return `${s}|${d}|${v}`
  }

  const refreshMyStatus = useCallback(async () => {
    if (!user?.id) {
      setMyStatus(null)
      return
    }
    try {
      const { data } = await axios.get('/api/advisory/my-status')
      if (data?.success) setMyStatus(data.data)
    } catch { /* keep silent on public page load */ }
  }, [user?.id])

  useEffect(() => {
    refreshMyStatus()
    const onAdvUpdated = () => refreshMyStatus()
    window.addEventListener('advisory-updated', onAdvUpdated)
    return () => window.removeEventListener('advisory-updated', onAdvUpdated)
  }, [refreshMyStatus])

  const needsInlineName = Boolean(user && isGenericFarmerName(user.name))

  useEffect(() => {
    if (!user) {
      setSubscribed(false)
      setEditing(false)
      setFarmerName('')
      return
    }
    const pending = readPendingAdvisory()
    if (pending) {
      if (pending.crop) {
        setCrop(pending.crop)
        setSelectedCrops(cropList(pending.crop))
      }
      if (pending.location) {
        setLocation(pending.location)
        setGeoParts({
          village: pending.village || '',
          district: pending.district || '',
          state: pending.state || '',
          pincode: pending.pincode || '',
          locationSource: 'manual',
        })
      }
      clearPendingAdvisory()
      setEditing(true)
      requestAnimationFrame(() => {
        sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    }

    if (user.phone) {
      const ten = String(user.phone).replace(/\D/g, '').slice(-10)
      if (/^\d{10}$/.test(ten)) setPhone(ten)
    }
    if (!touched.current.name) {
      if (!isGenericFarmerName(user.name)) {
        setFarmerName(user.name)
      } else {
        const guest = readGuestContact()
        if (guest?.name && !isGenericFarmerName(guest.name)) setFarmerName(guest.name)
      }
    }
    const subCropSource = myStatus?.subscription?.profileCrops?.length
      ? myStatus.subscription.profileCrops
      : (myStatus?.subscription?.crop || user.crop)
    if (!pending && !touched.current.crop && subCropSource) {
      const list = cropList(subCropSource)
      if (list.length) {
        setSelectedCrops(list)
        const allOpts = cropGroups.flatMap(g => g.options)
        const hit = allOpts.find(opt => opt.toLowerCase() === list[0].toLowerCase())
        if (hit) setCrop(hit)
      }
    }
    const primaryLoc = myStatus?.primaryLocation
    const sourceLocVillage = primaryLoc?.village || user.village
    const sourceLocDistrict = primaryLoc?.district || user.district
    if (!pending && !touched.current.location) {
      if (sourceLocVillage || sourceLocDistrict) {
        const parts = [sourceLocVillage, sourceLocDistrict].map(v => String(v || '').trim()).filter(Boolean)
        const unique = parts.filter((v, i) => parts.findIndex(x => x.toLowerCase() === v.toLowerCase()) === i)
        if (unique.length) {
          setLocation(unique.join(', '))
          setGeoParts({
            village: sourceLocVillage || '',
            district: sourceLocDistrict || '',
            districtKey: primaryLoc?.districtKey || null,
            districtLookupKey: primaryLoc?.districtLookupKey || null,
            state: primaryLoc?.state || user.state || '',
            stateKey: primaryLoc?.stateKey || null,
            pincode: user.pincode || '',
            locationLevel: primaryLoc?.locationLevel || (sourceLocVillage ? 'settlement' : 'district'),
            settlementType: primaryLoc?.settlementType || null,
            locationSource: 'user_profile',
          })
        }
      } else {
        const detected = readDetectedLocation()
        if (detected && (detected.village || detected.district || detected.state)) {
          setLocation((lang === 'ta' ? detected.locationLabelTa : detected.locationLabel) || [detected.village || detected.area, detected.district].filter(Boolean).join(', '))
          setGeoParts({
            village: detected.village || detected.area || '',
            district: detected.district || '',
            districtKey: detected.districtKey || null,
            districtLookupKey: detected.districtLookupKey || null,
            state: detected.state || '',
            stateKey: detected.stateKey || null,
            pincode: detected.pincode || '',
            locationLevel: detected.locationLevel || 'district',
            settlementType: detected.settlementType || 'gps_area',
            locationSource: detected.source === 'gps_reverse' ? 'gps_reverse' : 'gps_nominatim',
          })
        }
      }
    }
  }, [user, myStatus, cropGroups, lang])

  // Prefill visitor GPS detection automatically if LocationPrompt resolves on this page.
  useEffect(() => {
    const syncDetected = event => {
      const d = event?.detail || readDetectedLocation()
      if (!d || touched.current.location || location.trim() || geoParts.district || (user?.village && user?.district)) return
      setLocation((lang === 'ta' ? d.locationLabelTa : d.locationLabel) || [d.village || d.area, d.district].filter(Boolean).join(', '))
      setGeoParts({
        village: d.village || d.area || '',
        district: d.district || '',
        districtKey: d.districtKey || null,
        districtLookupKey: d.districtLookupKey || null,
        state: d.state || '',
        stateKey: d.stateKey || null,
        pincode: d.pincode || '',
        locationLevel: d.locationLevel || 'district',
        settlementType: d.settlementType || 'gps_area',
        locationSource: d.source === 'gps_reverse' ? 'gps_reverse' : 'gps_nominatim',
      })
    }
    syncDetected()
    window.addEventListener(LOCATION_DETECTED_EVENT, syncDetected)
    return () => window.removeEventListener(LOCATION_DETECTED_EVENT, syncDetected)
  }, [lang, user?.village, user?.district, geoParts.district])

  const startEditing = () => {
    const prim = myStatus?.primaryLocation || null
    const nextVillage = prim?.village || user?.village || ''
    const nextDistrict = prim?.district || user?.district || ''
    const nextState = prim?.state || user?.state || ''
    const nextParts = {
      village: nextVillage,
      district: nextDistrict,
      districtKey: prim?.districtKey || null,
      districtLookupKey: prim?.districtLookupKey || null,
      state: nextState,
      stateKey: prim?.stateKey || null,
      pincode: user?.pincode || '',
      locationLevel: prim?.locationLevel || (nextVillage ? 'settlement' : 'district'),
      settlementType: prim?.settlementType || null,
      locationSource: 'user_profile',
    }
    const nextLabel = [nextVillage, nextDistrict]
      .filter((x, i, a) => x && a.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i)
      .join(', ')
    const subCropSource = myStatus?.subscription?.profileCrops?.length
      ? myStatus.subscription.profileCrops
      : (myStatus?.subscription?.crop || user?.crop || '')
    const parsedCrops = cropList(subCropSource)
    const nextSelectedCrops = parsedCrops.length ? parsedCrops : [CROP_CHOICES[0]]
    const allOpts = cropGroups.flatMap(g => g.options)
    const nextPrimaryCrop = allOpts.find(opt => opt.toLowerCase() === nextSelectedCrops[0].toLowerCase()) || nextSelectedCrops[0]

    editSnapshotRef.current = {
      crop: nextPrimaryCrop,
      selectedCrops: nextSelectedCrops,
      location: nextLabel,
      geoParts: nextParts,
      primarySignature: canonicalLocSig(nextParts, nextLabel),
      primaryVersion: myStatus?.primaryLocationVersion || '',
    }
    setCrop(nextPrimaryCrop)
    setSelectedCrops(nextSelectedCrops)
    setLocation(nextLabel)
    setGeoParts(nextParts)
    setConsent(Boolean(myStatus?.hasValidConsent))
    setConsentError(false)
    setConfirmUnsub(false)
    touched.current.location = false
    touched.current.crop = false
    setEditing(true)
  }

  const cancelEditing = () => {
    if (submitting) return
    const snap = editSnapshotRef.current
    if (snap) {
      setCrop(snap.crop)
      setSelectedCrops(snap.selectedCrops)
      setLocation(snap.location)
      setGeoParts(snap.geoParts)
    }
    setConsent(false)
    setConsentError(false)
    setEditing(false)
  }

  const farmImg = cmsText(cms, 'advisoryImage', 'https://images.unsplash.com/photo-1574943320219-553eb213f72d?w=1000&q=80&auto=format&fit=crop')

  const handleSubmit = async event => {
    event.preventDefault()
    if (submitting) return

    // Unauthenticated visitors verify phone & complete farmer profile first.
    if (!user) {
      savePendingAdvisory({
        crop,
        location: location.trim(),
        village: geoParts.village,
        district: geoParts.district,
        state: geoParts.state,
        pincode: geoParts.pincode,
      })
      if (MOBILE_RE.test(phone)) {
        saveGuestContact({ name: '', phone })
      }
      store?.openSignIn?.('Sign in with WhatsApp OTP to link your farm profile and activate crop, disease & weather advisories.')
      return
    }

    const activeConsentPreserved = Boolean(editing && myStatus?.hasValidConsent)
    if (!activeConsentPreserved && !consent) {
      setConsentError(true)
      consentRef.current?.focus()
      showToast('Please tick the WhatsApp consent box above to subscribe.', 'error')
      return
    }
    if (needsInlineName && isGenericFarmerName(farmerName)) {
      showToast('Please enter your name above to personalize your advisories.', 'error')
      document.getElementById('newsletterFarmerName')?.focus()
      return
    }
    if (!geoParts.district && !geoParts.districtKey && !location.trim()) {
      showToast('Please choose your State and District so weather & disease alerts reach you.', 'error')
      document.getElementById('newsletterLocation-district')?.focus()
      return
    }
    setSubmitting(true)
    try {
      const finalCrops = selectedCrops.length ? selectedCrops : [crop]
      const currentSig = canonicalLocSig(geoParts, location)
      const primaryChanged = editing
        ? currentSig !== (editSnapshotRef.current?.primarySignature || '')
        : false
      const isResubscribe = !editing && Boolean(myStatus?.status && myStatus.status !== 'Active')

      const { data } = await axios.post('/api/advisory/subscribe', {
        ...(needsInlineName ? { name: farmerName.trim() } : {}),
        crop: joinCrops(finalCrops) || crop,
        crops: finalCrops,
        replaceCrops: true,
        location: location.trim(),
        village: geoParts.village,
        district: geoParts.district,
        state: geoParts.state,
        pincode: geoParts.pincode,
        locationSource: geoParts.locationSource,
        ...(editing ? {
          locationIntent: primaryChanged ? 'change_primary' : 'keep_primary',
          confirmPrimary: primaryChanged,
          expectedStatus: 'Active',
          ...(primaryChanged && (editSnapshotRef.current?.primaryVersion || myStatus?.primaryLocationVersion)
            ? { expectedPrimaryLocationVersion: editSnapshotRef.current?.primaryVersion || myStatus?.primaryLocationVersion }
            : {}),
        } : {}),
        explicitConsent: true,
        ...(isResubscribe ? { reconsent: true, restoreSecondaryIds: restoreSecIds } : {}),
        language: lang,
        idempotencyKey: idempotencyRef.current,
      })
      if (!data.success) throw new Error(data.message || 'Could not subscribe')
      idempotencyRef.current = `adv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      if (data.user && token) setSession(token, data.user)
      setReactivated(Boolean(data.reactivated))
      setSubscribed(true)
      setEditing(false)
      setConfirmUnsub(false)
      setRestoreSecIds([])
      refreshMyStatus()
    } catch (error) {
      const status = error.response?.status
      const message = error.response?.data?.message || error.message || 'Could not subscribe. Please try again.'
      if (status === 409) {
        setEditing(false)
        setConsent(false)
        refreshMyStatus()
      }
      showToast(message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleUnsubscribeSelf = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      await axios.post('/api/advisory/unsubscribe')
      setSubscribed(false)
      setEditing(false)
      setConsent(false)
      setConfirmUnsub(false)
      setRestoreSecIds([])
      refreshMyStatus()
      showToast('You have been unsubscribed from advisories.', 'info')
    } catch (error) {
      showToast(error.response?.data?.message || 'Could not unsubscribe right now.', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const allSecCropChoices = useMemo(
    () => advisoryCropOptions(CROP_CHOICES, crops).filter(c => c && c !== 'All Crops'),
    [crops]
  )

  const handleAddSecondaryArea = async event => {
    event?.preventDefault?.()
    if (secBusy) return
    if (!secLocValue.trim() && !secLocParts.district) {
      showToast('Select or enter a village / district first.', 'error')
      return
    }
    if (secCropMode === 'custom' && !secCustomCrops.length) {
      showToast('Pick at least one crop for this additional farm area.', 'error')
      return
    }
    setSecBusy(true)
    try {
      const { data } = await axios.post('/api/advisory/secondary-locations', {
        location: secLocValue.trim(),
        village: secLocParts.village,
        district: secLocParts.district,
        state: secLocParts.state,
        pincode: secLocParts.pincode,
        locationSource: secLocParts.locationSource,
        cropMode: secCropMode,
        crops: secCropMode === 'custom' ? secCustomCrops : [],
      })
      if (!data?.success) throw new Error(data?.message)
      setShowAddSecondary(false)
      setSecLocValue('')
      setSecLocParts({ village: '', district: '', state: '', pincode: '', locationSource: 'manual' })
      setSecCropMode('primary')
      setSecCustomCrops([])
      refreshMyStatus()
      showToast('Additional advisory area added.', 'success')
    } catch (err) {
      showToast(err?.response?.data?.message || err?.message || 'Could not add advisory area.', 'error')
    } finally {
      setSecBusy(false)
    }
  }

  const handleSaveSecondaryCrops = async locationId => {
    if (secBusy || !locationId) return
    if (editSecMode === 'custom' && !editSecCrops.length) {
      showToast('Choose at least one crop for custom crop alerts.', 'error')
      return
    }
    setSecBusy(true)
    try {
      await axios.patch(`/api/advisory/secondary-locations/${encodeURIComponent(locationId)}`, {
        cropMode: editSecMode,
        crops: editSecMode === 'custom' ? editSecCrops : [],
      })
      setEditingSecId('')
      refreshMyStatus()
      showToast('Area crop settings updated.', 'success')
    } catch (err) {
      showToast(err?.response?.data?.message || 'Could not update crop settings.', 'error')
    } finally {
      setSecBusy(false)
    }
  }

  const handleRemoveSecondaryArea = async locationId => {
    if (secBusy || !locationId) return
    setSecBusy(true)
    try {
      await axios.delete(`/api/advisory/secondary-locations/${encodeURIComponent(locationId)}`)
      if (editingSecId === locationId) setEditingSecId('')
      refreshMyStatus()
      showToast('Advisory area removed.', 'info')
    } catch (err) {
      showToast(err?.response?.data?.message || 'Could not remove area.', 'error')
    } finally {
      setSecBusy(false)
    }
  }

  const handlePromoteSecondaryArea = async locationId => {
    if (secBusy || !locationId) return
    setSecBusy(true)
    try {
      const keepPrev = (myStatus?.secondaryLocations?.length || 1) - 1 < (myStatus?.maxSecondaryLocations ?? 2)
      const { data } = await axios.post(`/api/advisory/secondary-locations/${encodeURIComponent(locationId)}/promote`, {
        keepPreviousPrimary: keepPrev,
      })
      if (data?.user && token) setSession(token, data.user)
      refreshMyStatus()
      showToast('Primary farm location updated.', 'success')
    } catch (err) {
      showToast(err?.response?.data?.message || 'Could not promote location.', 'error')
    } finally {
      setSecBusy(false)
    }
  }

  const handleLegacyCandidate = async action => {
    if (secBusy) return
    setSecBusy(true)
    try {
      const { data } = await axios.post('/api/advisory/legacy-location', { action })
      if (data?.user && token) setSession(token, data.user)
      refreshMyStatus()
      if (action === 'keep_secondary') showToast('Saved as an additional advisory area.', 'success')
    } catch (err) {
      showToast(err?.response?.data?.message || 'Could not update legacy location.', 'error')
    } finally {
      setSecBusy(false)
    }
  }

  const showActiveCard = Boolean(user && (subscribed || (myStatus?.subscribed && myStatus.status === 'Active')) && !editing)
  const primaryLocObj = myStatus?.primaryLocation || null
  const primaryLocDisplay = primaryLocObj ? formatLocationLabel(primaryLocObj, { language: lang, includeState: true }) : ''
  const secondaryList = Array.isArray(myStatus?.secondaryLocations) ? myStatus.secondaryLocations : []
  const restorableSecondaryList = Array.isArray(myStatus?.restorableSecondaryLocations) ? myStatus.restorableSecondaryLocations : []
  const maxSecondary = myStatus?.maxSecondaryLocations ?? 2
  const activeLocDisplay = primaryLocDisplay || [myStatus?.subscription?.village || geoParts.village, myStatus?.subscription?.district || geoParts.district]
    .filter((v, i, arr) => v && arr.indexOf(v) === i)
    .join(', ') || location

  // One card: the farm photo with a "weekly on WhatsApp" badge, then the
  // offer, what farmers get, and a profile-linked advisory sign-up card.
  return (
    <section className="newsletter-section" id="advisory" ref={sectionRef} aria-labelledby="newsletterTitle">
      <div className="container">
        <div className="newsletter-inner">
          <div className="newsletter-left">
            <img
              src={farmImg}
              className="newsletter-farm-img"
              alt=""
              loading="lazy"
              decoding="async"
              onError={event => { event.currentTarget.style.visibility = 'hidden' }}
            />
            <span className="newsletter-img-badge">
              <span className="newsletter-img-badge-icon" aria-hidden="true"><i className="fa-brands fa-whatsapp"></i></span>
              <span>Every week on WhatsApp</span>
            </span>
          </div>
          <div className="newsletter-right">
            <span className="newsletter-tag"><i className="fa-solid fa-seedling" aria-hidden="true"></i> Free Seasonal Advisory</span>
            <h2 className="newsletter-title" id="newsletterTitle">
              {cms && typeof cms.advisoryTitle === 'string' && cms.advisoryTitle.trim()
                ? cms.advisoryTitle
                : <>Get Weekly Crop &amp; Pesticide<br />Recommendations</>}
            </h2>
            <p className="newsletter-desc">{cmsText(cms, 'advisoryDesc', 'Join 15,000+ farmers receiving our free seasonal advisory newsletter. Kharif & Rabi crop schedules, disease alerts, and exclusive offers every week.')}</p>
            <ul className="newsletter-perks">
              <li><i className="fa-solid fa-calendar-days" aria-hidden="true"></i><span>Crop calendars for Kharif &amp; Rabi</span></li>
              <li><i className="fa-solid fa-bell" aria-hidden="true"></i><span>Disease &amp; pest alerts</span></li>
              <li><i className="fa-solid fa-tag" aria-hidden="true"></i><span>Exclusive farmer offers</span></li>
            </ul>
            {showActiveCard ? (
              <div className="newsletter-done-card" role="status">
                <div className="newsletter-done">
                  <span className="newsletter-done-icon" aria-hidden="true"><i className="fa-solid fa-check"></i></span>
                  <span>
                    <strong>{reactivated ? 'Welcome back!' : "You're subscribed!"}</strong>
                    <span>Thank you! Your advisory subscription is confirmed{activeLocDisplay ? ` (${activeLocDisplay})` : ''}.</span>
                  </span>
                </div>

                <div className="newsletter-areas-panel">
                  <div className="newsletter-area-row">
                    <div>
                      <span className="newsletter-area-badge">Primary Farm</span>
                      <strong className="newsletter-area-name">{activeLocDisplay || 'Location not confirmed yet'}</strong>
                    </div>
                    <button type="button" className="newsletter-link-btn" onClick={() => store?.openAccount?.()} disabled={secBusy}>
                      {primaryLocDisplay ? 'Edit in profile' : 'Confirm location'}
                    </button>
                  </div>

                  {myStatus?.legacyLocationCandidate && (
                    <div className="newsletter-legacy-box">
                      <span>{`We found an earlier advisory location (${myStatus.legacyLocationCandidate.label}). Keep as additional advisory area?`}</span>
                      <div className="newsletter-legacy-actions">
                        <button type="button" className="newsletter-secondary-btn" disabled={secBusy} onClick={() => handleLegacyCandidate('keep_secondary')}>
                          Keep area
                        </button>
                        <button type="button" className="newsletter-link-btn" disabled={secBusy} onClick={() => handleLegacyCandidate('dismiss')}>
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                  {secondaryList.map(sec => {
                    const secLabel = formatLocationLabel(sec, { language: lang })
                    const isEditingSec = editingSecId === sec.locationId
                    const modeSummary = sec.cropMode === 'custom'
                      ? `Custom crops: ${(sec.crops || []).join(', ')}`
                      : sec.cropMode === 'all_alerts'
                        ? 'Weather & general alerts'
                        : 'Same as primary crops'
                    return (
                      <div key={sec.locationId} className="newsletter-area-row newsletter-area-row--secondary">
                        <div className="newsletter-area-main">
                          <div>
                            <span className="newsletter-area-badge is-secondary">Additional Area</span>
                            <strong className="newsletter-area-name">{secLabel}</strong>
                          </div>
                          <small className="newsletter-area-sub">{modeSummary}</small>
                        </div>
                        <div className="newsletter-area-btns">
                          <button
                            type="button"
                            className="newsletter-link-btn"
                            disabled={secBusy}
                            onClick={() => {
                              if (isEditingSec) setEditingSecId('')
                              else {
                                setEditingSecId(sec.locationId)
                                setEditSecMode(sec.cropMode || 'primary')
                                setEditSecCrops(sec.crops || [])
                              }
                            }}
                          >
                            {isEditingSec ? 'Cancel' : 'Edit crops'}
                          </button>
                          <button type="button" className="newsletter-link-btn" disabled={secBusy} onClick={() => handlePromoteSecondaryArea(sec.locationId)}>
                            Make primary
                          </button>
                          <button type="button" className="newsletter-link-btn" disabled={secBusy} onClick={() => handleRemoveSecondaryArea(sec.locationId)}>
                            Remove
                          </button>
                        </div>
                        {isEditingSec && (
                          <div className="newsletter-sec-editor">
                            <div className="sb-loc-chips" role="group" aria-label="Area crop preference">
                              {[
                                { id: 'primary', label: 'Same as primary crops' },
                                { id: 'custom', label: 'Custom crops' },
                                { id: 'all_alerts', label: 'Weather & general alerts' },
                              ].map(opt => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  className={`sb-loc-chip${editSecMode === opt.id ? ' is-selected' : ''}`}
                                  onClick={() => setEditSecMode(opt.id)}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                            {editSecMode === 'custom' && (
                              <div className="newsletter-sec-crops">
                                {allSecCropChoices.map(opt => {
                                  const on = editSecCrops.some(c => c.toLowerCase() === opt.toLowerCase())
                                  return (
                                    <button
                                      key={opt}
                                      type="button"
                                      className={`sb-loc-chip${on ? ' is-selected' : ''}`}
                                      onClick={() => setEditSecCrops(prev => on ? prev.filter(c => c.toLowerCase() !== opt.toLowerCase()) : [...prev, opt])}
                                    >
                                      {opt}
                                    </button>
                                  )
                                })}
                              </div>
                            )}
                            <button type="button" className="newsletter-secondary-btn" disabled={secBusy} onClick={() => handleSaveSecondaryCrops(sec.locationId)}>
                              Save area crops
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {secondaryList.length < maxSecondary && !showAddSecondary && (
                    <button
                      type="button"
                      className="newsletter-secondary-btn newsletter-add-area-btn"
                      disabled={secBusy}
                      onClick={() => setShowAddSecondary(true)}
                    >
                      <i className="fa-solid fa-plus" aria-hidden="true"></i> Add another advisory area
                    </button>
                  )}

                  {showAddSecondary && (
                    <div className="newsletter-sec-add">
                      <LocationPicker
                        id="secondaryAreaInput"
                        label="Additional village / town"
                        value={secLocValue}
                        parts={secLocParts}
                        lang={lang}
                        variant="modal"
                        placeholder="Village / town — e.g. Kumbakonam, Thanjavur"
                        onChange={(val, nextParts) => {
                          setSecLocValue(val)
                          setSecLocParts(nextParts || { village: '', district: '', state: '', pincode: '', locationSource: 'manual' })
                        }}
                      />
                      <div className="sb-loc-chips" role="group" aria-label="Crops for additional area">
                        {[
                          { id: 'primary', label: 'Same as primary crops' },
                          { id: 'custom', label: 'Custom crops' },
                          { id: 'all_alerts', label: 'Weather & general alerts' },
                        ].map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            className={`sb-loc-chip${secCropMode === opt.id ? ' is-selected' : ''}`}
                            onClick={() => setSecCropMode(opt.id)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      {secCropMode === 'custom' && (
                        <div className="newsletter-sec-crops">
                          {allSecCropChoices.map(opt => {
                            const on = secCustomCrops.some(c => c.toLowerCase() === opt.toLowerCase())
                            return (
                              <button
                                key={opt}
                                type="button"
                                className={`sb-loc-chip${on ? ' is-selected' : ''}`}
                                onClick={() => setSecCustomCrops(prev => on ? prev.filter(c => c.toLowerCase() !== opt.toLowerCase()) : [...prev, opt])}
                              >
                                {opt}
                              </button>
                            )
                          })}
                        </div>
                      )}
                      <div className="newsletter-sec-actions">
                        <button type="button" className="newsletter-secondary-btn" disabled={secBusy} onClick={handleAddSecondaryArea}>
                          {secBusy ? 'Saving...' : 'Save advisory area'}
                        </button>
                        <button type="button" className="newsletter-link-btn" disabled={secBusy} onClick={() => setShowAddSecondary(false)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="newsletter-done-actions">
                  <button type="button" className="newsletter-secondary-btn" onClick={startEditing} disabled={submitting}>
                    Update crops / town
                  </button>
                  {!confirmUnsub ? (
                    <button type="button" className="newsletter-link-btn" onClick={() => setConfirmUnsub(true)} disabled={submitting}>
                      Unsubscribe
                    </button>
                  ) : (
                    <div className="newsletter-unsub-confirm" role="group" aria-label="Confirm unsubscribe">
                      <span>Stop WhatsApp alerts?</span>
                      <button type="button" className="newsletter-link-btn is-danger" onClick={handleUnsubscribeSelf} disabled={submitting}>
                        {submitting ? 'Stopping...' : 'Yes, Unsubscribe'}
                      </button>
                      <button type="button" className="newsletter-link-btn" onClick={() => setConfirmUnsub(false)} disabled={submitting}>
                        Keep Active
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <form className="newsletter-form" onSubmit={handleSubmit}>
                {user ? (
                  <div className="newsletter-auth-banner">
                    <span className="newsletter-auth-chip">
                      <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
                      <span>{user.name || 'Farmer'} · +91 {phone || user.phone}</span>
                    </span>
                    {myStatus && !myStatus.profileComplete && (
                      <small className="newsletter-profile-warn">Add your crop and village / town below to complete your profile for area alerts.</small>
                    )}
                  </div>
                ) : (
                  <div className="newsletter-field">
                    <label className="newsletter-label" htmlFor="newsletterPhone">WhatsApp number</label>
                    <div className="newsletter-control newsletter-control--phone">
                      <span className="newsletter-prefix" aria-hidden="true">+91</span>
                      <input
                        id="newsletterPhone"
                        type="tel"
                        placeholder="9876543210"
                        className="newsletter-input"
                        value={phone}
                        onChange={event => {
                          touched.current.phone = true
                          setPhone(event.target.value.replace(/\D/g, '').slice(0, 10))
                        }}
                        inputMode="numeric"
                        autoComplete="tel-national"
                        maxLength={10}
                      />
                    </div>
                  </div>
                )}
                {needsInlineName && (
                  <div className="newsletter-field newsletter-field--full">
                    <label className="newsletter-label" htmlFor="newsletterFarmerName">Your name</label>
                    <div className="newsletter-control newsletter-control--name">
                      <span className="newsletter-loc-lead" aria-hidden="true"><i className="fa-solid fa-user"></i></span>
                      <input
                        id="newsletterFarmerName"
                        type="text"
                        placeholder="Your full name"
                        className="newsletter-input"
                        value={farmerName}
                        onChange={event => {
                          touched.current.name = true
                          setFarmerName(event.target.value)
                        }}
                        maxLength={80}
                        autoComplete="name"
                        required
                      />
                    </div>
                  </div>
                )}
                <div className={`newsletter-field${user ? ' newsletter-field--full' : ''}`}>
                  <label className="newsletter-label" id="newsletterCropLabel" htmlFor="newsletterCrop">Your crop</label>
                  <CropSelect
                    id="newsletterCrop"
                    labelId="newsletterCropLabel"
                    value={crop}
                    onChange={val => {
                      touched.current.crop = true
                      setCrop(val)
                      if (user) {
                        const next = toggleCrop(selectedCrops, val)
                        const list = cropList(next)
                        setSelectedCrops(list.length ? list : [val])
                      } else {
                        setSelectedCrops([val])
                      }
                    }}
                    groups={cropGroups}
                  />
                  {user && selectedCrops.length > 0 && (
                    <div className="newsletter-crop-chips" aria-label="Selected crops">
                      {selectedCrops.map(item => (
                        <span key={item} className="newsletter-crop-chip">
                          <span>{item}</span>
                          {selectedCrops.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Remove ${item}`}
                              onClick={() => {
                                touched.current.crop = true
                                const remaining = selectedCrops.filter(c => c.toLowerCase() !== item.toLowerCase())
                                if (remaining.length) {
                                  setSelectedCrops(remaining)
                                  if (crop.toLowerCase() === item.toLowerCase()) setCrop(remaining[0])
                                }
                              }}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="newsletter-field newsletter-field--location">
                  <label className="newsletter-label" htmlFor="newsletterLocation">Your location — State, District, Village</label>
                  <LocationPicker
                    id="newsletterLocation"
                    name="location"
                    data-voice="off"
                    variant="newsletter"
                    lang={lang}
                    value={location}
                    parts={geoParts}
                    disabled={submitting}
                    required={Boolean(user)}
                    placeholder="Village / town — e.g. Panruti, Pollachi"
                    onChange={(val, nextParts) => {
                      touched.current.location = true
                      setLocation(val)
                      setGeoParts(nextParts || {
                        village: '',
                        district: '',
                        districtKey: null,
                        districtLookupKey: null,
                        state: '',
                        stateKey: null,
                        pincode: '',
                        locationLevel: 'district',
                        settlementType: null,
                        locationSource: 'manual',
                      })
                    }}
                  />
                </div>
                {!editing && user && myStatus?.status && myStatus.status !== 'Active' && restorableSecondaryList.length > 0 && (
                  <div className="newsletter-restore-box">
                    <p className="newsletter-restore-title">Restore previous advisory areas:</p>
                    <div className="newsletter-restore-list">
                      {restorableSecondaryList.map(sec => {
                        const checked = restoreSecIds.includes(sec.locationId)
                        return (
                          <label key={sec.locationId} className="newsletter-restore-item">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={submitting}
                              onChange={e => setRestoreSecIds(prev => (
                                e.target.checked
                                  ? [...prev, sec.locationId]
                                  : prev.filter(id => id !== sec.locationId)
                              ))}
                            />
                            <span>{formatLocationLabel(sec, { language: lang, includeState: true })}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}
                {user ? (
                  editing && myStatus?.hasValidConsent ? (
                    <p className="newsletter-consent-active" role="status">
                      <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
                      <span>WhatsApp advisory permission is active for your account. Save below to apply changes.</span>
                    </p>
                  ) : (
                    <div className={`newsletter-consent-wrap${consentError ? ' has-error' : ''}`}>
                      <label className="newsletter-consent" htmlFor="newsletterConsent">
                        <input
                          id="newsletterConsent"
                          ref={consentRef}
                          type="checkbox"
                          checked={consent}
                          onChange={event => {
                            setConsent(event.target.checked)
                            if (event.target.checked) setConsentError(false)
                          }}
                          aria-invalid={consentError || undefined}
                        />
                        <span>Send me weekly crop, pest/disease and weather advisories on WhatsApp from Sathyam Agro Mart. Reply STOP anytime.</span>
                      </label>
                    </div>
                  )
                ) : (
                  <p className="newsletter-login-hint">
                    <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>
                    <span>Sign in with WhatsApp OTP to link your farm profile and activate crop, disease &amp; weather alerts.</span>
                  </p>
                )}
                <div className="newsletter-submit-row">
                  <button type="submit" className="newsletter-btn" disabled={submitting}>
                    <i className="fa-brands fa-whatsapp" aria-hidden="true"></i>{' '}
                    {submitting ? 'Saving…' : (user ? (editing ? 'Save Advisory Preferences' : 'Subscribe Free') : 'Sign in with OTP & Subscribe')}
                  </button>
                  {editing && (
                    <button type="button" className="newsletter-cancel-btn" onClick={cancelEditing} disabled={submitting}>
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}
            <p className="newsletter-note"><i className="fa-solid fa-lock" aria-hidden="true"></i> No spam. Unsubscribe anytime. Available in 6 South Indian languages.</p>
          </div>
        </div>
      </div>
    </section>
  )
})
