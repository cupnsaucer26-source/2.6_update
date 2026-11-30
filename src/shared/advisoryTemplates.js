/**
 * Curated advisory templates and language-aware WhatsApp message rendering
 * for Sathyam Agro Mart.
 *
 * Kept separate from legacy ADVISOR_GREETING / renderAdvisory() so existing
 * greeting contracts and assertions stay unchanged while supporting clean
 * Tamil-only, English-only, and location/outbreak/profile advisories.
 */

import { formatMatchedLocationLabel, formatSubscriberLocation, resolveSubscriberLocation } from './advisoryGeo.js'

export const OPT_OUT_FOOTER = 'Reply STOP anytime to stop receiving advisories.'

export const ADVISORY_TYPES = ['seasonal', 'outbreak', 'weather', 'cyclone_alert', 'flood_alert', 'general_area_alert', 'farm_profile', 'custom']

export const CONSENT_CATEGORIES = ['weekly_crop', 'pest_disease', 'weather', 'farm_profile']

export const CROP_TA_LABELS = {
  paddy: 'நெல்',
  rice: 'நெல்',
  cotton: 'பருத்தி',
  sugarcane: 'கரும்பு',
  tomato: 'தக்காளி',
  wheat: 'கோதுமை',
  maize: 'மக்காச்சோளம்',
  corn: 'மக்காச்சோளம்',
  banana: 'வாழை',
  coconut: 'தென்னை',
  arecanut: 'பாக்கு',
  tapioca: 'மரவள்ளி',
  tubers: 'கிழங்கு வகைகள்',
  potato: 'உருளைக்கிழங்கு',
  chilli: 'மிளகாய்',
  brinjal: 'கத்திரிக்காய்',
  vegetables: 'காய்கறிகள்',
  horticulture: 'தோட்டக்கலை பயிர்கள்',
  citrus: 'எலுமிச்சை / சிட்ரஸ்',
  grapes: 'திராட்சை',
  groundnut: 'நிலக்கடலை',
  turmeric: 'மஞ்சள்',
  onion: 'வெங்காயம்',
  pulses: 'பருப்பு வகைகள்',
  spices: 'மசாலா பயிர்கள்',
  flowers: 'மலர் பயிர்கள்',
  plantation: 'தோட்டப் பயிர்கள்',
  millets: 'சிறுதானியங்கள்',
  millet: 'சிறுதானியங்கள்',
  sunflower: 'சூரியகாந்தி',
  sesame: 'எள்',
  cardamom: 'ஏலக்காய்',
  pepper: 'மிளகு',
  tea: 'தேயிலை',
  coffee: 'காபி',
  mango: 'மா',
  okra: 'வெண்டைக்காய்',
  ginger: 'இஞ்சி',
  mixed: 'கலப்புப் பயிர்கள்',
}

