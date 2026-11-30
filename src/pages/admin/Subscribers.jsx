import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import { toast } from 'sonner'
import { Mail, MapPin, ShieldAlert } from 'lucide-react'
import TableLoader from '../../components/common/TableLoader'
import EmptyState from '../../components/common/EmptyState'
import { formatDate, formatDateTime } from '../../utils/formatters'
import {
  ADVISORY_GREETING, CROP_GROUPS, MESSAGE_MAX_LENGTH, OTHER_GROUP, SEASONS,
  cropGroupKey, cropGroupLabel, isActiveSubscriber, renderAdvisory,
} from '../../shared/advisoryRules.js'
import {
  formatSubscriberLocation,
  hasKnownLocation,
  listDistrictsForState,
  listStates,
  normalizeLocationText,
  resolveLocationInput,
  searchIndiaLocations,
} from '../../shared/advisoryGeo.js'
import { ADVISORY_TEMPLATES, renderAdvisoryTemplate } from '../../shared/advisoryTemplates.js'
import {
  FARM_SIZE_TIERS,
  MESSAGE_CATEGORY_LABELS,
  cropKey,
  cropKeysForSubscriber,
  exactCropCatalogChoices,
  getSubscriberIdentityBadge,
  inferCategoryFromBroadcast,
  resolveAdvisoryRenderMode,
} from '../../shared/advisoryEngine.js'

const SUBS = [
  { name: 'Rameshwar Patel', phone: '9845012345', crop: 'Paddy / Rice', season: 'Kharif', acres: 5, village: 'Karur', date: '2026-08-30' },
  { name: 'Suresh Pillai',   phone: '9751234567', crop: 'Cotton',      season: 'Kharif', acres: 8, village: 'Coimbatore', date: '2026-08-29' },
  { name: 'Meena Devi',      phone: '9942345678', crop: 'Tomato',      season: 'Rabi',   acres: 2, village: 'Salem', date: '2026-08-28' },
]

const ALL_GROUPS = [...CROP_GROUPS, OTHER_GROUP]
const PLACEHOLDERS = ['{name}', '{crop}', '{location}', '{village}', '{district}', '{season}', '{acres}']
const STATUS_LABEL = { sending: 'Sending', completed: 'Completed', cancelled: 'Cancelled' }
const TARGET_MODE_OPTIONS = [
  { key: 'crop', label: 'By Crop', hint: 'Selected crop groups' },
  { key: 'location', label: 'Location / Outbreak', hint: 'All crops in a town/district' },
  { key: 'crop_location', label: 'Crop + Location', hint: 'Specific crop & area' },
  { key: 'profile', label: 'Farmer Profile', hint: 'Acreage, season & profile' },
]
const CHEMICAL_CONTENT_RE = /\b(spray|dose|dosage|pesticide|fungicide|insecticide|herbicide|chemical|\d+\s*(?:ml|g|gm|gram|kg|l|litre))\b|தெளிக்க|மருந்து|அளவு/i
const errorMessage = (err, fallback) => err.response?.data?.message || fallback

function progressOf(broadcast) {
  const c = broadcast?.counts || {}
  const done = (c.sent || 0) + (c.failed || 0) + (c.skipped || 0) + (c.cancelled || 0)
  return { ...c, done, pct: c.total ? Math.round((done / c.total) * 100) : 0 }
}

