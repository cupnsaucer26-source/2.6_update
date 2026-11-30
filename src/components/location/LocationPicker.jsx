import { locationSupported } from '../../storefront/location'
import VoiceButton from '../../storefront/sections/VoiceButton'
import { useLocationPicker } from './useLocationPicker'
import { formatSuggestionOptionLabel } from '../../storefront/locationSuggestions'

/**
 * Reusable single-field location picker with 1-tap GPS auto-populate,
 * curated village/district searchable dropdown, quick saved/detected chips,
 * and strict VoiceAnywhere collision prevention (`data-voice="off"` when GPS
 * sits on the right edge, or separate GPS pill when VoiceButton stays inline).
 */
export default function LocationPicker({
  id,
  name = 'location',
  label,
  value = '',
  parts = {},
  onChange,
  onClearError,
  lang = 'en',
  placeholder = 'Village / town — e.g. Pollachi, Coimbatore',
  disabled = false,
  required = false,
  invalid = false,
  describedBy,
  quickChoices = [],
  enableGps = true,
  keepVoice = false,
  variant = 'modal', // 'newsletter' | 'modal'
  showResolvedBadge = true,
  className = '',
}) {
  const picker = useLocationPicker({ value, parts, lang, onChange, onClearError })

  const allQuickChoices = [...(quickChoices || [])]
  if (
    picker.detectedSuggestion &&
    !allQuickChoices.some(
      c =>
        c.source === 'gps' ||
        (c.district && picker.detectedSuggestion.district && c.district.toLowerCase() === picker.detectedSuggestion.district.toLowerCase() && (c.village || '') === (picker.detectedSuggestion.village || ''))
    )
  ) {
    allQuickChoices.push({
      key: 'gps-cached',
      label: picker.detectedSuggestion.locationLabel || [picker.detectedSuggestion.village, picker.detectedSuggestion.district].filter(Boolean).join(', '),
      tag: 'GPS',
      village: picker.detectedSuggestion.village || picker.detectedSuggestion.area || '',
      district: picker.detectedSuggestion.district || '',
      state: picker.detectedSuggestion.state || '',
      pincode: picker.detectedSuggestion.pincode || '',
      source: 'gps',
    })
  }

  const pickChoice = choice => {
    const labelText = [choice.village, choice.district].filter(Boolean).join(', ') || choice.label
    onChange?.(labelText, {
      village: choice.village || '',
      district: choice.district || '',
      state: choice.state || '',
      pincode: choice.pincode || '',
      locationSource: choice.source === 'gps' ? 'gps_nominatim' : 'manual',
    })
    onClearError?.()
    picker.setOpenSuggestions(false)
  }

  if (variant === 'newsletter') {
    return (
      <div className={['newsletter-location-box', className].filter(Boolean).join(' ')} ref={picker.containerRef}>
        <span className="newsletter-loc-lead" aria-hidden="true">
          <i className="fa-solid fa-location-dot"></i>
        </span>
        <input
          type="text"
          id={id}
          name={name}
          data-voice="off"
          role="combobox"
          autoComplete="off"
          placeholder={placeholder}
          aria-label={label || 'Your village / town'}
          aria-expanded={picker.openSuggestions}
          aria-autocomplete="list"
          aria-invalid={invalid ? 'true' : undefined}
          aria-describedby={describedBy}
          value={value}
          disabled={disabled}
          onFocus={() => picker.setOpenSuggestions(true)}
          onClick={() => picker.setOpenSuggestions(true)}
          onChange={e => picker.handleTextChange(e.target.value)}
        />
        {enableGps && locationSupported && (
            <button
              type="button"
              className="newsletter-gps-btn"
              onClick={picker.triggerGps}
              disabled={disabled || picker.gpsBusy}
              title="Use current GPS location"
              aria-label="Use current GPS location"
            >
              <i className={`fa-solid ${picker.gpsBusy ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`} aria-hidden="true"></i>
            </button>
        )}
        {picker.openSuggestions && picker.suggestions.length > 0 && (
          <ul className="newsletter-suggest-list" role="listbox" aria-label="Village and district suggestions">
            {picker.suggestions.map(item => (
              <li key={item.key} role="option">
                <button
                  type="button"
                  className="newsletter-suggest-item"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => picker.selectSuggestion(item)}
                >
                  <span className="newsletter-suggest-name">{formatSuggestionOptionLabel(item, lang)}</span>
                  <span className="newsletter-suggest-state">{item.type === 'district' ? 'District' : item.district}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <div className={['sb-loc-picker', className].filter(Boolean).join(' ')} ref={picker.containerRef}>
      {(allQuickChoices.length > 0 || (enableGps && keepVoice && locationSupported)) && (
        <div className="sb-loc-chips" role="group" aria-label="Quick location options">
          {enableGps && keepVoice && locationSupported && (
            <button
              type="button"
              className="sb-loc-chip sb-loc-chip--gps"
              disabled={disabled || picker.gpsBusy}
              onClick={picker.triggerGps}
            >
              <i className={`fa-solid ${picker.gpsBusy ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`} aria-hidden="true"></i>
              <span>{picker.gpsBusy ? 'Detecting GPS...' : 'Use GPS location'}</span>
            </button>
          )}
          {allQuickChoices.map(choice => (
            <button
              key={choice.key}
              type="button"
              className="sb-loc-chip"
              disabled={disabled}
              onClick={() => pickChoice(choice)}
            >
              <i className={`fa-solid ${choice.source === 'gps' ? 'fa-location-crosshairs' : 'fa-location-dot'}`} aria-hidden="true"></i>
              <span>{choice.label}</span>
              {choice.tag && <small className="sb-loc-chip-tag">{choice.tag}</small>}
            </button>
          ))}
        </div>
      )}

      <div className={keepVoice ? 'sb-voice-wrap has-voice sb-loc-input-wrap' : 'sb-loc-input-wrap'}>
        <input
          type="text"
          id={id}
          name={name}
          data-voice={keepVoice ? undefined : 'off'}
          role="combobox"
          autoComplete="off"
          aria-required={required ? 'true' : undefined}
          aria-expanded={picker.openSuggestions}
          aria-autocomplete="list"
          aria-invalid={invalid ? 'true' : undefined}
          aria-describedby={describedBy}
          className={['auth-input', !keepVoice && 'sb-loc-input', invalid && 'sb-input-invalid'].filter(Boolean).join(' ')}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onFocus={() => picker.setOpenSuggestions(true)}
          onClick={() => picker.setOpenSuggestions(true)}
          onChange={e => picker.handleTextChange(e.target.value)}
        />
        <i className="fa-solid fa-location-dot auth-control-icon" aria-hidden="true"></i>
        {keepVoice ? (
          <VoiceButton htmlFor={id} mode="latin" disabled={disabled} />
        ) : (
          enableGps && locationSupported && (
            <button
              type="button"
              className="newsletter-gps-btn sb-loc-gps-btn"
              onClick={picker.triggerGps}
              disabled={disabled || picker.gpsBusy}
              title="Use current GPS location"
              aria-label="Use current GPS location"
            >
              <i className={`fa-solid ${picker.gpsBusy ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`} aria-hidden="true"></i>
            </button>
          )
        )}

        {picker.openSuggestions && picker.suggestions.length > 0 && (
          <ul className="newsletter-suggest-list" role="listbox" aria-label="Village and district suggestions">
            {picker.suggestions.map(item => (
              <li key={item.key} role="option">
                <button
                  type="button"
                  className="newsletter-suggest-item"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => picker.selectSuggestion(item)}
                >
                  <span className="newsletter-suggest-name">{formatSuggestionOptionLabel(item, lang)}</span>
                  <span className="newsletter-suggest-state">{item.type === 'district' ? 'District' : item.district}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {showResolvedBadge && picker.resolution && (
        <p className={`sb-loc-status ${picker.resolution.districtKey ? 'is-ok' : 'is-warn'}`}>
          <i className={`fa-solid ${picker.resolution.districtKey ? 'fa-circle-check' : 'fa-circle-info'}`} aria-hidden="true"></i>
          <span>
            {picker.resolution.districtKey
              ? `Area matched: ${[picker.resolution.village, picker.resolution.district, picker.resolution.state].filter(Boolean).join(', ')}`
              : 'Pick a suggestion or select district so regional alerts match accurately.'}
          </span>
        </p>
      )}
    </div>
  )
}

/**
 * Compact 1-tap GPS + detected-area helper bar for multi-field forms
 * (Registration Step 3 & Edit Profile) that render separate Village / District / State inputs.
 */
export function FarmLocationAssist({
  villageValue = '',
  districtValue = '',
  lang = 'en',
  disabled = false,
  onPopulate,
  detectedSourceNotice = false,
}) {
  const picker = useLocationPicker({
    value: villageValue,
    lang,
    onChange: (_val, nextParts) => onPopulate?.(nextParts),
  })

  if (!locationSupported && !picker.detectedSuggestion) return null

  return (
    <div className="sb-farm-loc-assist">
      <div className="sb-farm-loc-assist-row">
        {locationSupported && (
          <button
            type="button"
            className="sb-loc-chip sb-loc-chip--gps"
            disabled={disabled || picker.gpsBusy}
            onClick={async () => {
              const res = await picker.triggerGps()
              if (res) {
                onPopulate?.({
                  village: res.village || res.area || '',
                  district: res.district || '',
                  state: res.state || '',
                  pincode: res.pincode || '',
                  locationSource: 'gps_nominatim',
                })
              }
            }}
          >
            <i className={`fa-solid ${picker.gpsBusy ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'}`} aria-hidden="true"></i>
            <span>{picker.gpsBusy ? 'Finding GPS...' : 'Auto-fill from GPS'}</span>
          </button>
        )}
        {picker.detectedSuggestion && (
          <button
            type="button"
            className="sb-loc-chip"
            disabled={disabled}
            onClick={() => onPopulate?.({
              village: picker.detectedSuggestion.village || picker.detectedSuggestion.area || '',
              district: picker.detectedSuggestion.district || '',
              state: picker.detectedSuggestion.state || '',
              pincode: picker.detectedSuggestion.pincode || '',
              locationSource: 'gps_nominatim',
            })}
          >
            <i className="fa-solid fa-location-dot" aria-hidden="true"></i>
            <span>{`Use detected: ${picker.detectedSuggestion.locationLabel}`}</span>
          </button>
        )}
      </div>
      {detectedSourceNotice && (
        <p className="auth-help">Suggested from your GPS — please confirm or edit your farm village before saving.</p>
      )}
      {villageValue && !districtValue && (
        <p className="auth-help">Tip: add or pick your district below so local weather and disease alerts reach you.</p>
      )}
    </div>
  )
}