export const ADVISORY_TEMPLATES = [
  {
    id: 'weekly_crop',
    label: 'Weekly Crop Schedule',
    labelTa: 'வாராந்திர பயிர் ஆலோசனை',
    advisoryType: 'seasonal',
    category: 'weekly_crop',
    suggestedTargetMode: 'crop',
    requiresPesticideReview: false,
    defaultTitle: {
      en: 'Weekly {crop} crop schedule — {season}',
      ta: '{crop} வாராந்திர பயிர் ஆலோசனை — {season}',
    },
    languages: {
      en: [
        'Hello {name},',
        '',
        'Your {season} advisory for {crop} in {location}:',
        '• Inspect leaves, stems, and root zone early morning for early pest or disease signs.',
        '• Maintain balanced soil moisture before applying any foliar spray.',
        '• Keep spraying equipment calibrated and follow approved label dosage & safety interval.',
        '',
        'Sathyam Agro Mart — Farmer Advisory (+91 87786 13372)',
      ].join('\n'),
      ta: [
        'வணக்கம் {name},',
        '',
        '{location} பகுதியில் {crop} ({season} பருவம்) பயிருக்கான வாராந்திர ஆலோசனை:',
        '• அதிகாலையில் இலை, தண்டு மற்றும் வேர் பகுதிகளில் ஆரம்பகால நோய் அல்லது பூச்சி அறிகுறிகள் உள்ளதா எனப் பார்க்கவும்.',
        '• தெளிப்பு மருந்து பயன்படுத்துவதற்கு முன் வயலில் சீரான ஈரப்பதம் இருப்பதை உறுதி செய்யவும்.',
        '• பரிந்துரைக்கப்பட்ட அளவு மற்றும் அறுவடை பாதுகாப்பு இடைவெளியைத் தவறாமல் பின்பற்றவும்.',
        '',
        'சத்தியம் அக்ரோ மார்ட் — விவசாய ஆலோசனை (+91 87786 13372)',
      ].join('\n'),
    },
  },
  {
    id: 'outbreak_alert',
    label: 'Disease / Pest Outbreak Alert (Village / District)',
    labelTa: 'ஊர் நோய் & பூச்சி எச்சரிக்கை',
    advisoryType: 'outbreak',
    category: 'pest_disease',
    suggestedTargetMode: 'location',
    requiresPesticideReview: true,
    defaultTitle: {
      en: '{location} — Pest & Disease Outbreak Alert',
      ta: '{location} — நோய் & பூச்சி பரவல் எச்சரிக்கை',
    },
    languages: {
      en: [
        'Agriculture Alert — {location}',
        '',
        'Hello {name}, recent field reports around {location} show rising risk of [ENTER DISEASE / PEST NAME] in {crop}.',
        'Please inspect your {acres}-acre field within the next 24 hours.',
        'Important: Confirm symptoms with our agronomist before spraying; verify label dose, PPE, and pre-harvest interval.',
        '',
        'Call/WhatsApp +91 87786 13372 for field verification — Sathyam Agro Mart.',
      ].join('\n'),
      ta: [
        'வேளாண் எச்சரிக்கை — {location}',
        '',
        'வணக்கம் {name}, {location} மற்றும் சுற்றியுள்ள பகுதிகளில் {crop} பயிரில் [நோய் / பூச்சி பெயரை உள்ளிடவும்] தாக்குதல் அபாயம் பதிவாகியுள்ளது.',
        'உங்கள் {acres} ஏக்கர் வயலில் அடுத்த 24 மணி நேரத்தில் இலை மற்றும் தண்டு அறிகுறிகளைச் சரிபார்க்கவும்.',
        'முக்கியம்: அறிகுறியை உறுதிப்படுத்திய பிறகே மருந்து தெளிக்கவும்; சரியான அளவு மற்றும் பாதுகாப்பு விதிகளைப் பின்பற்றவும்.',
        '',
        'ஆலோசனைக்கு +91 87786 13372 — சத்தியம் அக்ரோ மார்ட்.',
      ].join('\n'),
    },
  },
  {
    id: 'weather_alert',
    label: 'Weather & Rain Alert',
    labelTa: 'வானிலை & மழை எச்சரிக்கை',
    advisoryType: 'weather',
    category: 'weather',
    suggestedTargetMode: 'location',
    requiresVerifiedWeatherSource: true,
    defaultTitle: {
      en: '{location} Weather & Field Protection Alert',
      ta: '{location} வானிலை & வயல் பாதுகாப்பு எச்சரிக்கை',
    },
    languages: {
      en: [
        'Weather Alert — {location}',
        '',
        'Hello {name}, heavy rain / strong winds are forecast around {location} ({sourceAgency}: {sourceReference}).',
        '• Clear field drainage channels and pause spraying before rain.',
        '• Move harvested {crops} produce to a dry covered shelter and secure farm sheds.',
        '',
        'Sathyam Agro Mart — Farmer Advisory (+91 87786 13372)',
      ].join('\n'),
      ta: [
        'வானிலை எச்சரிக்கை — {location}',
        '',
        'வணக்கம் {name}, {location} பகுதியில் கனமழை / பலத்த காற்று ஏற்பட வாய்ப்புள்ளது ({sourceAgency}: {sourceReference}).',
        '• வயல் நீர் வடிகால் வாய்க்கால்களைச் சுத்தம் செய்யவும்; மழைக்கு முன் இலை தெளிப்பைத் தவிர்க்கவும்.',
        '• அறுவடை செய்த {crops} விளைபொருட்களைப் பாதுகாப்பான உலர் இடத்தில் வைக்கவும்.',
        '',
        'சத்தியம் அக்ரோ மார்ட் — விவசாய ஆலோசனை (+91 87786 13372)',
      ].join('\n'),
    },
  },
  {
    id: 'cyclone_alert',
    label: 'Cyclone & Storm Warning',
    labelTa: 'புயல் & கனமழை அவசர எச்சரிக்கை',
    advisoryType: 'cyclone_alert',
    category: 'weather',
    suggestedTargetMode: 'location',
    requiresVerifiedWeatherSource: true,
    defaultTitle: {
      en: 'URGENT: {location} Cyclone & Storm Preparedness',
      ta: 'அவசரம்: {location} புயல் & கனமழை முன்னெச்சரிக்கை',
    },
    languages: {
      en: [
        'CYCLONE / STORM WARNING — {location}',
        'Official Ref: {sourceAgency} ({sourceReference})',
        '',
        'Hello {name}, severe weather / cyclone conditions may impact {location}. Protect your {acres}-acre {crops} farm:',
        '• Complete urgent harvesting where mature and move produce safely indoors.',
        '• Unplug field motors/pumps safely, stake banana/young trees, and open all flood-drainage bunds.',
        '• Keep fertilizers & inputs dry off the ground and follow local district disaster updates.',
        '',
        'Emergency Agri Help: +91 87786 13372 — Sathyam Agro Mart.',
      ].join('\n'),
      ta: [
        'புயல் / கனமழை அவசர எச்சரிக்கை — {location}',
        'அதிகாரப்பூர்வ அறிவிப்பு: {sourceAgency} ({sourceReference})',
        '',
        'வணக்கம் {name}, {location} பகுதியில் புயல் மற்றும் பலத்த மழை அபாயம் உள்ளது. உங்கள் {acres} ஏக்கர் {crops} சாகுபடியைப் பாதுகாக்கவும்:',
        '• அறுவடைக்குத் தயாரான விளைபொருட்களைப் பாதுகாப்பான இடத்தில் சேமிக்கவும்.',
        '• வயல் மோட்டார் இணைப்புகளைப் பாதுகாப்பாக அணைக்கவும்; வாழை/இளம் பயிர்களுக்கு முட்டுக்கொடுத்து நீர் வடிகால் வழிகளைத் திறந்து விடவும்.',
        '• உரம் மற்றும் மருந்துகளை ஈரம் படாத உயரமான இடத்தில் வைக்கவும்; மாவட்ட பேரிடர் வழிகாட்டுதலைப் பின்பற்றவும்.',
        '',
        'அவசர விவசாய உதவி: +91 87786 13372 — சத்தியம் அக்ரோ மார்ட்.',
      ].join('\n'),
    },
  },
  {
    id: 'farm_profile',
    label: 'Farm-Size & Profile Care',
    labelTa: 'நில அளவு & ப்ரொஃபைல் ஆலோசனை',
    advisoryType: 'farm_profile',
    category: 'farm_profile',
    suggestedTargetMode: 'profile',
    requiresPesticideReview: false,
    defaultTitle: {
      en: 'Tailored {crop} care plan ({acres} acres)',
      ta: '{crop} ({acres} ஏக்கர்) சிறப்பு பராமரிப்பு திட்டம்',
    },
    languages: {
      en: [
        'Hello {name},',
        '',
        'Based on your {acres}-acre {crop} profile in {location} ({season} season):',
        '• Plan basal nutrient support and root health inputs scaled accurately for {acres} acres.',
        '• Message our plant doctor anytime for soil-test & stage-wise guidance.',
        '',
        'Sathyam Agro Mart — Farmer Support (+91 87786 13372)',
      ].join('\n'),
      ta: [
        'வணக்கம் {name},',
        '',
        '{location} பகுதியில் உங்கள் {acres} ஏக்கர் {crop} ({season} பருவம்) வயல் விவரத்திற்கேற்ற சிறப்பு ஆலோசனை:',
        '• {acres} ஏக்கர் பரப்பளவிற்கு ஏற்றவாறு மண் வளம் மற்றும் வேர் ஊட்ட மேலாண்மையைத் திட்டமிடுங்கள்.',
        '• மண் பரிசோதனை மற்றும் பயிர் நிலைக்கேற்ற ஆலோசனைக்கு எங்கள் வேளாண் நிபுணரைத் தொடர்புகொள்ளுங்கள்.',
        '',
        'சத்தியம் அக்ரோ மார்ட் (+91 87786 13372)',
      ].join('\n'),
    },
  },
  {
    id: 'field_followup',
    label: 'Field Check-in & Observation',
    labelTa: 'வயல் ஆய்வு & தொடர்பு',
    advisoryType: 'seasonal',
    category: 'weekly_crop',
    suggestedTargetMode: 'crop_location',
    requiresPesticideReview: false,
    defaultTitle: {
      en: 'Field check-in for {crop} in {location}',
      ta: '{location} {crop} வயல் ஆய்வு தொடர்பு',
    },
    languages: {
      en: [
        'Hello {name},',
        '',
        'We recently sent an advisory for {crop} growers in {location}.',
        'Have you noticed any pest, yellowing, or wilt symptoms on your farm?',
        'Reply here or call +91 87786 13372 to share a photo with our plant doctor.',
        '',
        'Sathyam Agro Mart — Agronomist Team',
      ].join('\n'),
      ta: [
        'வணக்கம் {name},',
        '',
        '{location} பகுதியில் {crop} விவசாயிகளுக்காகச் சமீபத்தில் ஆலோசனை அனுப்பியிருந்தோம்.',
        'உங்கள் வயலில் இலை மஞ்சள், பூச்சி அல்லது வாடல் அறிகுறிகள் ஏதேனும் தென்படுகின்றனவா?',
        'புகைப்படத்துடன் எங்கள் வேளாண் நிபுணரிடம் ஆலோசிக்க +91 87786 13372 எண்ணில் தொடர்புகொள்ளுங்கள்.',
        '',
        'சத்தியம் அக்ரோ மார்ட் — வேளாண் நிபுணர் குழு',
      ].join('\n'),
    },
  },
]

