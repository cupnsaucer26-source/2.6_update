import { locationSupported } from '../../storefront/location.js'
import VoiceButton from '../../storefront/sections/VoiceButton'
import { useLocationPicker } from './useLocationPicker'
import { formatSuggestionOptionLabel } from '../../storefront/locationSuggestions.js'

/**
 * Reusable Whole-India cascaded location picker (`State -> District -> Village/Town`)
 * with resilient 2-stage GPS auto-populate, non-clobbering in-flight GPS guard,
 * untruncated district search, curated towns + custom hamlet entry,
 * and VoiceAnywhere collision protection (`data-voice="off"` when GPS shares edge).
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
  placeholder = 'Village / town — e.g. Panruti, Pollachi',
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
  defaultStateKey = 'tamil-nadu',
  'data-voice': dataVoiceProp,
}) {
  const picker = useLocationPicker({
    value,
    parts,
    lang,
    defaultStateKey,
    onChange,
    onClearError,
  })

  const allQuickChoices = [...(quickChoices || [])]
  if (
    picker.detectedSuggestion
    && !allQuickChoices.some(
      c =>
        c.source === 'gps'
        || (c.district && picker.detectedSuggestion.district
          && c.district.toLowerCase() === picker.detectedSuggestion.district.toLowerCase()
          && (c.village || '') === (picker.detectedSuggestion.village || ''))
    )
  ) {
    allQuickChoices.push({
      key: 'gps-cached',
      label: picker.detectedSuggestion.locationLabel
        || [picker.detectedSuggestion.village, picker.detectedSuggestion.district].filter(Boolean).join(', '),
      tag: 'GPS',
      village: picker.detectedSuggestion.village || picker.detectedSuggestion.area || '',
      district: picker.detectedSuggestion.district || '',
      districtKey: picker.detectedSuggestion.districtKey || null,
      districtLookupKey: picker.detectedSuggestion.districtLookupKey || null,
      state: picker.detectedSuggestion.state || '',
      stateKey: picker.detectedSuggestion.stateKey || null,
      pincode: picker.detectedSuggestion.pincode || '',
      source: 'gps',
    })
  }

  const pickChoice = choice => {
    const labelText = [choice.village, choice.district].filter(Boolean).join(', ') || choice.label
    onChange?.(labelText, {
      village: choice.village || '',
      district: choice.district || '',
      districtKey: choice.districtKey || null,
      districtLookupKey: choice.districtLookupKey || null,
      state: choice.state || '',
      stateKey: choice.stateKey || null,
      pincode: choice.pincode || '',
      locationLevel: choice.village ? 'settlement' : 'district',
      settlementType: choice.source === 'gps' ? 'gps_area' : (choice.village ? 'curated_town' : null),
      locationSource: choice.source === 'gps' ? 'gps_reverse' : 'manual',
    })
    onClearError?.()
    picker.setOpenSuggestions(false)
    picker.closeDistrictDropdown()
  }

  const activeStateId = id ? `${id}-state` : undefined
  const activeDistrictId = id ? `${id}-district` : undefined
  const districtPlaceholder = picker.activeState
    ? `District in ${picker.activeState.label} (${picker.districtsForState.length})`
    : 'Select District'
  const townPlaceholder = picker.activeDistrict
    ? `Village / Town in ${picker.activeDistrict.label} (or type new)`
    : placeholder

  const renderCascadeControls = () => (
    <div className="sb-loc-cascade" role="group" aria-label="State and District">
      <div className="sb-loc-select-wrap">
        <i className="fa-solid fa-globe sb-loc-cascade-icon" aria-hidden="true"></i>
        <select
          id={activeStateId}
          aria-label="State or Union Territory"
          className="sb-loc-select"
          value={picker.activeStateKey}
          disabled={disabled}
          onChange={e => picker.handleStateChange(e.target.value)}
        >
          {picker.allStates.map(st => (
            <option key={st.stateKey} value={st.stateKey}>
              {lang === 'ta' && st.ta ? `${st.ta} · ${st.label}` : st.label}
            </option>
          ))}
        </select>
        <i className="fa-solid fa-chevron-down sb-loc-select-chevron" aria-hidden="true"></i>
      </div>

      <div className="sb-loc-district-wrap" ref={picker.districtBoxRef}>
        <i className="fa-solid fa-map sb-loc-cascade-icon" aria-hidden="true"></i>
        <input
          id={activeDistrictId}
          type="text"
          role="combobox"
          autoComplete="off"
          data-voice="off"
          aria-label="District"
          aria-expanded={picker.openDistrictList}
          aria-autocomplete="list"
          className="sb-loc-district-input"
          placeholder={districtPlaceholder}
          value={picker.districtDisplayValue}
          disabled={disabled}
          onFocus={() => picker.setOpenDistrictList(true)}
          onClick={() => picker.setOpenDistrictList(true)}
          onChange={e => picker.handleDistrictInput(e.target.value)}
        />
        {picker.activeDistrict && !disabled ? (
          <button
            type="button"
            className="sb-loc-clear-btn"
            onClick={picker.clearDistrict}
            aria-label="Clear selected district"
            title="Clear district"
          >
            &times;
          </button>
        ) : (
          <button
            type="button"
            className="sb-loc-drop-btn"
            disabled={disabled}
            onClick={() => picker.setOpenDistrictList(prev => !prev)}
            aria-label="Show all districts"
          >
            <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
          </button>
        )}

        {picker.openDistrictList && (
          <ul className="newsletter-suggest-list sb-loc-district-list" role="listbox" aria-label="District list">
            {picker.filteredDistricts.length > 0 ? (
              picker.filteredDistricts.map(dist => {
                const isSelected = picker.activeDistrict?.districtKey === dist.districtKey
                return (
                  <li key={dist.lookupKey || dist.districtKey} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      className={['newsletter-suggest-item', isSelected && 'is-selected'].filter(Boolean).join(' ')}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => picker.selectDistrict(dist)}
                    >
                      <span className="newsletter-suggest-name">
                        {lang === 'ta' && dist.ta ? `${dist.ta} · ${dist.label}` : dist.label}
                      </span>
                      <span className="newsletter-suggest-state">{isSelected ? 'Selected' : (picker.activeState?.label || '')}</span>
                    </button>
                  </li>
                )
              })
            ) : (
              <li className="sb-loc-empty-row">
                No district matching query in {picker.activeState?.label || 'India'}
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  )

  const renderSuggestionsDropdown = () => {
    if (!picker.openSuggestions) return null
    if (!picker.customVillageLabel && picker.suggestions.length === 0) return null
    return (
      <ul className="newsletter-suggest-list" role="listbox" aria-label="Village and town suggestions">
        {picker.customVillageLabel && (
          <li key="custom-village-option" role="option">
            <button
              type="button"
              className="newsletter-suggest-item sb-loc-custom-item"
              onMouseDown={e => e.preventDefault()}
              onClick={() => picker.selectCustomVillage(picker.customVillageLabel)}
            >
              <span className="newsletter-suggest-name">
                <i className="fa-solid fa-plus" aria-hidden="true"></i> Use &ldquo;{picker.customVillageLabel}&rdquo;
              </span>
              <span className="newsletter-suggest-state">{picker.activeDistrict?.label || 'Custom town'}</span>
            </button>
          </li>
        )}
        {picker.suggestions.map(item => (
          <li key={item.lookupKey ? `${item.lookupKey}:${item.key}` : item.key} role="option">
            <button
              type="button"
              className="newsletter-suggest-item"
              onMouseDown={e => e.preventDefault()}
              onClick={() => picker.selectSuggestion(item)}
            >
              <span className="newsletter-suggest-name">{formatSuggestionOptionLabel(item, lang)}</span>
              <span className="newsletter-suggest-state">
                {item.type === 'district'
                  ? `District · ${item.state || ''}`
                  : (item.district || '')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    )
  }

  const renderGpsFeedback = () => (
    <>
      {picker.pendingGpsSuggestion && (
        <div className="sb-loc-gps-pending" role="status">
          <i className="fa-solid fa-location-crosshairs" aria-hidden="true"></i>
          <span>
            GPS detected <strong>{picker.pendingGpsSuggestion.locationLabel || picker.pendingGpsSuggestion.state}</strong>
          </span>
          <button type="button" className="sb-loc-gps-apply" onClick={picker.acceptPendingGps}>
            Apply GPS
          </button>
          <button type="button" className="sb-loc-gps-dismiss" onClick={picker.dismissPendingGps} aria-label="Dismiss GPS suggestion">
            &times;
          </button>
        </div>
      )}
      {picker.gpsError && (
        <p className="sb-loc-gps-warn" role="status">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
          <span>{picker.gpsError}</span>
        </p>
      )}
    </>
  )

  if (variant === 'newsletter') {
    const resolvedDistText = picker.activeDistrict
      ? `${picker.activeDistrict.label}, ${picker.activeState?.label || ''}`
      : (picker.villageInputValue.trim() ? 'Select District above so alerts match your exact area.' : '')

    return (
      <div className={['sb-loc-newsletter-shell', className].filter(Boolean).join(' ')} ref={picker.containerRef}>
        {renderCascadeControls()}
        <div className="newsletter-location-box">
          <span className="newsletter-loc-lead" aria-hidden="true">
            <i className="fa-solid fa-location-dot"></i>
          </span>
          <input
            type="text"
            id={id}
            name={name}
            data-voice={dataVoiceProp || 'off'}
            role="combobox"
            autoComplete="off"
            placeholder={townPlaceholder}
            aria-label={label || 'Your village / town'}
            aria-expanded={picker.openSuggestions}
            aria-autocomplete="list"
            aria-invalid={invalid ? 'true' : undefined}
            aria-describedby={describedBy}
            value={picker.villageInputValue}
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
          {renderSuggestionsDropdown()}
        </div>
        {renderGpsFeedback()}
        {!picker.gpsError && !picker.pendingGpsSuggestion && resolvedDistText && (
          <p className={`sb-loc-meta-hint ${picker.activeDistrict ? 'is-ok' : 'is-warn'}`}>
            <i className={`fa-solid ${picker.activeDistrict ? 'fa-circle-check' : 'fa-circle-info'}`} aria-hidden="true"></i>
            <span>
              {picker.activeDistrict
                ? (picker.villageInputValue.trim()
                  ? `${picker.villageInputValue.trim()}, ${resolvedDistText}`
                  : `District alerts active: ${resolvedDistText}`)
                : resolvedDistText}
            </span>
          </p>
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

      {renderCascadeControls()}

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
          placeholder={townPlaceholder}
          value={picker.villageInputValue}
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

        {renderSuggestionsDropdown()}
      </div>

      {renderGpsFeedback()}

      {showResolvedBadge && !picker.gpsError && !picker.pendingGpsSuggestion && (picker.activeDistrict || picker.resolution) && (
        <p className={`sb-loc-status ${(picker.activeDistrict || picker.resolution?.districtKey) ? 'is-ok' : 'is-warn'}`}>
          <i className={`fa-solid ${(picker.activeDistrict || picker.resolution?.districtKey) ? 'fa-circle-check' : 'fa-circle-info'}`} aria-hidden="true"></i>
          <span>
            {(picker.activeDistrict || picker.resolution?.districtKey)
              ? `Area matched: ${[picker.villageInputValue.trim() || picker.resolution?.village, picker.activeDistrict?.label || picker.resolution?.district, picker.activeState?.label || picker.resolution?.state].filter(Boolean).join(', ')}`
              : 'Pick a District or suggestion so regional alerts match accurately.'}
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
  stateValue = '',
  lang = 'en',
  disabled = false,
  onPopulate,
  detectedSourceNotice = false,
}) {
  const picker = useLocationPicker({
    value: villageValue,
    parts: { village: villageValue, district: districtValue, state: stateValue },
    lang,
    onChange: (_val, nextParts) => onPopulate?.(nextParts),
  })

  if (!locationSupported && !picker.detectedSuggestion && !picker.gpsError) return null

  return (
    <div className="sb-farm-loc-assist">
      <div className="sb-farm-loc-assist-row">
        {locationSupported && (
          <button
            type="button"
            className="sb-loc-chip sb-loc-chip--gps"
            disabled={disabled || picker.gpsBusy}
            onClick={() => picker.triggerGps()}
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
              districtKey: picker.detectedSuggestion.districtKey || null,
              districtLookupKey: picker.detectedSuggestion.districtLookupKey || null,
              state: picker.detectedSuggestion.state || '',
              stateKey: picker.detectedSuggestion.stateKey || null,
              pincode: picker.detectedSuggestion.pincode || '',
              locationSource: 'gps_reverse',
            })}
          >
            <i className="fa-solid fa-location-dot" aria-hidden="true"></i>
            <span>{`Use detected: ${picker.detectedSuggestion.locationLabel}`}</span>
          </button>
        )}
      </div>
      {picker.gpsError && (
        <p className="sb-loc-gps-warn" role="status">
          <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
          <span>{picker.gpsError}</span>
        </p>
      )}
      {detectedSourceNotice && (
        <p className="auth-help">Suggested from your GPS — please confirm or edit your farm village before saving.</p>
      )}
      {villageValue && !districtValue && (
        <p className="auth-help">Tip: add or pick your district below so local weather and disease alerts reach you.</p>
      )}
    </div>
  )
}