export default function AdminSubscribers() {
  const [subscribers, setSubscribers] = useState(SUBS)
  const [loading, setLoading] = useState(true)
  const [cropFilter, setCropFilter] = useState('all')
  const [stateFilter, setStateFilter] = useState('all')
  const [locationFilter, setLocationFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [broadcasts, setBroadcasts] = useState([])
  const [composerOpen, setComposerOpen] = useState(false)
  const [running, setRunning] = useState(null)
  const [pausedNote, setPausedNote] = useState('')
  const [editingLocId, setEditingLocId] = useState(null)
  const [editingStateKey, setEditingStateKey] = useState('tamil-nadu')
  const [editingDistrict, setEditingDistrict] = useState('')
  const [editingLocValue, setEditingLocValue] = useState('')
  const [savingLoc, setSavingLoc] = useState(false)
  const driving = useRef(null)

  const loadSubscribers = useCallback(() => {
    setLoading(true)
    return axios.get('/api/advisory/subscribers')
      .then(({ data }) => setSubscribers(data.data || []))
      .catch(() => setSubscribers(SUBS))
      .finally(() => setLoading(false))
  }, [])

  const loadBroadcasts = useCallback(() => axios.get('/api/advisory/broadcasts')
    .then(({ data }) => setBroadcasts(data.data || []))
    .catch(() => {}), [])

  useEffect(() => {
    loadSubscribers()
    loadBroadcasts()
    return () => { driving.current = null }
  }, [loadSubscribers, loadBroadcasts])

  // Sends a broadcast batch by batch until it finishes, is cancelled or the page closes.
  const drive = useCallback(async (broadcast) => {
    driving.current = broadcast.id
    setRunning(broadcast)
    setPausedNote('')
    let current = broadcast
    while (driving.current === broadcast.id && current.status === 'sending') {
      try {
        const { data } = await axios.post(`/api/advisory/broadcasts/${broadcast.id}/process`)
        current = data.data
        if (driving.current !== broadcast.id) break
        setRunning(current)
        setPausedNote(data.paused || '')
        if (data.paused) await new Promise(resolve => setTimeout(resolve, 5000))
      } catch (err) {
        setPausedNote(errorMessage(err, 'Connection problem. Retrying…'))
        await new Promise(resolve => setTimeout(resolve, 5000))
      }
    }
    if (driving.current === broadcast.id) {
      driving.current = null
      if (current.status === 'completed') toast.success(`Advisory sent to ${current.counts?.sent || 0} farmers`)
      loadSubscribers()
      loadBroadcasts()
    }
  }, [loadSubscribers, loadBroadcasts])

  const cancelRun = async () => {
    if (!running) return
    try {
      const { data } = await axios.post(`/api/advisory/broadcasts/${running.id}/cancel`)
      driving.current = null
      setRunning(data.data)
      toast('Broadcast stopped. Farmers already messaged are not affected.')
      loadBroadcasts()
    } catch (err) {
      toast.error(errorMessage(err, 'Could not stop the broadcast'))
    }
  }

  const closeRun = () => {
    driving.current = null
    setRunning(null)
    loadBroadcasts()
  }

  const toggleStatus = async (sub) => {
    const status = isActiveSubscriber(sub) ? 'Unsubscribed' : 'Active'
    try {
      await axios.patch(`/api/advisory/subscribers/${sub.id}`, { status })
      toast.success(status === 'Active' ? `${sub.phone} will receive advisories again` : `${sub.phone} will no longer receive advisories`)
      loadSubscribers()
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the subscriber'))
    }
  }

  const openInlineLocEdit = (sub) => {
    const resolved = resolveLocationInput({
      village: sub.village || '',
      district: sub.district || '',
      state: sub.state || '',
      raw: sub.locationRaw || '',
    })
    setEditingLocId(sub.id)
    setEditingStateKey(sub.stateKey || resolved.stateKey || 'tamil-nadu')
    setEditingDistrict(sub.district || resolved.district || '')
    setEditingLocValue(sub.village || resolved.village || '')
  }

  const saveSubscriberLocation = async (sub) => {
    const val = editingLocValue.trim()
    const dist = editingDistrict.trim()
    const stObj = listStates().find(x => x.stateKey === editingStateKey)
    if ((!val && !dist) || savingLoc) return
    setSavingLoc(true)
    try {
      const combined = [val, dist, stObj?.label].filter(Boolean).join(', ')
      await axios.patch(`/api/advisory/subscribers/${sub.id}`, {
        location: combined,
        village: val,
        district: dist,
        state: stObj?.label || '',
      })
      toast.success(`Location updated for ${sub.phone}`)
      setEditingLocId(null)
      setEditingDistrict('')
      setEditingLocValue('')
      loadSubscribers()
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save town / district'))
    } finally {
      setSavingLoc(false)
    }
  }

  const groupCounts = useMemo(() => {
    const counts = {}
    for (const sub of subscribers) {
      const key = cropGroupKey(sub.crop)
      counts[key] = (counts[key] || 0) + 1
    }
    return counts
  }, [subscribers])

  const allIndiaStates = useMemo(() => listStates(), [])

  const { stateCounts, locationOptions } = useMemo(() => {
    const stCounts = new Map()
    const counts = new Map()
    let unknown = 0
    for (const sub of subscribers) {
      if (!hasKnownLocation(sub)) {
        unknown += 1
        continue
      }
      const resolvedStateKey = sub.stateKey || (sub.state ? listStates().find(s => normalizeLocationText(s.label) === normalizeLocationText(sub.state))?.stateKey : null) || 'other'
      stCounts.set(resolvedStateKey, (stCounts.get(resolvedStateKey) || 0) + 1)

      if (stateFilter !== 'all' && stateFilter !== 'unknown' && resolvedStateKey !== stateFilter) {
        continue
      }

      if (sub.districtKey) {
        const sig = `district:${resolvedStateKey}:${sub.districtKey}`
        const cur = counts.get(sig) || { sig, type: 'district', key: sub.districtKey, stateKey: resolvedStateKey, label: sub.district || sub.districtKey, count: 0 }
        cur.count += 1
        counts.set(sig, cur)
      }
      if (sub.villageKey && sub.villageKey !== sub.districtKey) {
        const sig = `village:${resolvedStateKey}:${sub.districtKey || ''}:${sub.villageKey}`
        const lbl = sub.district ? `${sub.village}, ${sub.district}` : sub.village
        const cur = counts.get(sig) || { sig, type: 'village', key: sub.villageKey, districtKey: sub.districtKey || null, stateKey: resolvedStateKey, label: lbl, count: 0 }
        cur.count += 1
        counts.set(sig, cur)
      }
    }
    return {
      stateCounts: stCounts,
      locationOptions: {
        known: [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
        unknown,
      },
    }
  }, [subscribers, stateFilter])

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return subscribers.filter(sub => {
      if (cropFilter !== 'all' && cropGroupKey(sub.crop) !== cropFilter) return false
      if (stateFilter === 'unknown' && hasKnownLocation(sub)) return false
      if (stateFilter !== 'all' && stateFilter !== 'unknown') {
        const subSt = sub.stateKey || (sub.state ? allIndiaStates.find(s => normalizeLocationText(s.label) === normalizeLocationText(sub.state))?.stateKey : null)
        if (subSt !== stateFilter) return false
      }
      if (locationFilter === 'unknown' && hasKnownLocation(sub)) return false
      if (locationFilter !== 'all' && locationFilter !== 'unknown') {
        const [type, stPart, dOrVPart, vPart] = locationFilter.split(':')
        if (type === 'district') {
          if (sub.districtKey !== dOrVPart) return false
          if (stPart && sub.stateKey && sub.stateKey !== stPart) return false
        }
        if (type === 'village') {
          const targetVillageKey = vPart || dOrVPart
          if (sub.villageKey !== targetVillageKey) return false
          if (vPart && dOrVPart && sub.districtKey && sub.districtKey !== dOrVPart) return false
        }
      }
      if (!needle) return true
      return [
        sub.name, sub.phone, sub.crop, ...(sub.profileCrops || []),
        sub.village, sub.district, sub.state, sub.locationRaw, sub.lastOrderDistrict,
      ].some(v => String(v || '').toLowerCase().includes(needle))
    })
  }, [subscribers, cropFilter, stateFilter, locationFilter, search, allIndiaStates])

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div>
          <h1>📩 Advisory Subscribers</h1>
          <p>{subscribers.length.toLocaleString()} farmers registered · {subscribers.filter(hasKnownLocation).length} with verified town/district</p>
        </div>
        <button className="btn btn-primary" onClick={() => setComposerOpen(true)} disabled={!!running && running.status === 'sending'}>📲 WhatsApp Broadcast</button>
      </div>

      <div className="adv-filters">
        <div className="adv-chips" role="tablist" aria-label="Filter by crop">
          <button className={`adv-chip${cropFilter === 'all' ? ' active' : ''}`} onClick={() => setCropFilter('all')}>All <span>{subscribers.length}</span></button>
          {ALL_GROUPS.filter(g => groupCounts[g.key]).map(g => (
            <button key={g.key} className={`adv-chip${cropFilter === g.key ? ' active' : ''}`} onClick={() => setCropFilter(g.key)}>
              {g.label} <span>{groupCounts[g.key]}</span>
            </button>
          ))}
        </div>
        <div className="adv-filter-right">
          <select
            className="form-input adv-loc-select"
            aria-label="Filter by state"
            value={stateFilter}
            onChange={e => { setStateFilter(e.target.value); setLocationFilter('all') }}
          >
            <option value="all">All States / UTs ({subscribers.length})</option>
            {allIndiaStates.map(st => {
              const cnt = stateCounts.get(st.stateKey) || 0
              return (
                <option key={st.stateKey} value={st.stateKey}>
                  {st.label}{cnt > 0 ? ` (${cnt})` : ''}
                </option>
              )
            })}
            {locationOptions.unknown > 0 && (
              <option value="unknown">Unmapped / No location ({locationOptions.unknown})</option>
            )}
          </select>
          <select
            className="form-input adv-loc-select"
            aria-label="Filter by district or town"
            value={locationFilter}
            onChange={e => setLocationFilter(e.target.value)}
          >
            <option value="all">All districts &amp; towns</option>
            {locationOptions.known.map(loc => (
              <option key={loc.sig} value={loc.sig}>{loc.label} ({loc.count})</option>
            ))}
            {locationOptions.unknown > 0 && stateFilter === 'all' && (
              <option value="unknown">Unknown location ({locationOptions.unknown})</option>
            )}
          </select>
          <input className="form-input adv-search" type="search" placeholder="Search name, phone, crop, state, town..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Farmer</th><th>Phone</th><th>Town / District</th><th>Crop</th><th>Season</th><th>Acres</th><th>Last advisory</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              {loading ? (
                <TableLoader colSpan={10} message="Loading advisory subscribers..." />
              ) : !visible.length ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '24px' }}>
                    <EmptyState
                      icon={<Mail size={32} />}
                      title="No subscribers found"
                      description="No advisory subscribers match the selected crop or location filter."
                    />
                  </td>
                </tr>
              ) : (
                visible.map((s, i) => {
                  const formattedLoc = formatSubscriberLocation(s, { includeState: true })
                  const extraCrops = (s.profileCrops || []).filter(c => cropKey(c) !== cropKey(s.crop))
                  const identity = getSubscriberIdentityBadge(s)
                  const activeSub = isActiveSubscriber(s)
                  const optOutSrc = s.optOutSource || (s.optedOutAt ? (s.suppressionSource === 'phone_level_stop' ? 'whatsapp_webhook' : 'storefront_account') : null)
                  const blockedByFarmerOptOut = Boolean(!activeSub && optOutSrc)
                  const inlineDistrictChoices = editingLocId === s.id ? listDistrictsForState(editingStateKey) : []
                  return (
                    <tr key={s.id || i} className={activeSub ? '' : 'adv-row-off'}>
                      <td style={{ color: 'var(--text-muted)' }}>{i + 1}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.name}</div>
                        <div className="adv-sub">{identity.label}</div>
                      </td>
                      <td><span className="badge badge-green">📱 {s.phone}</span></td>
                      <td>
                        {editingLocId === s.id ? (
                          <div className="adv-inline-edit" style={{ flexWrap: 'wrap', gap: '4px' }}>
                            <select
                              className="form-input"
                              style={{ minWidth: '125px', fontSize: '0.78rem' }}
                              aria-label="Subscriber state"
                              value={editingStateKey}
                              onChange={e => { setEditingStateKey(e.target.value); setEditingDistrict('') }}
                            >
                              {allIndiaStates.map(st => <option key={st.stateKey} value={st.stateKey}>{st.label}</option>)}
                            </select>
                            <select
                              className="form-input"
                              style={{ minWidth: '130px', fontSize: '0.78rem' }}
                              aria-label="Subscriber district"
                              value={editingDistrict}
                              onChange={e => setEditingDistrict(e.target.value)}
                            >
                              <option value="">Pick District...</option>
                              {inlineDistrictChoices.map(d => <option key={d.lookupKey} value={d.label}>{d.label}</option>)}
                            </select>
                            <input
                              className="form-input"
                              style={{ minWidth: '120px', fontSize: '0.78rem' }}
                              value={editingLocValue}
                              onChange={e => setEditingLocValue(e.target.value)}
                              placeholder="Village / town (optional)"
                              aria-label="Village or town"
                            />
                            <button className="btn btn-primary btn-sm" onClick={() => saveSubscriberLocation(s)} disabled={savingLoc || (!editingLocValue.trim() && !editingDistrict.trim())}>Save</button>
                            <button className="btn btn-secondary btn-sm" onClick={() => setEditingLocId(null)} disabled={savingLoc}>Cancel</button>
                          </div>
                        ) : formattedLoc ? (
                          <div>
                            <span className="adv-loc-tag">
                              <MapPin size={12} /> {formattedLoc}
                            </span>
                            {s.id && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ marginLeft: '6px', padding: '2px 8px', fontSize: '0.72rem' }}
                                onClick={() => openInlineLocEdit(s)}
                                title="Edit subscriber state, district or town"
                              >
                                Edit
                              </button>
                            )}
                            {s.locationSource === 'user_profile' && <div className="adv-sub">Primary farm ({s.locationProvenance === 'confirmed' ? 'confirmed' : 'profile'})</div>}
                            {Array.isArray(s.secondaryLocations) && s.secondaryLocations.length > 0 && (
                              <div className="adv-sub">
                                {s.secondaryLocations.map(sec => (
                                  <div key={sec.locationId || sec.canonicalKey}>
                                    + Additional: {[sec.village, sec.district].filter(Boolean).join(', ')}
                                    {sec.cropMode === 'custom' && sec.crops?.length ? ` (${sec.crops.join(', ')})` : sec.cropMode === 'all_alerts' ? ' (Weather/General)' : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                            {s.legacyLocationCandidate && (
                              <div className="adv-sub" style={{ color: '#b45309' }}>Pending legacy area: {s.legacyLocationCandidate.label}</div>
                            )}
                            {s.lastOrderDistrict && s.lastOrderDistrict.toLowerCase() !== String(s.farmDistrict || '').toLowerCase() && (
                              <div className="adv-sub">Order delivery: {s.lastOrderDistrict}</div>
                            )}
                          </div>
                        ) : (
                          <div className="adv-loc-unknown">
                            <span>{s.locationRaw || 'Unknown'}</span>
                            {s.id && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openInlineLocEdit(s)}
                              >
                                Set town
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{s.crop}</div>
                        <div className="adv-sub">{cropGroupLabel(cropGroupKey(s.crop))}</div>
                        {extraCrops.length > 0 && <div className="adv-sub">+ Profile: {extraCrops.join(', ')}</div>}
                      </td>
                      <td><span className="badge badge-blue">{s.season || 'Kharif'}</span></td>
                      <td>{s.acres || s.acreage || 0} ac</td>
                      <td>{s.lastAdvisorySent ? <>{s.lastAdvisorySent}<div className="adv-sub">{formatDate(s.lastAdvisoryAt)}</div></> : <span className="adv-sub">None yet</span>}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{s.date || formatDate(s.subscribedAt)}</td>
                      <td>
                        {s.id ? (
                          <div>
                            <button
                              className={`adv-status${activeSub ? ' on' : ''}`}
                              disabled={blockedByFarmerOptOut}
                              onClick={() => toggleStatus(s)}
                              title={
                                blockedByFarmerOptOut
                                  ? 'Farmer opted out — requires fresh farmer consent to re-enable'
                                  : activeSub
                                    ? 'Click to pause advisories'
                                    : 'Click to resume admin-paused advisories'
                              }
                            >
                              {activeSub ? 'Active' : blockedByFarmerOptOut ? 'Opted Out' : 'Paused'}
                            </button>
                            {!activeSub && (
                              <div className="adv-sub">
                                {optOutSrc === 'whatsapp_webhook'
                                  ? 'Stopped (WhatsApp)'
                                  : optOutSrc === 'storefront_account'
                                    ? 'Farmer unsubscribed'
                                    : s.suppressionSource === 'admin_panel'
                                      ? 'Paused by admin'
                                      : 'Inactive'}
                              </div>
                            )}
                          </div>
                        ) : <span className="adv-sub">—</span>}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card adv-history">
        <h3>Broadcast history</h3>
        {!broadcasts.length && <p className="adv-sub">No advisories sent yet.</p>}
        {broadcasts.map(b => {
          const p = progressOf(b)
          const cropDesc = b.allCrops
            ? 'All crops'
            : [
                ...(b.crops || []).map(cropGroupLabel),
                ...(b.cropKeys || []),
              ].join(', ')
          const locDesc = b.locations?.length ? b.locations.map(l => l.label).join(', ') : ''
          return (
            <div key={b.id} className="adv-history-row">
              <div className="adv-history-main">
                <strong>{b.title}</strong>
                <div className="adv-sub">
                  {[cropDesc, locDesc, b.seasons?.length ? b.seasons.join(', ') : '', b.advisoryType && b.advisoryType !== 'seasonal' ? b.advisoryType : '', formatDateTime(b.createdAt)].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="adv-history-counts">
                <span className="adv-count sent">{p.sent || 0} sent</span>
                {!!p.failed && <span className="adv-count failed">{p.failed} failed</span>}
                {!!p.skipped && <span className="adv-count skipped">{p.skipped} skipped</span>}
                <span className="adv-sub">of {p.total || 0}</span>
              </div>
              <span className={`adv-state ${b.status}`}>{STATUS_LABEL[b.status] || b.status}</span>
              {b.status === 'sending' && running?.id !== b.id && (
                <button className="btn btn-secondary btn-sm" onClick={() => drive(b)}>Resume</button>
              )}
            </div>
          )
        })}
      </div>

      {composerOpen && (
        <BroadcastComposer
          subscribers={subscribers}
          onClose={() => setComposerOpen(false)}
          onStarted={(broadcast) => { setComposerOpen(false); drive(broadcast) }}
        />
      )}

      {running && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Sending advisory">
          <div className="modal adv-progress">
            <div className="modal-header">
              <div className="modal-title">{running.status === 'sending' ? 'Sending advisory…' : `Broadcast ${STATUS_LABEL[running.status]?.toLowerCase() || running.status}`}</div>
            </div>
            <div className="adv-progress-body">
              <strong>{running.title}</strong>
              {(() => {
                const p = progressOf(running)
                return (
                  <>
                    <div className="adv-bar"><span style={{ width: `${p.pct}%` }} /></div>
                    <div className="adv-history-counts">
                      <span className="adv-count sent">{p.sent || 0} sent</span>
                      <span className="adv-count failed">{p.failed || 0} failed</span>
                      <span className="adv-count skipped">{p.skipped || 0} not on WhatsApp</span>
                      <span className="adv-sub">{p.done} / {p.total}</span>
                    </div>
                  </>
                )
              })()}
              {running.status === 'sending' && (
                <p className="adv-sub">
                  Messages go out about one every 5 seconds per WhatsApp number to keep the numbers safe from bans.
                  {pausedNote && <><br /><em>{pausedNote}</em></>}
                </p>
              )}
            </div>
            <div className="adv-modal-footer">
              {running.status === 'sending'
                ? <>
                    <button className="btn btn-secondary" onClick={closeRun}>Continue later</button>
                    <button className="btn btn-danger" onClick={cancelRun}>Stop broadcast</button>
                  </>
                : <button className="btn btn-primary" onClick={closeRun}>Done</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function BroadcastComposer({ subscribers, onClose, onStarted }) {
  const [targetMode, setTargetMode] = useState('crop')
  const [advisoryType, setAdvisoryType] = useState('seasonal')
  const [templateId, setTemplateId] = useState('')
  const [language, setLanguage] = useState('ta')
  const [crops, setCrops] = useState([])
  const [cropKeys, setCropKeys] = useState([])
  const [locations, setLocations] = useState([])
  const [composerStateKey, setComposerStateKey] = useState('')
  const [composerDistrictKey, setComposerDistrictKey] = useState('')
  const [locQuery, setLocQuery] = useState('')
  const [includeUnknownLocation, setIncludeUnknownLocation] = useState(false)
  const [seasons, setSeasons] = useState([])
  const [farmSizes, setFarmSizes] = useState([])
  const [onlyRegisteredFarmers, setOnlyRegisteredFarmers] = useState(false)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [messageDirty, setMessageDirty] = useState(false)
  const [sourceAgency, setSourceAgency] = useState('IMD / State Disaster Authority')
  const [sourceReference, setSourceReference] = useState('')
  const [validUntil, setValidUntil] = useState('')
  const [safetyConfirmed, setSafetyConfirmed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [preview, setPreview] = useState({ valid: false, eligible: 0, excluded: {}, sample: null, reason: 'Select target crops or locations to preview recipients.' })
  const textRef = useRef(null)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !sending) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sending, onClose])

  const allCrops = targetMode === 'location'

  const { activeByGroup, activeByExactCrop, liveLocations, unknownLocCount } = useMemo(() => {
    const groupCounts = {}
    const exactCounts = {}
    const locMap = new Map()
    const seenPhones = new Set()
    let unknown = 0

    for (const sub of subscribers || []) {
      if (!isActiveSubscriber(sub)) continue
      const phone = String(sub.phone || '').replace(/\D/g, '')
      if (!phone || seenPhones.has(phone)) continue
      seenPhones.add(phone)

      const gKey = cropGroupKey(sub.crop)
      groupCounts[gKey] = (groupCounts[gKey] || 0) + 1
      for (const ek of cropKeysForSubscriber(sub)) {
        exactCounts[ek] = (exactCounts[ek] || 0) + 1
      }

      const subLocs = Array.isArray(sub.effectiveLocations) && sub.effectiveLocations.length
        ? sub.effectiveLocations
        : (hasKnownLocation(sub) ? [sub] : [])
      if (!subLocs.length) {
        unknown += 1
      } else {
        const seenForSub = new Set()
        for (const locItem of subLocs) {
          if (locItem.districtKey) {
            const sig = `district:${locItem.stateKey || ''}:${locItem.districtKey}`
            if (!seenForSub.has(sig)) {
              seenForSub.add(sig)
              const cur = locMap.get(sig) || { type: 'district', key: locItem.districtKey, stateKey: locItem.stateKey || undefined, label: locItem.district || locItem.districtKey, count: 0 }
              cur.count += 1
              locMap.set(sig, cur)
            }
          }
          if (locItem.villageKey && locItem.villageKey !== locItem.districtKey) {
            const sig = `village:${locItem.stateKey || ''}:${locItem.districtKey || ''}:${locItem.villageKey}`
            if (!seenForSub.has(sig)) {
              seenForSub.add(sig)
              const cur = locMap.get(sig) || { type: 'village', key: locItem.villageKey, districtKey: locItem.districtKey || undefined, stateKey: locItem.stateKey || undefined, label: locItem.village || locItem.villageKey, count: 0 }
              cur.count += 1
              locMap.set(sig, cur)
            }
          }
        }
      }
    }

    return {
      activeByGroup: groupCounts,
      activeByExactCrop: exactCounts,
      liveLocations: [...locMap.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      unknownLocCount: unknown,
    }
  }, [subscribers])

  const composerStates = useMemo(() => listStates(), [])
  const composerDistricts = useMemo(
    () => (composerStateKey ? listDistrictsForState(composerStateKey) : []),
    [composerStateKey],
  )

  const exactCropChoices = useMemo(() => {
    return exactCropCatalogChoices(subscribers).filter(c => activeByExactCrop[c.key] > 0)
  }, [subscribers, activeByExactCrop])

  const quickLocationSuggestions = useMemo(() => {
    if (!locQuery.trim() && !composerStateKey && !composerDistrictKey) return []
    const items = searchIndiaLocations({
      stateKey: composerStateKey,
      districtKey: composerDistrictKey,
      query: locQuery,
      limit: 80,
    })
    return items.filter(item =>
      !locations.some(sel =>
        sel.type === item.type
        && sel.key === item.key
        && (!sel.stateKey || !item.stateKey || sel.stateKey === item.stateKey)
      )
    )
  }, [locQuery, composerStateKey, composerDistrictKey, locations])

  const requestPayload = useMemo(() => ({
    title: title.trim(),
    message,
    targetMode,
    advisoryType,
    templateId,
    language: language === 'legacy' ? undefined : language,
    allCrops,
    crops: allCrops ? [] : crops,
    cropKeys: allCrops ? [] : cropKeys,
    locations,
    seasons,
    farmSizes: targetMode === 'profile' ? farmSizes : [],
    includeUnknownLocation,
    onlyRegisteredFarmers: targetMode === 'profile' ? onlyRegisteredFarmers : false,
    sourceAgency: sourceAgency.trim(),
    sourceReference: sourceReference.trim(),
    ...(validUntil ? { validUntil } : {}),
  }), [title, message, targetMode, advisoryType, templateId, language, allCrops, crops, cropKeys, locations, seasons, farmSizes, includeUnknownLocation, onlyRegisteredFarmers, sourceAgency, sourceReference, validUntil])

  // Server-authoritative audience calculation (includes consent scope, exclusions & bulk profile join).
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setPreviewLoading(true)
      try {
        const { data } = await axios.post('/api/advisory/broadcasts/preview', requestPayload)
        if (!cancelled && data?.data) setPreview(data.data)
      } catch (err) {
        if (!cancelled) {
          setPreview(prev => ({ ...prev, valid: false, reason: errorMessage(err, 'Could not calculate audience preview') }))
        }
      } finally {
        if (!cancelled) setPreviewLoading(false)
      }
    }, 180)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [requestPayload])

  const switchMode = (nextMode) => {
    setTargetMode(nextMode)
    setConfirming(false)
    // Keep targetMode (WHO) and advisoryType (WHAT) strictly independent.
    if (nextMode === 'location') {
      setCrops([])
      setCropKeys([])
    } else if (nextMode === 'crop') {
      setLocations([])
    }
  }

  const toggle = (list, setList, value) => {
    setConfirming(false)
    setList(list.includes(value) ? list.filter(v => v !== value) : [...list, value])
  }

  const toggleLocation = (loc) => {
    setConfirming(false)
    const matchLoc = l =>
      l.type === loc.type
      && l.key === loc.key
      && (!l.stateKey || !loc.stateKey || l.stateKey === loc.stateKey)
      && (!l.districtKey || !loc.districtKey || l.districtKey === loc.districtKey)
    const exists = locations.some(matchLoc)
    setLocations(exists
      ? locations.filter(l => !matchLoc(l))
      : [...locations, {
          type: loc.type,
          key: loc.key,
          label: loc.label,
          ...(loc.stateKey ? { stateKey: loc.stateKey } : {}),
          ...(loc.districtKey ? { districtKey: loc.districtKey } : {}),
        }])
  }

  const formatTemplateDefaultTitle = (tpl, langCode) => {
    const rawTitle = tpl?.defaultTitle?.[langCode] || tpl?.label || ''
    const cropLbl = crops.length ? crops.map(cropGroupLabel).join(', ') : (cropKeys[0] || 'Crops')
    const locLbl = locations.length ? locations.map(l => l.label).slice(0, 2).join(', ') : (langCode === 'ta' ? 'உங்கள் பகுதி' : 'Target area')
    const seasonLbl = seasons[0] || (langCode === 'ta' ? 'நடப்பு பருவம்' : 'Season')
    return rawTitle
      .replace(/\{crop\}/g, cropLbl)
      .replace(/\{location\}/g, locLbl)
      .replace(/\{season\}/g, seasonLbl)
      .replace(/\{acres\}/g, '2+')
      .slice(0, 80)
  }

  const applyTemplate = (tplId, nextLang = language) => {
    if (messageDirty && message.trim() && !window.confirm('Replace your edited message with this template?')) return
    setConfirming(false)
    setSafetyConfirmed(false)

    if (tplId === 'greeting') {
      setTemplateId('greeting')
      setAdvisoryType('seasonal')
      setLanguage('legacy')
      setMessage(ADVISORY_GREETING)
      setTitle(`${crops.length ? crops.map(cropGroupLabel).join(', ') : 'Crop'} greetings`)
      setMessageDirty(false)
      return
    }

    const tpl = ADVISORY_TEMPLATES.find(t => t.id === tplId)
    if (!tpl) return
    const useLang = nextLang === 'legacy' ? 'ta' : nextLang
    setTemplateId(tpl.id)
    setAdvisoryType(tpl.advisoryType || 'seasonal')
    if (language === 'legacy') setLanguage(useLang)
    setMessage(tpl.languages[useLang] || tpl.languages.en)
    setTitle(formatTemplateDefaultTitle(tpl, useLang))
    setMessageDirty(false)
    if (tpl.suggestedTargetMode === 'location' && !crops.length && !cropKeys.length) {
      setTargetMode('location')
    }
    requestAnimationFrame(() => {
      const el = textRef.current
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
    })
  }

  const switchLanguage = (nextLang) => {
    setLanguage(nextLang)
    setConfirming(false)
    if (templateId && templateId !== 'greeting' && !messageDirty) {
      const tpl = ADVISORY_TEMPLATES.find(t => t.id === templateId)
      if (tpl && tpl.languages[nextLang]) {
        setMessage(tpl.languages[nextLang])
        setTitle(formatTemplateDefaultTitle(tpl, nextLang))
      }
    }
  }

  const insertPlaceholder = (token) => {
    const el = textRef.current
    const start = el?.selectionStart ?? message.length
    const end = el?.selectionEnd ?? message.length
    setMessage(message.slice(0, start) + token + message.slice(end))
    setMessageDirty(true)
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + token.length, start + token.length) })
  }

  const sample = preview.sample || {
    name: 'Murugan',
    phone: '9876543210',
    crop: 'Paddy / Rice',
    profileCrops: ['Paddy / Rice', 'Cotton'],
    village: 'Pollachi',
    district: 'Coimbatore',
    villageKey: 'pollachi',
    districtKey: 'coimbatore',
    season: 'Kharif',
    acreage: 3,
  }
  const activeCategory = inferCategoryFromBroadcast({ advisoryType })
  const isWeatherAlert = ['weather', 'cyclone_alert', 'flood_alert'].includes(advisoryType)
  useEffect(() => {
    if (isWeatherAlert && includeUnknownLocation) setIncludeUnknownLocation(false)
  }, [isWeatherAlert, includeUnknownLocation])
  const requiresSafetyGate = advisoryType === 'outbreak' || CHEMICAL_CONTENT_RE.test(message)
  const useTemplatePreview = resolveAdvisoryRenderMode({
    templateId,
    language: language === 'legacy' ? 'legacy' : language,
    advisoryType,
    message,
  }) === 'template'
  const renderedPreview = !message.trim()
    ? 'Your message will appear here.'
    : useTemplatePreview
      ? renderAdvisoryTemplate(message, sample, {
          language: language === 'legacy' ? undefined : language,
          sourceAgency,
          sourceReference,
        })
      : renderAdvisory(message, sample)

  const canSend = !previewLoading && preview.valid && preview.eligible > 0 && message.trim().length >= 10 && message.length <= MESSAGE_MAX_LENGTH && (!isWeatherAlert || (sourceAgency.trim() && sourceReference.trim()))

  const start = async () => {
    if (!confirming) return setConfirming(true)
    if (requiresSafetyGate && !safetyConfirmed) {
      toast.error('Please confirm the crop/pest & label dosage verification checkbox first.')
      return
    }
    setSending(true)
    try {
      const { data } = await axios.post('/api/advisory/broadcasts', requestPayload)
      onStarted(data.data)
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start the broadcast'))
      setSending(false)
      setConfirming(false)
    }
  }

  const excludedEntries = Object.entries(preview.excluded || {}).filter(([, count]) => count > 0)
  const excludeLabels = {
    unknownLocation: 'unknown location (excluded by default)',
    missingConsent: 'legacy v1 opt-in scope only',
    unsubscribed: 'unsubscribed / STOP',
    locationMismatch: 'other locations',
    cropMismatch: 'other crops',
    seasonMismatch: 'other seasons',
    farmSizeMismatch: 'other farm sizes',
    profileOnlyMismatch: 'no linked user profile',
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="WhatsApp advisory broadcast" onClick={e => e.target === e.currentTarget && !sending && onClose()}>
      <div className="modal modal-xl adv-composer">
        <div className="modal-header">
          <div className="modal-title">📲 WhatsApp Targeted Advisory & Outbreak Alerts</div>
          <button className="modal-close" onClick={onClose} disabled={sending} aria-label="Close">✕</button>
        </div>

        <div className="adv-composer-grid">
          <div className="adv-composer-form">
            <div className="form-group">
              <label className="form-label">1. Targeting mode</label>
              <div className="adv-mode-tabs" role="tablist" aria-label="Targeting mode">
                {TARGET_MODE_OPTIONS.map(opt => (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={targetMode === opt.key}
                    className={`adv-mode-tab${targetMode === opt.key ? ' active' : ''}`}
                    onClick={() => switchMode(opt.key)}
                  >
                    <span>{opt.label}</span>
                    <small>{opt.hint}</small>
                  </button>
                ))}
              </div>
            </div>

            {targetMode !== 'location' && (
              <div className="form-group">
                <label className="form-label">Which crops? {targetMode === 'profile' && <span className="adv-sub">(optional in profile mode)</span>}</label>
                <div className="adv-chips">
                  {ALL_GROUPS.map(g => (
                    <button key={g.key} type="button" className={`adv-chip${crops.includes(g.key) ? ' active' : ''}`}
                      onClick={() => toggle(crops, setCrops, g.key)} disabled={!activeByGroup[g.key]}>
                      {g.label} <span>{activeByGroup[g.key] || 0}</span>
                    </button>
                  ))}
                </div>
                {exactCropChoices.length > 0 && (
                  <div style={{ marginTop: '8px' }}>
                    <div className="adv-sub" style={{ marginBottom: '4px' }}>Exact crops (includes Coconut, Banana, multi-crop profiles):</div>
                    <div className="adv-chips">
                      {exactCropChoices.map(c => (
                        <button
                          key={c.key}
                          type="button"
                          className={`adv-chip${cropKeys.includes(c.key) ? ' active' : ''}`}
                          onClick={() => toggle(cropKeys, setCropKeys, c.key)}
                        >
                          {c.label} <span>{activeByExactCrop[c.key] || 0}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(targetMode === 'location' || targetMode === 'crop_location' || targetMode === 'profile') && (
              <div className="form-group">
                <label className="form-label">
                  Target towns &amp; districts (ஊர்)
                  {targetMode === 'location' && <span className="adv-sub"> — All Crops enabled for outbreak / area alert</span>}
                </label>
                {liveLocations.length > 0 && (
                  <div className="adv-chips" style={{ marginBottom: '6px' }}>
                    {liveLocations.map(loc => {
                      const active = locations.some(l => l.type === loc.type && l.key === loc.key && (!l.stateKey || !loc.stateKey || l.stateKey === loc.stateKey))
                      return (
                        <button key={`${loc.type}:${loc.stateKey || ''}:${loc.key}`} type="button" className={`adv-chip${active ? ' active' : ''}`} onClick={() => toggleLocation(loc)}>
                          {loc.label} ({loc.type === 'district' ? 'District' : 'Town'}) <span>{loc.count}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
                {locations.length > 0 && (
                  <div className="adv-chips" style={{ marginBottom: '6px' }}>
                    {locations.filter(l => !liveLocations.some(x => x.type === l.type && x.key === l.key && (!x.stateKey || !l.stateKey || x.stateKey === l.stateKey))).map(loc => (
                      <button key={`${loc.type}:${loc.stateKey || ''}:${loc.key}`} type="button" className="adv-chip active" onClick={() => toggleLocation(loc)}>
                        {loc.label} ({loc.type}) <span>×</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="adv-loc-cascade" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                  <select
                    className="form-input"
                    style={{ flex: '1 1 180px' }}
                    aria-label="Broadcast target state"
                    value={composerStateKey}
                    onChange={e => { setComposerStateKey(e.target.value); setComposerDistrictKey('') }}
                  >
                    <option value="">All India (36 States / UTs)</option>
                    {composerStates.map(st => <option key={st.stateKey} value={st.stateKey}>{st.label}</option>)}
                  </select>
                  {composerStateKey && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const stObj = composerStates.find(s => s.stateKey === composerStateKey)
                        if (stObj) toggleLocation({ type: 'state', key: stObj.stateKey, label: stObj.label })
                      }}
                    >
                      + Whole State
                    </button>
                  )}
                  <select
                    className="form-input"
                    style={{ flex: '1 1 180px' }}
                    aria-label="Broadcast target district"
                    value={composerDistrictKey}
                    disabled={!composerStateKey}
                    onChange={e => setComposerDistrictKey(e.target.value)}
                  >
                    <option value="">{composerStateKey ? `All Districts (${composerDistricts.length})` : 'Pick State for Districts'}</option>
                    {composerDistricts.map(d => <option key={d.lookupKey} value={d.districtKey}>{d.label}</option>)}
                  </select>
                  {composerDistrictKey && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const dObj = composerDistricts.find(d => d.districtKey === composerDistrictKey)
                        if (dObj) toggleLocation({ type: 'district', key: dObj.districtKey, stateKey: composerStateKey, label: `${dObj.label}, ${composerStates.find(s => s.stateKey === composerStateKey)?.label || ''}`.replace(/, $/, '') })
                      }}
                    >
                      + Whole District
                    </button>
                  )}
                </div>
                <div className="adv-loc-picker">
                  <input
                    className="form-input"
                    type="text"
                    placeholder="Search any State, District or Town across India (e.g. Panruti, Palakkad, Nashik)..."
                    value={locQuery}
                    onChange={e => setLocQuery(e.target.value)}
                  />
                  {quickLocationSuggestions.length > 0 && (
                    <div className="adv-loc-suggest" style={{ maxHeight: '220px', overflowY: 'auto' }}>
                      {quickLocationSuggestions.map(item => (
                        <button
                          key={`${item.type}:${item.stateKey || ''}:${item.lookupKey || item.key}`}
                          type="button"
                          onClick={() => {
                            toggleLocation({
                              type: item.type,
                              key: item.key,
                              label: item.display,
                              stateKey: item.stateKey,
                              districtKey: item.type === 'village' ? item.districtKey : undefined,
                            })
                            setLocQuery('')
                          }}
                        >
                          <span>{item.display} {item.ta ? `(${item.ta})` : ''} · <small>{item.state}</small></span>
                          <span className="adv-sub">{item.type}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {unknownLocCount > 0 && !isWeatherAlert && (
                  <div className="adv-sub" style={{ marginTop: '6px' }}>
                    <label className="adv-toggle-line">
                      <input
                        type="checkbox"
                        checked={includeUnknownLocation}
                        onChange={e => { setIncludeUnknownLocation(e.target.checked); setConfirming(false) }}
                      />
                      <span>Include subscribers with unknown location ({unknownLocCount}) — general announcements only</span>
                    </label>
                    {includeUnknownLocation && (
                      <small style={{ color: '#b45309', display: 'block', marginTop: '4px' }}>
                        {unknownLocCount} eligible subscriber(s) have no confirmed location; use only for general announcements, never geographically restricted alerts.
                      </small>
                    )}
                  </div>
                )}
                {unknownLocCount > 0 && isWeatherAlert && (
                  <div className="adv-sub" style={{ color: '#b45309', marginTop: '6px' }}>
                    {unknownLocCount} subscriber(s) with unconfirmed locations are excluded from geographically restricted weather/cyclone warnings.
                  </div>
                )}
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Season <span className="adv-sub">(none selected = all seasons)</span></label>
              <div className="adv-chips">
                {SEASONS.map(s => (
                  <button key={s} type="button" className={`adv-chip${seasons.includes(s) ? ' active' : ''}`} onClick={() => toggle(seasons, setSeasons, s)}>{s}</button>
                ))}
              </div>
            </div>

            {targetMode === 'profile' && (
              <div className="form-group">
                <label className="form-label">Farmer profile attributes</label>
                <div className="adv-chips">
                  {FARM_SIZE_TIERS.map(tier => (
                    <button key={tier.key} type="button" className={`adv-chip${farmSizes.includes(tier.key) ? ' active' : ''}`} onClick={() => toggle(farmSizes, setFarmSizes, tier.key)}>
                      {tier.label}
                    </button>
                  ))}
                </div>
                <label className="adv-toggle-line">
                  <input
                    type="checkbox"
                    checked={onlyRegisteredFarmers}
                    onChange={e => { setOnlyRegisteredFarmers(e.target.checked); setConfirming(false) }}
                  />
                  <span>Only subscribed farmers with a registered profile account</span>
                </label>
              </div>
            )}

            <div className="form-group">
              <div className="adv-label-row">
                <label className="form-label">2. Templates &amp; language</label>
                <div className="adv-chips">
                  <button type="button" className={`adv-chip${language === 'ta' ? ' active' : ''}`} onClick={() => switchLanguage('ta')}>தமிழ்</button>
                  <button type="button" className={`adv-chip${language === 'en' ? ' active' : ''}`} onClick={() => switchLanguage('en')}>English</button>
                  <button type="button" className={`adv-chip${language === 'legacy' ? ' active' : ''}`} onClick={() => applyTemplate('greeting', 'legacy')}>Greeting</button>
                </div>
              </div>
              <div className="adv-chips" style={{ marginTop: '6px' }}>
                {ADVISORY_TEMPLATES.map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`adv-chip${templateId === tpl.id ? ' active' : ''}`}
                    onClick={() => applyTemplate(tpl.id)}
                  >
                    {language === 'ta' ? tpl.labelTa : tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="adv-title">3. Advisory title <span className="adv-sub">(shown in history and on each farmer)</span></label>
              <input id="adv-title" className="form-input" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Pollachi Coconut outbreak alert" />
            </div>

            <div className="form-group">
              <div className="adv-label-row">
                <label className="form-label" htmlFor="adv-message">Message</label>
                <span className={`adv-sub${message.length > MESSAGE_MAX_LENGTH ? ' adv-over' : ''}`}>{message.length} / {MESSAGE_MAX_LENGTH}</span>
              </div>
              <textarea
                id="adv-message"
                ref={textRef}
                className="form-textarea adv-textarea"
                value={message}
                onChange={e => { setMessage(e.target.value); setMessageDirty(true); setConfirming(false) }}
                placeholder="Write the advisory or pick a template above. Insert {name}, {crop}, {location}, {acres}."
              />
              <div className="adv-chips">
                {PLACEHOLDERS.map(p => <button key={p} type="button" className="adv-chip small" onClick={() => insertPlaceholder(p)}>{p}</button>)}
              </div>
              {isWeatherAlert && (
                <div className="adv-safety-box" style={{ flexDirection: 'column', gap: '8px', background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e3a8a' }}>
                  <strong>Verified Weather / Cyclone Source Required</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', width: '100%' }}>
                    <input
                      className="form-input"
                      placeholder="Source authority (e.g. IMD Chennai)"
                      value={sourceAgency}
                      onChange={e => { setSourceAgency(e.target.value); setConfirming(false) }}
                    />
                    <input
                      className="form-input"
                      placeholder="Official bulletin ref (e.g. IMD-CYC-2026-11)"
                      value={sourceReference}
                      onChange={e => { setSourceReference(e.target.value); setConfirming(false) }}
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', flexWrap: 'wrap' }}>
                    <label htmlFor="adv-valid-until" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Alert valid until (optional):</label>
                    <input
                      id="adv-valid-until"
                      type="datetime-local"
                      className="form-input"
                      style={{ flex: '1 1 200px', maxWidth: '240px' }}
                      value={validUntil}
                      onChange={e => { setValidUntil(e.target.value); setConfirming(false) }}
                    />
                  </div>
                </div>
              )}
              {requiresSafetyGate && (
                <label className="adv-safety-box">
                  <input
                    type="checkbox"
                    checked={safetyConfirmed}
                    onChange={e => setSafetyConfirmed(e.target.checked)}
                  />
                  <span>
                    <ShieldAlert size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }} />
                    I confirm crop &amp; pest identification, registered label dosage, PPE, and pre-harvest interval (PHI) are accurate before sending.
                  </span>
                </label>
              )}
            </div>
          </div>

          <div className="adv-preview">
            <div className="adv-preview-head">
              Preview for {sample.name && sample.name !== 'Farmer Partner' ? sample.name : 'a farmer'}
              {formatSubscriberLocation(sample) ? ` · ${formatSubscriberLocation(sample)}` : ''}
              {sample.phone ? ` · ${sample.phone}` : ''}
            </div>
            <div className="adv-bubble">{renderedPreview}</div>
            <div className="adv-audience">
              <div className="adv-sub" style={{ marginBottom: '4px' }}>
                Category: <strong>{MESSAGE_CATEGORY_LABELS[activeCategory] || activeCategory}</strong> · Mode: <strong>{TARGET_MODE_OPTIONS.find(m => m.key === targetMode)?.label || targetMode}</strong>
                {validUntil ? ` · Expires ${formatDateTime(validUntil)}` : ''}
              </div>
              <strong>{previewLoading ? 'Checking audience…' : `${preview.eligible} farmer${preview.eligible === 1 ? '' : 's'} will receive this`}</strong>
              {!preview.valid && preview.reason && <div className="adv-sub" style={{ color: '#b45309', marginTop: '4px' }}>{preview.reason}</div>}
              {preview.valid && preview.eligible > 0 && (
                <div className="adv-sub">Active consented subscribers only · ~{Math.max(1, Math.ceil((preview.eligible * 6) / 60))} min to send</div>
              )}
              {excludedEntries.length > 0 && (
                <div className="adv-exclude-box">
                  <strong>Excluded ({excludedEntries.reduce((s, [, c]) => s + c, 0)}):</strong>
                  {excludedEntries.map(([k, count]) => (
                    <span key={k}>• {count} {excludeLabels[k] || k}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="adv-modal-footer">
          {confirming && <span className="adv-confirm">Send to {preview.eligible} farmers on WhatsApp? This cannot be undone.</span>}
          <button className="btn btn-secondary" onClick={onClose} disabled={sending}>Cancel</button>
          <button className="btn btn-primary" onClick={start} disabled={!canSend || sending}>
            {sending ? 'Starting…' : confirming ? 'Yes, send now' : `Send to ${preview.eligible}`}
          </button>
        </div>
      </div>
    </div>
  )
}