function firstNameOf(sub) {
  const raw = String(sub?.name || '').trim()
  if (!raw || /^farmer(\s+partner)?$/i.test(raw)) return ''
  return raw.split(/\s+/)[0]
}

function cleanSingleCrop(token, language = 'en') {
  const raw = String(token || '').replace(/\s*Farmer$/i, '').trim()
  if (!raw || /^mixed\s*\/\s*other/i.test(raw) || /^all crops$/i.test(raw)) {
    return ''
  }
  if (language === 'ta') {
    const cleanLower = raw.toLowerCase()
    // Exact key / token match first so "Paddy / Rice" matches நெல் without fragmenting.
    for (const part of [cleanLower, ...cleanLower.split(/\s*\/\s*/)]) {
      const trimmed = part.trim()
      if (CROP_TA_LABELS[trimmed]) return CROP_TA_LABELS[trimmed]
    }
    for (const [k, label] of Object.entries(CROP_TA_LABELS)) {
      if (new RegExp(`(^|\\b)${k}(\\b|$)`, 'i').test(cleanLower)) return label
    }
    // Never inject unsupported English words into Tamil prose.
    return /^[\u0B80-\u0BFF\s/()-]+$/.test(raw) ? raw : ''
  }
  return raw
}

function cleanCropLabel(cropOrSub, language = 'en') {
  const rawList = typeof cropOrSub === 'object' && cropOrSub !== null
    ? [
        ...(Array.isArray(cropOrSub.profileCrops) ? cropOrSub.profileCrops : []),
        ...String(cropOrSub.crop || '').split(/[,;\n+|&]+/),
      ]
    : String(cropOrSub || '').split(/[,;\n+|&]+/)

  const seen = new Set()
  const out = []
  for (const item of rawList) {
    const piece = String(item || '').trim()
    if (!piece) continue
    const label = cleanSingleCrop(piece, language)
    if (!label) continue
    const sig = label.toLowerCase()
    if (seen.has(sig)) continue
    seen.add(sig)
    out.push(label)
  }

  if (!out.length) {
    return language === 'ta' ? 'உங்கள் பயிர்கள்' : 'crops'
  }
  return out.join(', ')
}

function seasonLabel(season, language = 'en') {
  const raw = String(season || '').trim()
  if (!raw) return language === 'ta' ? 'தற்போதைய பருவம்' : 'current'
  if (language === 'ta') {
    if (/^kharif$/i.test(raw)) return 'காரீஃப்'
    if (/^rabi$/i.test(raw)) return 'ராபி'
    if (/^summer$/i.test(raw) || /^zaid$/i.test(raw)) return 'கோடை'
  }
  return raw
}

function detectLanguage(template, explicitLanguage) {
  if (explicitLanguage === 'ta' || explicitLanguage === 'en') return explicitLanguage
  // Bilingual starter contains both Tamil and English: treat explicit Tamil-only messages as 'ta'.
  const str = String(template || '')
  const hasTamil = /[\u0B80-\u0BFF]/.test(str)
  const hasEnglishProse = /\b(Hello|Vanakkam|Your|Alert|Farmer|Sathyam Agro Mart)\b/i.test(str)
  if (hasTamil && !hasEnglishProse) return 'ta'
  return 'en'
}

/**
 * Renders any localized or bilingual advisory template cleanly, avoiding English
 * placeholder words inside Tamil sentences and appending OPT_OUT_FOOTER once.
 */
export function renderAdvisoryTemplate(template, sub = {}, { language, sourceAgency = '', sourceReference = '' } = {}) {
  const raw = String(template ?? '').trim()
  const lang = detectLanguage(raw, language)
  const name = firstNameOf(sub)
  const matched = Array.isArray(sub?.matchedLocations) && sub.matchedLocations.length ? sub.matchedLocations : null
  const primaryLoc = matched ? matched[0] : resolveSubscriberLocation(sub)
  const matchedText = matched ? formatMatchedLocationLabel(matched, { language: lang }) : ''
  const locationText = matchedText || formatSubscriberLocation(primaryLoc, { language: lang }) || (lang === 'ta' ? 'உங்கள் பகுதி' : 'your area')
  const villageText = (lang === 'ta' ? primaryLoc.villageTa || primaryLoc.village : primaryLoc.village) || (lang === 'ta' ? 'உங்கள் ஊர்' : 'your village')
  const districtText = (lang === 'ta' ? primaryLoc.districtTa || primaryLoc.district : primaryLoc.district) || (lang === 'ta' ? 'உங்கள் மாவட்டம்' : 'your district')
  const cropText = cleanCropLabel(sub, lang)
  const seasonText = seasonLabel(sub?.season, lang)
  const acresNum = Number(sub?.acreage ?? sub?.acres)
  const acresText = Number.isFinite(acresNum) && acresNum > 0 ? String(acresNum) : '1'
  const agency = String(sourceAgency || sub?.sourceAgency || '').trim() || (lang === 'ta' ? 'இந்திய வானிலை ஆய்வு மையம் (IMD)' : 'IMD / State Disaster Authority')
  const ref = String(sourceReference || sub?.sourceReference || '').trim() || (lang === 'ta' ? 'அதிகாரப்பூர்வ அறிவிப்பு' : 'Official Bulletin')

  let rendered = raw
  if (!name && lang === 'ta') {
    rendered = rendered.replace(/வணக்கம்\s+\{name\}/gi, 'வணக்கம்')
  }

  const values = {
    name: name || (lang === 'ta' ? 'விவசாய நண்பரே' : 'Farmer'),
    crop: cropText,
    crops: cropText,
    season: seasonText,
    acres: acresText,
    acreage: acresText,
    location: locationText,
    village: villageText,
    district: districtText,
    sourceagency: agency,
    sourcereference: ref,
  }

  rendered = rendered.replace(/\{([a-z]+)\}/gi, (match, key) => values[key.toLowerCase()] ?? match)
  if (lang === 'ta') {
    rendered = rendered
      .replace(/தற்போதைய பருவம்\s+பருவம்/g, 'தற்போதைய பருவம்')
      .replace(/உங்கள் பகுதி\s+பகுதியில்/g, 'உங்கள் பகுதியில்')
      .replace(/உங்கள் பயிர்கள்\s+பயிரில்/g, 'உங்கள் பயிர்களில்')
      .replace(/உங்கள் பயிர்கள்\s+\(/g, 'உங்கள் பயிர்களுக்கான (')
  }

  if (!/Reply STOP/i.test(rendered)) {
    rendered = `${rendered}\n\n${OPT_OUT_FOOTER}`
  }
  return rendered
}

export function getAdvisoryTemplate(id) {
  return ADVISORY_TEMPLATES.find(t => t.id === id) || ADVISORY_TEMPLATES[0]
}
