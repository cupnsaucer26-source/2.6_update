/**
 * Versioned South Indian geography dataset and deterministic canonical location
 * resolver for Sathyam Agro Mart crop advisories and outbreak targeting.
 *
 * Pure JS only (shared by storefront, admin UI, and Express server).
 * Matches normalized segment aliases rather than arbitrary substrings so
 * ambiguous or partial free-text ("Kallakurichi side") stays unresolved instead
 * of silently matching the wrong town.
 */

import { LGD_MANIFEST, INDIA_STATES, INDIA_DISTRICTS } from './indiaGeo.js'

export const GEO_DATASET_VERSION = 'south-india-geo-v1'
export { LGD_MANIFEST }

export const LOCATION_CONFIDENCE = ['exact_district', 'explicit_town', 'derived_town', 'ambiguous', 'unresolved']
export const LOCATION_SOURCES = ['manual', 'gps_nominatim', 'gps_reverse', 'user_profile', 'admin_verified', 'legacy_unknown']
export const LOCATION_PROVENANCE = ['confirmed', 'legacy_declared', 'suggested', 'unresolved']
export const MAX_SECONDARY_ADVISORY_LOCATIONS = 2

export const GEO_DATASET = {
  version: GEO_DATASET_VERSION,
  states: {
    'tamil-nadu': {
      label: 'Tamil Nadu',
      ta: 'தமிழ்நாடு',
      aliases: ['tamil nadu', 'tamilnadu', 'tn', 'தமிழ்நாடு', 'தமிழகம்'],
      districts: {
        ariyalur: { label: 'Ariyalur', ta: 'அரியலூர்', aliases: ['ariyalur', 'அரியலூர்'], towns: {} },
        chengalpattu: { label: 'Chengalpattu', ta: 'செங்கல்பட்டு', aliases: ['chengalpattu', 'chengalpet', 'செங்கல்பட்டு'], towns: { tambaram: { label: 'Tambaram', ta: 'தாம்பரம்', aliases: ['tambaram', 'தாம்பரம்'] }, madurantakam: { label: 'Madurantakam', ta: 'மதுராந்தகம்', aliases: ['madurantakam', 'மதுராந்தகம்'] } } },
        chennai: { label: 'Chennai', ta: 'சென்னை', aliases: ['chennai', 'madras', 'சென்னை'], towns: {} },
        coimbatore: {
          label: 'Coimbatore', ta: 'கோவை',
          aliases: ['coimbatore', 'kovai', 'cbe', 'கோவை', 'கோயம்புத்தூர்'],
          towns: {
            pollachi: { label: 'Pollachi', ta: 'பொள்ளாச்சி', aliases: ['pollachi', 'பொள்ளாச்சி'] },
            mettupalayam: { label: 'Mettupalayam', ta: 'மேட்டுப்பாளையம்', aliases: ['mettupalayam', 'மேட்டுப்பாளையம்'] },
            sulur: { label: 'Sulur', ta: 'சூலூர்', aliases: ['sulur', 'சூலூர்'] },
            kinathukadavu: { label: 'Kinathukadavu', ta: 'கிணத்துக்கடவு', aliases: ['kinathukadavu', 'கிணத்துக்கடவு'] },
            valparai: { label: 'Valparai', ta: 'வால்பாறை', aliases: ['valparai', 'வால்பாறை'] },
            annur: { label: 'Annur', ta: 'அன்னூர்', aliases: ['annur', 'அன்னூர்'] },
          },
        },
        cuddalore: {
          label: 'Cuddalore', ta: 'கடலூர்',
          aliases: ['cuddalore', 'கடலூர்'],
          towns: {
            panruti: { label: 'Panruti', ta: 'பண்ருட்டி', aliases: ['panruti', 'பண்ருட்டி'] },
            chidambaram: { label: 'Chidambaram', ta: 'சிதம்பரம்', aliases: ['chidambaram', 'சிதம்பரம்'] },
            vriddhachalam: { label: 'Vriddhachalam', ta: 'விருத்தாசலம்', aliases: ['vriddhachalam', 'vridhachalam', 'விருத்தாசலம்'] },
            neyveli: { label: 'Neyveli', ta: 'நெய்வேலி', aliases: ['neyveli', 'நெய்வேலி'] },
            bhuvanagiri: { label: 'Bhuvanagiri', ta: 'புவனகிரி', aliases: ['bhuvanagiri', 'புவனகிரி'] },
            kurinjipadi: { label: 'Kurinjipadi', ta: 'குறிஞ்சிப்பாடி', aliases: ['kurinjipadi', 'குறிஞ்சிப்பாடி'] },
            kattumannarkoil: { label: 'Kattumannarkoil', ta: 'காட்டுமன்னார்கோவில்', aliases: ['kattumannarkoil', 'காட்டுமன்னார்கோவில்'] },
            tittakudi: { label: 'Tittakudi', ta: 'திட்டக்குடி', aliases: ['tittakudi', 'thittakudi', 'திட்டக்குடி'] },
          },
        },
        dharmapuri: { label: 'Dharmapuri', ta: 'தருமபுரி', aliases: ['dharmapuri', 'தர்மபுரி', 'தருமபுரி'], towns: { harur: { label: 'Harur', ta: 'அரூர்', aliases: ['harur', 'அரூர்'] }, palacode: { label: 'Palacode', ta: 'பாலக்கோடு', aliases: ['palacode', 'பாலக்கோடு'] } } },
        dindigul: {
          label: 'Dindigul', ta: 'திண்டுக்கல்',
          aliases: ['dindigul', 'திண்டுக்கல்'],
          towns: {
            palani: { label: 'Palani', ta: 'பழனி', aliases: ['palani', 'பழனி'] },
            oddanchatram: { label: 'Oddanchatram', ta: 'ஒட்டன்சத்திரம்', aliases: ['oddanchatram', 'ஒட்டன்சத்திரம்'] },
            natham: { label: 'Natham', ta: 'நத்தம்', aliases: ['natham', 'நத்தம்'] },
            batlagundu: { label: 'Batlagundu', ta: 'பட்டலகுண்டு', aliases: ['batlagundu', 'பட்டலகுண்டு'] },
          },
        },
        erode: {
          label: 'Erode', ta: 'ஈரோடு',
          aliases: ['erode', 'ஈரோடு'],
          towns: {
            gobichettipalayam: { label: 'Gobichettipalayam', ta: 'கோபிசெட்டிபாளையம்', aliases: ['gobichettipalayam', 'gobi', 'கோபி', 'கோபிசெட்டிபாளையம்'] },
            bhavani: { label: 'Bhavani', ta: 'பவானி', aliases: ['bhavani', 'பவானி'] },
            perundurai: { label: 'Perundurai', ta: 'பெருந்துறை', aliases: ['perundurai', 'பெருந்துறை'] },
            sathyamangalam: { label: 'Sathyamangalam', ta: 'சத்தியமங்கலம்', aliases: ['sathyamangalam', 'sathy', 'சத்தியமங்கலம்'] },
            kodumudi: { label: 'Kodumudi', ta: 'கொடுமுடி', aliases: ['kodumudi', 'கொடுமுடி'] },
          },
        },
        kallakurichi: { label: 'Kallakurichi', ta: 'கள்ளக்குறிச்சி', aliases: ['kallakurichi', 'கள்ளக்குறிச்சி'], towns: { ulundurpet: { label: 'Ulundurpet', ta: 'உளுந்தூர்பேட்டை', aliases: ['ulundurpet', 'உளுந்தூர்பேட்டை'] }, sankarapuram: { label: 'Sankarapuram', ta: 'சங்கராபுரம்', aliases: ['sankarapuram', 'சங்கராபுரம்'] } } },
        kanchipuram: { label: 'Kanchipuram', ta: 'காஞ்சிபுரம்', aliases: ['kanchipuram', 'kancheepuram', 'காஞ்சிபுரம்'], towns: { sriperumbudur: { label: 'Sriperumbudur', ta: 'ஸ்ரீபெரும்புதூர்', aliases: ['sriperumbudur', 'ஸ்ரீபெரும்புதூர்'] } } },
        kanniyakumari: { label: 'Kanniyakumari', ta: 'கன்னியாகுமரி', aliases: ['kanniyakumari', 'kanyakumari', 'கன்னியாகுமரி'], towns: { nagercoil: { label: 'Nagercoil', ta: 'நாகர்கோவில்', aliases: ['nagercoil', 'நாகர்கோவில்'] }, marthandam: { label: 'Marthandam', ta: 'மார்த்தாண்டம்', aliases: ['marthandam', 'மார்த்தாண்டம்'] } } },
        karur: { label: 'Karur', ta: 'கரூர்', aliases: ['karur', 'கரூர்'], towns: { kulithalai: { label: 'Kulithalai', ta: 'குளித்தலை', aliases: ['kulithalai', 'குளித்தலை'] }, aravakurichi: { label: 'Aravakurichi', ta: 'அரவக்குறிச்சி', aliases: ['aravakurichi', 'அரவக்குறிச்சி'] } } },
        krishnagiri: { label: 'Krishnagiri', ta: 'கிருஷ்ணகிரி', aliases: ['krishnagiri', 'கிருஷ்ணகிரி'], towns: { hosur: { label: 'Hosur', ta: 'ஓசூர்', aliases: ['hosur', 'ஓசூர்'] }, pochampalli: { label: 'Pochampalli', ta: 'போச்சம்பள்ளி', aliases: ['pochampalli', 'போச்சம்பள்ளி'] } } },
        madurai: {
          label: 'Madurai', ta: 'மதுரை',
          aliases: ['madurai', 'மதுரை'],
          towns: {
            alanganallur: { label: 'Alanganallur', ta: 'அலங்காநல்லூர்', aliases: ['alanganallur', 'அலங்காநல்லூர்'] },
            melur: { label: 'Melur', ta: 'மேலூர்', aliases: ['melur', 'மேலூர்'] },
            usilampatti: { label: 'Usilampatti', ta: 'உசிலம்பட்டி', aliases: ['usilampatti', 'உசிலம்பட்டி'] },
            thirumangalam: { label: 'Thirumangalam', ta: 'திருமங்கலம்', aliases: ['thirumangalam', 'tirumangalam', 'திருமங்கலம்'] },
          },
        },
        mayiladuthurai: { label: 'Mayiladuthurai', ta: 'மயிலாடுதுறை', aliases: ['mayiladuthurai', 'mayavaram', 'மயிலாடுதுறை'], towns: { sirkazhi: { label: 'Sirkazhi', ta: 'சீர்காழி', aliases: ['sirkazhi', 'sirkali', 'சீர்காழி'] } } },
        nagapattinam: { label: 'Nagapattinam', ta: 'நாகப்பட்டினம்', aliases: ['nagapattinam', 'nagai', 'நாகப்பட்டினம்'], towns: { vedaranyam: { label: 'Vedaranyam', ta: 'வேதாரண்யம்', aliases: ['vedaranyam', 'வேதாரண்யம்'] } } },
        namakkal: { label: 'Namakkal', ta: 'நாமக்கல்', aliases: ['namakkal', 'நாமக்கல்'], towns: { rasipuram: { label: 'Rasipuram', ta: 'ராசிபுரம்', aliases: ['rasipuram', 'ராசிபுரம்'] }, tiruchengode: { label: 'Tiruchengode', ta: 'திருச்செங்கோடு', aliases: ['tiruchengode', 'திருச்செங்கோடு'] }, paramathi: { label: 'Paramathi Velur', ta: 'பரமத்தி வேலூர்', aliases: ['paramathi velur', 'paramathi', 'பரமத்தி வேலூர்'] } } },
        nilgiris: { label: 'Nilgiris', ta: 'நீலகிரி', aliases: ['nilgiris', 'the nilgiris', 'நீலகிரி'], towns: { ooty: { label: 'Ooty', ta: 'ஊட்டி', aliases: ['ooty', 'udhagamandalam', 'ஊட்டி', 'உதகமண்டலம்'] }, coonoor: { label: 'Coonoor', ta: 'குன்னூர்', aliases: ['coonoor', 'குன்னூர்'] } } },
        perambalur: { label: 'Perambalur', ta: 'பெரம்பலூர்', aliases: ['perambalur', 'பெரம்பலூர்'], towns: {} },
        pudukkottai: { label: 'Pudukkottai', ta: 'புதுக்கோட்டை', aliases: ['pudukkottai', 'புதுக்கோட்டை'], towns: { aranthangi: { label: 'Aranthangi', ta: 'அறந்தாங்கி', aliases: ['aranthangi', 'அறந்தாங்கி'] } } },
        ramanathapuram: { label: 'Ramanathapuram', ta: 'இராமநாதபுரம்', aliases: ['ramanathapuram', 'ramnad', 'ராமநாதபுரம்', 'இராமநாதபுரம்'], towns: { paramakudi: { label: 'Paramakudi', ta: 'பரமக்குடி', aliases: ['paramakudi', 'பரமக்குடி'] } } },
        ranipet: { label: 'Ranipet', ta: 'இராணிப்பேட்டை', aliases: ['ranipet', 'ராணிப்பேட்டை', 'இராணிப்பேட்டை'], towns: { arakkonam: { label: 'Arakkonam', ta: 'அரக்கோணம்', aliases: ['arakkonam', 'arakonam', 'அரக்கோணம்'] }, arcot: { label: 'Arcot', ta: 'ஆற்காடு', aliases: ['arcot', 'ஆற்காடு'] } } },
        salem: {
          label: 'Salem', ta: 'சேலம்',
          aliases: ['salem', 'சேலம்'],
          towns: {
            attur: { label: 'Attur', ta: 'ஆத்தூர்', aliases: ['attur', 'ஆத்தூர்'] },
            mettur: { label: 'Mettur', ta: 'மேட்டூர்', aliases: ['mettur', 'மேட்டூர்'] },
            omalur: { label: 'Omalur', ta: 'ஓமலூர்', aliases: ['omalur', 'ஓமலூர்'] },
            sankagiri: { label: 'Sankagiri', ta: 'சங்ககிரி', aliases: ['sankagiri', 'sankari', 'சங்ககிரி'] },
          },
        },
        sivaganga: { label: 'Sivaganga', ta: 'சிவகங்கை', aliases: ['sivaganga', 'sivagangai', 'சிவகங்கை'], towns: { karaikudi: { label: 'Karaikudi', ta: 'காரைக்குடி', aliases: ['karaikudi', 'காரைக்குடி'] } } },
        tenkasi: { label: 'Tenkasi', ta: 'தென்காசி', aliases: ['tenkasi', 'தென்காசி'], towns: { sankarankovil: { label: 'Sankarankovil', ta: 'சங்கரன்கோவில்', aliases: ['sankarankovil', 'சங்கரன்கோவில்'] } } },
        thanjavur: {
          label: 'Thanjavur', ta: 'தஞ்சாவூர்',
          aliases: ['thanjavur', 'tanjore', 'தஞ்சாவூர்', 'தஞ்சை'],
          towns: {
            kumbakonam: { label: 'Kumbakonam', ta: 'கும்பகோணம்', aliases: ['kumbakonam', 'கும்பகோணம்'] },
            pattukkottai: { label: 'Pattukkottai', ta: 'பட்டுக்கோட்டை', aliases: ['pattukkottai', 'பட்டுக்கோட்டை'] },
            orathanadu: { label: 'Orathanadu', ta: 'ஒரத்தநாடு', aliases: ['orathanadu', 'ஒரத்தநாடு'] },
            papanasam: { label: 'Papanasam', ta: 'பாபநாசம்', aliases: ['papanasam', 'பாபநாசம்'] },
          },
        },
        theni: { label: 'Theni', ta: 'தேனி', aliases: ['theni', 'தேனி'], towns: { cumbum: { label: 'Cumbum', ta: 'கம்பம்', aliases: ['cumbum', 'kambam', 'கம்பம்'] }, bodinayakanur: { label: 'Bodinayakanur', ta: 'போடிநாயக்கனூர்', aliases: ['bodinayakanur', 'bodi', 'போடி', 'போடிநாயக்கனூர்'] }, periyakulam: { label: 'Periyakulam', ta: 'பெரியகுளம்', aliases: ['periyakulam', 'பெரியகுளம்'] } } },
        thoothukudi: { label: 'Thoothukudi', ta: 'தூத்துக்குடி', aliases: ['thoothukudi', 'tuticorin', 'தூத்துக்குடி'], towns: { kovilpatti: { label: 'Kovilpatti', ta: 'கோவில்பட்டி', aliases: ['kovilpatti', 'கோவில்பட்டி'] }, tiruchendur: { label: 'Tiruchendur', ta: 'திருச்செந்தூர்', aliases: ['tiruchendur', 'திருச்செந்தூர்'] } } },
        tiruchirappalli: {
          label: 'Tiruchirappalli', ta: 'திருச்சி',
          aliases: ['tiruchirappalli', 'trichy', 'trichinopoly', 'திருச்சி', 'திருச்சிராப்பள்ளி'],
          towns: {
            lalgudi: { label: 'Lalgudi', ta: 'லால்குடி', aliases: ['lalgudi', 'லால்குடி'] },
            manapparai: { label: 'Manapparai', ta: 'மணப்பாறை', aliases: ['manapparai', 'மணப்பாறை'] },
            musiri: { label: 'Musiri', ta: 'முசிறி', aliases: ['musiri', 'முசிறி'] },
            srirangam: { label: 'Srirangam', ta: 'ஸ்ரீரங்கம்', aliases: ['srirangam', 'ஸ்ரீரங்கம்'] },
            thuraiyur: { label: 'Thuraiyur', ta: 'துறையூர்', aliases: ['thuraiyur', 'துறையூர்'] },
          },
        },
        tirunelveli: { label: 'Tirunelveli', ta: 'திருநெல்வேலி', aliases: ['tirunelveli', 'nellai', 'நெல்லை', 'திருநெல்வேலி'], towns: { ambasamudram: { label: 'Ambasamudram', ta: 'அம்பாசமுத்திரம்', aliases: ['ambasamudram', 'அம்பாசமுத்திரம்'] } } },
        tirupathur: { label: 'Tirupathur', ta: 'திருப்பத்தூர்', aliases: ['tirupathur', 'tirupattur', 'திருப்பத்தூர்'], towns: { ambur: { label: 'Ambur', ta: 'ஆம்பூர்', aliases: ['ambur', 'ஆம்பூர்'] }, vaniyambadi: { label: 'Vaniyambadi', ta: 'வாணியம்பாடி', aliases: ['vaniyambadi', 'வாணியம்பாடி'] } } },
        tiruppur: { label: 'Tiruppur', ta: 'திருப்பூர்', aliases: ['tiruppur', 'tirupur', 'திருப்பூர்'], towns: { udumalpet: { label: 'Udumalpet', ta: 'உடுமலைப்பேட்டை', aliases: ['udumalpet', 'udumalaipettai', 'உடுமலைப்பேட்டை', 'உடுமலை'] }, kangeyam: { label: 'Kangeyam', ta: 'காங்கேயம்', aliases: ['kangeyam', 'காங்கேயம்'] }, dharapuram: { label: 'Dharapuram', ta: 'தாராபுரம்', aliases: ['dharapuram', 'தாராபுரம்'] }, avinashi: { label: 'Avinashi', ta: 'அவிநாசி', aliases: ['avinashi', 'அவிநாசி'] } } },
        tiruvallur: { label: 'Tiruvallur', ta: 'திருவள்ளூர்', aliases: ['tiruvallur', 'thiruvallur', 'திருவள்ளூர்'], towns: { ponneri: { label: 'Ponneri', ta: 'பொன்னேரி', aliases: ['ponneri', 'பொன்னேரி'] }, avadi: { label: 'Avadi', ta: 'ஆவடி', aliases: ['avadi', 'ஆவடி'] } } },
        tiruvannamalai: { label: 'Tiruvannamalai', ta: 'திருவண்ணாமலை', aliases: ['tiruvannamalai', 'thiruvannamalai', 'திருவண்ணாமலை'], towns: { arni: { label: 'Arni', ta: 'ஆரணி', aliases: ['arni', 'arani', 'ஆரணி'] }, polur: { label: 'Polur', ta: 'போளூர்', aliases: ['polur', 'போளூர்'] } } },
        tiruvarur: { label: 'Tiruvarur', ta: 'திருவாரூர்', aliases: ['tiruvarur', 'thiruvarur', 'திருவாரூர்'], towns: { mannargudi: { label: 'Mannargudi', ta: 'மன்னார்குடி', aliases: ['mannargudi', 'மன்னார்குடி'] } } },
        vellore: { label: 'Vellore', ta: 'வேலூர்', aliases: ['vellore', 'வேலூர்'], towns: { gudiyatham: { label: 'Gudiyatham', ta: 'குடியாத்தம்', aliases: ['gudiyatham', 'குடியாத்தம்'] } } },
        viluppuram: { label: 'Viluppuram', ta: 'விழுப்புரம்', aliases: ['viluppuram', 'villupuram', 'விழுப்புரம்'], towns: { tindivanam: { label: 'Tindivanam', ta: 'திண்டிவனம்', aliases: ['tindivanam', 'திண்டிவனம்'] }, gingee: { label: 'Gingee', ta: 'செஞ்சி', aliases: ['gingee', 'செஞ்சி'] } } },
        virudhunagar: { label: 'Virudhunagar', ta: 'விருதுநகர்', aliases: ['virudhunagar', 'விருதுநகர்'], towns: { rajapalayam: { label: 'Rajapalayam', ta: 'ராஜபாளையம்', aliases: ['rajapalayam', 'ராஜபாளையம்'] }, sivakasi: { label: 'Sivakasi', ta: 'சிவகாசி', aliases: ['sivakasi', 'சிவகாசி'] } } },
      },
    },
    puducherry: {
      label: 'Puducherry', ta: 'புதுச்சேரி', aliases: ['puducherry', 'pondicherry', 'புதுச்சேரி', 'பாண்டிச்சேரி'],
      districts: {
        puducherry: { label: 'Puducherry', ta: 'புதுச்சேரி', aliases: ['puducherry', 'pondicherry', 'pondy', 'புதுச்சேரி'], towns: {} },
        karaikal: { label: 'Karaikal', ta: 'காரைக்கால்', aliases: ['karaikal', 'காரைக்கால்'], towns: {} },
      },
    },
    karnataka: {
      label: 'Karnataka', ta: 'கர்நாடகா', aliases: ['karnataka', 'ka', 'கர்நாடகா'],
      districts: {
        bengaluru: { label: 'Bengaluru', ta: 'பெங்களூரு', aliases: ['bengaluru', 'bangalore', 'blr', 'பெங்களூரு', 'பெங்களூர்'], towns: {} },
        mysuru: { label: 'Mysuru', ta: 'மைசூர்', aliases: ['mysuru', 'mysore', 'மைசூர்'], towns: { nanjangud: { label: 'Nanjangud', ta: 'நஞ்சன்கூடு', aliases: ['nanjangud'] } } },
        mandya: { label: 'Mandya', ta: 'மண்டியா', aliases: ['mandya', 'மண்டியா'], towns: { maddur: { label: 'Maddur', ta: 'மத்தூர்', aliases: ['maddur'] } } },
        hassan: { label: 'Hassan', ta: 'ஹாசன்', aliases: ['hassan'], towns: {} },
        belagavi: { label: 'Belagavi', ta: 'பெலகவி', aliases: ['belagavi', 'belgaum'], towns: {} },
        dakshina_kannada: { label: 'Dakshina Kannada', ta: 'தட்சிண கன்னடா', aliases: ['dakshina kannada', 'mangaluru', 'mangalore'], towns: { puttur: { label: 'Puttur', ta: 'புத்தூர்', aliases: ['puttur'] }, bantwal: { label: 'Bantwal', ta: 'பன்ட்வால்', aliases: ['bantwal'] } } },
        udupi: { label: 'Udupi', ta: 'உடுப்பி', aliases: ['udupi', 'kundapura'], towns: {} },
        raichur: { label: 'Raichur', ta: 'ராய்ச்சூர்', aliases: ['raichur'], towns: {} },
        davanagere: { label: 'Davanagere', ta: 'தாவணகெரே', aliases: ['davanagere', 'davangere'], towns: {} },
        shivamogga: { label: 'Shivamogga', ta: 'சிவமொக்கா', aliases: ['shivamogga', 'shimoga'], towns: {} },
        kolar: { label: 'Kolar', ta: 'கோலார்', aliases: ['kolar'], towns: {} },
        tumakuru: { label: 'Tumakuru', ta: 'தும்கூர்', aliases: ['tumakuru', 'tumkur'], towns: {} },
        chikkamagaluru: { label: 'Chikkamagaluru', ta: 'சிக்கமகளூரு', aliases: ['chikkamagaluru', 'chikmagalur'], towns: {} },
      },
    },
    'andhra-pradesh': {
      label: 'Andhra Pradesh', ta: 'ஆந்திரப் பிரதேசம்', aliases: ['andhra pradesh', 'ap', 'ஆந்திரா'],
      districts: {
        guntur: { label: 'Guntur', ta: 'குண்டூர்', aliases: ['guntur'], towns: { tenali: { label: 'Tenali', ta: 'தெனாலி', aliases: ['tenali'] } } },
        ntr_vijayawada: { label: 'Vijayawada', ta: 'விஜயவாடா', aliases: ['vijayawada', 'krishna'], towns: {} },
        kurnool: { label: 'Kurnool', ta: 'கர்னூல்', aliases: ['kurnool'], towns: {} },
        nellore: { label: 'Nellore', ta: 'நெல்லூர்', aliases: ['nellore', 'spsr nellore'], towns: {} },
        tirupati: { label: 'Tirupati', ta: 'திருப்பதி', aliases: ['tirupati', 'chittoor', 'திருப்பதி', 'சித்தூர்'], towns: {} },
        anantapur: { label: 'Anantapur', ta: 'அனந்தபூர்', aliases: ['anantapur', 'anantapuramu'], towns: {} },
        east_godavari: { label: 'East Godavari', ta: 'கிழக்கு கோதாவரி', aliases: ['east godavari', 'rajahmundry', 'kakinada'], towns: {} },
        visakhapatnam: { label: 'Visakhapatnam', ta: 'விசாகப்பட்டினம்', aliases: ['visakhapatnam', 'vizag'], towns: {} },
      },
    },
    telangana: {
      label: 'Telangana', ta: 'தெலங்கானா', aliases: ['telangana', 'ts', 'தெலங்கானா'],
      districts: {
        hyderabad: { label: 'Hyderabad', ta: 'ஹைதராபாத்', aliases: ['hyderabad', 'hyd', 'ஹைதராபாத்'], towns: {} },
        warangal: { label: 'Warangal', ta: 'வாரங்கல்', aliases: ['warangal', 'hanamkonda'], towns: {} },
        khammam: { label: 'Khammam', ta: 'கம்மம்', aliases: ['khammam'], towns: {} },
        karimnagar: { label: 'Karimnagar', ta: 'கரீம்நகர்', aliases: ['karimnagar'], towns: {} },
        nizamabad: { label: 'Nizamabad', ta: 'நிஜாமாபாத்', aliases: ['nizamabad'], towns: {} },
        nalgonda: { label: 'Nalgonda', ta: 'நல்கொண்டா', aliases: ['nalgonda'], towns: {} },
      },
    },
    kerala: {
      label: 'Kerala', ta: 'கேரளா', aliases: ['kerala', 'kl', 'கேரளா'],
      districts: {
        alappuzha: { label: 'Alappuzha', ta: 'ஆலப்புழா', aliases: ['alappuzha', 'alleppey', 'ஆலப்புழா'], towns: { kayamkulam: { label: 'Kayamkulam', ta: 'காயம்குளம்', aliases: ['kayamkulam'] } } },
        palakkad: { label: 'Palakkad', ta: 'பாலக்காடு', aliases: ['palakkad', 'palghat', 'பாலக்காடு'], towns: { chittur: { label: 'Chittur', ta: 'சித்தூர்', aliases: ['chittur'] }, alathur: { label: 'Alathur', ta: 'ஆலத்தூர்', aliases: ['alathur'] }, ottapalam: { label: 'Ottapalam', ta: 'ஒற்றப்பாலம்', aliases: ['ottapalam'] }, mannarkkad: { label: 'Mannarkkad', ta: 'மன்னார்க்காடு', aliases: ['mannarkkad'] }, pattambi: { label: 'Pattambi', ta: 'பட்டாம்பி', aliases: ['pattambi'] }, shoranur: { label: 'Shoranur', ta: 'ஷொரணூர்', aliases: ['shoranur'] } } },
        thrissur: { label: 'Thrissur', ta: 'திருச்சூர்', aliases: ['thrissur', 'trichur', 'திருச்சூர்'], towns: { chalakudy: { label: 'Chalakudy', ta: 'சாலக்குடி', aliases: ['chalakudy'] } } },
        wayanad: { label: 'Wayanad', ta: 'வயநாடு', aliases: ['wayanad', 'kalpetta', 'வயநாடு'], towns: { sulthan_bathery: { label: 'Sulthan Bathery', ta: 'சுல்தான் பத்தேரி', aliases: ['sulthan bathery', 'bathery'] } } },
        idukki: { label: 'Idukki', ta: 'இடுக்கி', aliases: ['idukki', 'thodupuzha', 'இடுக்கி'], towns: { kattappana: { label: 'Kattappana', ta: 'கட்டப்பனை', aliases: ['kattappana'] } } },
        kollam: { label: 'Kollam', ta: 'கொல்லம்', aliases: ['kollam', 'quilon', 'கொல்லம்'], towns: { punalur: { label: 'Punalur', ta: 'புனலூர்', aliases: ['punalur'] } } },
        kottayam: { label: 'Kottayam', ta: 'கோட்டயம்', aliases: ['kottayam', 'கோட்டயம்'], towns: { pala: { label: 'Pala', ta: 'பாலா', aliases: ['pala'] } } },
        ernakulam: { label: 'Ernakulam', ta: 'எர்ணாகுளம்', aliases: ['ernakulam', 'kochi', 'cochin', 'எர்ணாகுளம்'], towns: { perumbavoor: { label: 'Perumbavoor', ta: 'பெரும்பாவூர்', aliases: ['perumbavoor'] } } },
        kozhikode: { label: 'Kozhikode', ta: 'கோழிக்கோடு', aliases: ['kozhikode', 'calicut', 'கோழிக்கோடு'], towns: { vadakara: { label: 'Vadakara', ta: 'வடகரை', aliases: ['vadakara'] } } },
        malappuram: { label: 'Malappuram', ta: 'மலப்புரம்', aliases: ['malappuram', 'மலப்புரம்'], towns: { nilambur: { label: 'Nilambur', ta: 'நிலம்பூர்', aliases: ['nilambur', 'நிலம்பூர்'] }, manjeri: { label: 'Manjeri', ta: 'மஞ்சேரி', aliases: ['manjeri'] } } },
        pathanamthitta: { label: 'Pathanamthitta', ta: 'பத்தனம்திட்டா', aliases: ['pathanamthitta', 'பத்தனம்திட்டா'], towns: { adoor: { label: 'Adoor', ta: 'அடூர்', aliases: ['adoor'] } } },
        kannur: { label: 'Kannur', ta: 'கண்ணூர்', aliases: ['kannur', 'cannanore', 'கண்ணூர்'], towns: { taliparamba: { label: 'Taliparamba', ta: 'தளிப்பறம்பா', aliases: ['taliparamba'] } } },
        kasaragod: { label: 'Kasaragod', ta: 'காசர்கோடு', aliases: ['kasaragod', 'காசர்கோடு'], towns: { kanhangad: { label: 'Kanhangad', ta: 'காஞ்ஞங்காடு', aliases: ['kanhangad'] } } },
        thiruvananthapuram: { label: 'Thiruvananthapuram', ta: 'திருவனந்தபுரம்', aliases: ['thiruvananthapuram', 'trivandrum', 'திருவனந்தபுரம்'], towns: { neyyattinkara: { label: 'Neyyattinkara', ta: 'நெய்யாற்றின்கரை', aliases: ['neyyattinkara'] } } },
      },
    },
  },
}

const SUFFIX_RE = /\b(district|dist|dt|taluk|taluka|tehsil|block|mandal|village|town|city|panchayat|municipality|post|po)\b/gi
const TAMIL_SUFFIX_RE = /\s+(மாவட்டம்|வட்டம்|கிராமம்|நகரம்|ஊர்)$/u

export function normalizeLocationText(value) {
  let out = String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('en-IN')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  out = out.replace(SUFFIX_RE, ' ').replace(TAMIL_SUFFIX_RE, '').replace(/\s+/g, ' ').trim()
  return out
}

export function normalizeSlug(value) {
  const clean = normalizeLocationText(value)
  if (!clean) return ''
  return clean
    .replace(/[.,;|/\\-]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-|-$/g, '')
}

// Lookup tables built once at startup for O(1) deterministic alias matching.
const STATE_ALIASES = new Map()
const DISTRICT_ALIASES = new Map() // alias -> Array<distInfo & { isCurrentName?: boolean }>
const DISTRICT_ALIASES_BY_STATE = new Map() // stateKey -> Map<alias, distInfo>
const TOWN_ALIASES = new Map() // alias -> Array<townMatch>
const STATE_BY_KEY = new Map()
const STATE_BY_LGD_CODE = new Map()
const DISTRICT_BY_KEY = new Map()
const DISTRICT_BY_LOOKUP_KEY = new Map()
const DISTRICT_BY_LGD_CODE = new Map()
const DISTRICTS_BY_STATE = new Map()
const TOWN_BY_KEY = new Map()
const TOWNS_BY_DISTRICT = new Map() // districtLookupKey -> Array<townInfo>

function registerDistrictAlias(normAlias, distInfo, isCurrentName = false) {
  if (!normAlias || !distInfo) return
  const entry = { ...distInfo, isCurrentName }
  const bucket = DISTRICT_ALIASES.get(normAlias) || []
  if (!bucket.some(b => b.lookupKey === distInfo.lookupKey)) {
    bucket.push(entry)
    DISTRICT_ALIASES.set(normAlias, bucket)
  }
  let stateMap = DISTRICT_ALIASES_BY_STATE.get(distInfo.stateKey)
  if (!stateMap) {
    stateMap = new Map()
    DISTRICT_ALIASES_BY_STATE.set(distInfo.stateKey, stateMap)
  }
  if (isCurrentName || !stateMap.has(normAlias)) {
    stateMap.set(normAlias, distInfo)
  }
}

for (const st of INDIA_STATES) {
  const sInfo = {
    key: st.stateKey,
    stateKey: st.stateKey,
    stateLgdCode: st.stateLgdCode,
    label: st.label,
    type: st.type,
    ta: st.ta || '',
  }
  STATE_BY_KEY.set(st.stateKey, sInfo)
  STATE_BY_LGD_CODE.set(st.stateLgdCode, sInfo)
  DISTRICTS_BY_STATE.set(st.stateKey, [])
  for (const alias of [st.stateKey, st.label, st.ta, ...(st.aliases || [])].filter(Boolean)) {
    const k = normalizeLocationText(alias)
    if (k) STATE_ALIASES.set(k, sInfo)
  }
}
// Extra real-world OpenStreetMap / Nominatim state name variants
for (const [extraAlias, sk] of [
  ['national capital territory of delhi', 'delhi'],
  ['delhi nct', 'delhi'],
  ['union territory of puducherry', 'puducherry'],
  ['jammu & kashmir', 'jammu-and-kashmir'],
  ['andaman and nicobar islands', 'andaman-and-nicobar-islands'],
  ['dadra and nagar haveli and daman and diu', 'dadra-and-nagar-haveli-and-daman-and-diu'],
]) {
  const sObj = STATE_BY_KEY.get(sk)
  if (sObj) STATE_ALIASES.set(extraAlias, sObj)
}

for (const d of INDIA_DISTRICTS) {
  const stInfo = STATE_BY_KEY.get(d.stateKey)
  const distInfo = {
    stateKey: d.stateKey,
    stateLgdCode: d.stateLgdCode,
    stateLabel: stInfo?.label || d.stateKey,
    stateTa: stInfo?.ta || '',
    districtKey: d.districtKey,
    districtLgdCode: d.districtLgdCode,
    lookupKey: d.lookupKey,
    label: d.label,
    ta: d.ta || '',
    aliases: [...(d.aliases || [])],
  }
  DISTRICT_BY_KEY.set(d.districtKey, distInfo)
  DISTRICT_BY_LOOKUP_KEY.set(d.lookupKey, distInfo)
  DISTRICT_BY_LOOKUP_KEY.set(`${d.stateKey}:${d.districtKey}`, distInfo)
  if (d.districtLgdCode) DISTRICT_BY_LGD_CODE.set(`${d.stateLgdCode}:${d.districtLgdCode}`, distInfo)
  DISTRICTS_BY_STATE.get(d.stateKey)?.push(distInfo)

  registerDistrictAlias(normalizeLocationText(d.label), distInfo, true)
  if (d.ta) registerDistrictAlias(normalizeLocationText(d.ta), distInfo, true)
  registerDistrictAlias(normalizeLocationText(d.districtKey), distInfo, false)
  for (const alias of d.aliases || []) {
    registerDistrictAlias(normalizeLocationText(alias), distInfo, false)
  }
}

for (const [stateKey, stateDef] of Object.entries(GEO_DATASET.states)) {
  if (!STATE_BY_KEY.has(stateKey)) {
    const sInfo = { key: stateKey, stateKey, stateLgdCode: null, label: stateDef.label, type: 'State', ta: stateDef.ta || '' }
    STATE_BY_KEY.set(stateKey, sInfo)
    DISTRICTS_BY_STATE.set(stateKey, [])
    for (const alias of [stateDef.label, ...(stateDef.aliases || [])]) {
      const k = normalizeLocationText(alias)
      if (k) STATE_ALIASES.set(k, sInfo)
    }
  }
  for (const [districtKey, distDef] of Object.entries(stateDef.districts || {})) {
    const stateAliasMap = DISTRICT_ALIASES_BY_STATE.get(stateKey)
    const aliasHit = [districtKey, distDef.label, distDef.ta, ...(distDef.aliases || [])]
      .filter(Boolean)
      .map(v => stateAliasMap?.get(normalizeLocationText(v)))
      .find(Boolean)
    const existing = DISTRICT_BY_KEY.get(districtKey)
      || DISTRICT_BY_LOOKUP_KEY.get(`${stateKey}:${districtKey}`)
      || aliasHit
    const distInfo = existing || {
      stateKey,
      stateLgdCode: STATE_BY_KEY.get(stateKey)?.stateLgdCode || null,
      stateLabel: stateDef.label,
      stateTa: stateDef.ta || '',
      districtKey,
      districtLgdCode: null,
      lookupKey: `${stateKey}:${districtKey}`,
      label: distDef.label,
      ta: distDef.ta || '',
    }
    if (!existing) {
      DISTRICT_BY_KEY.set(districtKey, distInfo)
      DISTRICT_BY_LOOKUP_KEY.set(distInfo.lookupKey, distInfo)
      DISTRICTS_BY_STATE.get(stateKey)?.push(distInfo)
    } else {
      if (!DISTRICT_BY_KEY.has(districtKey)) DISTRICT_BY_KEY.set(districtKey, distInfo)
      DISTRICT_BY_LOOKUP_KEY.set(`${stateKey}:${districtKey}`, distInfo)
      if (distDef.ta && !distInfo.ta) distInfo.ta = distDef.ta
    }
    for (const alias of [districtKey, distDef.label, distDef.ta, ...(distDef.aliases || [])].filter(Boolean)) {
      registerDistrictAlias(normalizeLocationText(alias), distInfo, alias === distDef.label)
      if (!distInfo.aliases) distInfo.aliases = []
      if (!distInfo.aliases.includes(alias)) distInfo.aliases.push(alias)
    }
    for (const [villageKey, townDef] of Object.entries(distDef.towns || {})) {
      const townInfo = {
        stateKey,
        stateLgdCode: distInfo.stateLgdCode || null,
        stateLabel: distInfo.stateLabel || stateDef.label,
        districtKey: distInfo.districtKey,
        districtLgdCode: distInfo.districtLgdCode || null,
        districtLookupKey: distInfo.lookupKey,
        districtLabel: distInfo.label,
        districtTa: distInfo.ta || distDef.ta,
        villageKey,
        label: townDef.label,
        ta: townDef.ta || '',
        aliases: [...(townDef.aliases || [])],
        settlementType: 'curated_town',
      }
      if (!TOWN_BY_KEY.has(villageKey)) TOWN_BY_KEY.set(villageKey, townInfo)
      const distTowns = TOWNS_BY_DISTRICT.get(distInfo.lookupKey) || []
      if (!distTowns.some(t => t.villageKey === villageKey)) {
        distTowns.push(townInfo)
        TOWNS_BY_DISTRICT.set(distInfo.lookupKey, distTowns)
      }
      for (const alias of [villageKey, townDef.label, townDef.ta, ...(townDef.aliases || [])].filter(Boolean)) {
        const k = normalizeLocationText(alias)
        if (!k) continue
        const bucket = TOWN_ALIASES.get(k) || []
        if (!bucket.some(b => b.districtKey === townInfo.districtKey && b.villageKey === townInfo.villageKey)) {
          bucket.push(townInfo)
          TOWN_ALIASES.set(k, bucket)
        }
      }
    }
  }
}

export const STATE_OPTIONS = INDIA_STATES.map(s => ({
  stateKey: s.stateKey,
  stateLgdCode: s.stateLgdCode,
  label: s.label,
  type: s.type,
  ta: s.ta || '',
}))

export function listStates() {
  return STATE_OPTIONS
}

export function listDistrictsForState(stateInput = '') {
  const sHit = STATE_BY_KEY.get(stateInput) || STATE_ALIASES.get(normalizeLocationText(stateInput))
  if (!sHit) return []
  return [...(DISTRICTS_BY_STATE.get(sHit.stateKey) || [])]
}

export function listSettlementsForDistrict(stateInput = '', districtInput = '') {
  const sHit = stateInput ? (STATE_BY_KEY.get(stateInput) || STATE_ALIASES.get(normalizeLocationText(stateInput))) : null
  const dHit = sHit
    ? (DISTRICT_BY_LOOKUP_KEY.get(`${sHit.stateKey}:${districtInput}`)
      || DISTRICT_BY_KEY.get(districtInput)
      || DISTRICT_ALIASES_BY_STATE.get(sHit.stateKey)?.get(normalizeLocationText(districtInput)))
    : (DISTRICT_BY_KEY.get(districtInput) || resolveDistrictBucket(normalizeLocationText(districtInput))?.hit)
  if (!dHit) return []
  return [...(TOWNS_BY_DISTRICT.get(dHit.lookupKey) || [])]
}

function resolveDistrictBucket(norm, stateKey = null) {
  if (!norm) return { hit: null, ambiguous: false, conflictState: null }
  if (stateKey) {
    const stateMap = DISTRICT_ALIASES_BY_STATE.get(stateKey)
    const hit = stateMap?.get(norm) || null
    if (hit) return { hit, ambiguous: false, conflictState: null }
    const otherHits = DISTRICT_ALIASES.get(norm) || []
    if (otherHits.length) return { hit: null, ambiguous: false, conflictState: otherHits[0] }
    return { hit: null, ambiguous: false, conflictState: null }
  }
  const bucket = DISTRICT_ALIASES.get(norm) || []
  if (!bucket.length) return { hit: null, ambiguous: false, conflictState: null }
  if (bucket.length === 1) return { hit: bucket[0], ambiguous: false, conflictState: null }
  const currentActive = bucket.filter(b => b.isCurrentName)
  if (currentActive.length === 1) return { hit: currentActive[0], ambiguous: false, conflictState: null }
  return { hit: null, ambiguous: true, conflictState: null }
}

export const LOCATION_SUGGESTIONS = (() => {
  const out = []
  const seen = new Set()
  // Priority states + curated towns first, followed by all 36 States/UTs x 792 Districts
  for (const st of INDIA_STATES) {
    const districts = DISTRICTS_BY_STATE.get(st.stateKey) || []
    for (const d of districts) {
      const distSig = `district:${d.districtKey}`
      if (!seen.has(distSig)) {
        seen.add(distSig)
        out.push({
          type: 'district',
          key: d.districtKey,
          lookupKey: d.lookupKey,
          label: d.label,
          ta: d.ta || d.label,
          district: d.label,
          districtKey: d.districtKey,
          districtLgdCode: d.districtLgdCode,
          state: st.label,
          stateKey: st.stateKey,
          stateLgdCode: st.stateLgdCode,
          display: d.label,
          searchText: normalizeLocationText([d.label, d.ta, d.districtKey, ...(d.aliases || []), st.label].filter(Boolean).join(' ')),
        })
      }
      for (const town of TOWNS_BY_DISTRICT.get(d.lookupKey) || []) {
        const townSig = `village:${d.districtKey}:${town.villageKey}`
        if (seen.has(townSig)) continue
        seen.add(townSig)
        out.push({
          type: 'village',
          key: town.villageKey,
          label: town.label,
          ta: town.ta || town.label,
          village: town.label,
          villageKey: town.villageKey,
          district: d.label,
          districtTa: d.ta || d.label,
          districtKey: d.districtKey,
          districtLgdCode: d.districtLgdCode,
          lookupKey: d.lookupKey,
          state: st.label,
          stateKey: st.stateKey,
          stateLgdCode: st.stateLgdCode,
          display: `${town.label}, ${d.label}`,
          searchText: normalizeLocationText([town.label, town.ta, ...(town.aliases || []), d.label, d.ta, ...(d.aliases || []), st.label].filter(Boolean).join(' ')),
        })
      }
    }
  }
  return out
})()

export function searchIndiaLocations({ stateKey = '', districtKey = '', query = '', limit = 100 } = {}) {
  const sHit = stateKey ? (STATE_BY_KEY.get(stateKey) || STATE_ALIASES.get(normalizeLocationText(stateKey))) : null
  const needle = normalizeLocationText(query)
  const cap = Math.max(1, Math.min(250, Number(limit) || 100))
  const pool = LOCATION_SUGGESTIONS.filter(item => {
    if (sHit && item.stateKey !== sHit.stateKey) return false
    if (districtKey && item.districtKey !== districtKey) return false
    if (!needle) return true
    return item.searchText.includes(needle)
  })
  return pool.slice(0, cap)
}

function splitSegments(raw) {
  return String(raw ?? '')
    .split(/[,;/\n]+/)
    .map(part => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

function titleKeep(text) {
  const clean = String(text ?? '').trim().replace(/\s+/g, ' ')
  if (!clean) return ''
  // Leave non-ASCII scripts (Tamil, Kannada, Telugu, Hindi, Malayalam) untouched.
  if (/[^\u0000-\u007F]/.test(clean)) return clean
  return clean
    .split(' ')
    .map(w => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ')
}

/**
 * Resolves free-text or structured farm location inputs deterministically into
 * canonical India LGD state/district/settlement identifiers and confidence.
 */
export function resolveLocationInput({
  raw = '',
  village = '',
  district = '',
  state = '',
  pincode = '',
  source = 'manual',
} = {}) {
  const cleanRaw = String(raw ?? '').trim().replace(/\s+/g, ' ')
  const cleanVillage = String(village ?? '').trim().replace(/\s+/g, ' ')
  const cleanDistrict = String(district ?? '').trim().replace(/\s+/g, ' ')
  const cleanState = String(state ?? '').trim().replace(/\s+/g, ' ')
  const pinMatch = `${pincode} ${cleanRaw}`.match(/\b\d{6}\b/)
  const cleanPincode = pinMatch ? pinMatch[0] : ''
  const src = LOCATION_SOURCES.includes(source) ? source : 'manual'

  const segments = []
  if (cleanVillage) segments.push(cleanVillage)
  if (cleanDistrict && cleanDistrict.toLowerCase() !== cleanVillage.toLowerCase()) segments.push(cleanDistrict)
  if (cleanRaw) {
    for (const seg of splitSegments(cleanRaw)) {
      const cleanedSeg = seg.replace(/\b\d{6}\b/g, '').trim()
      if (cleanedSeg && !segments.some(s => normalizeLocationText(s) === normalizeLocationText(cleanedSeg))) {
        segments.push(cleanedSeg)
      }
    }
  }

  let matchedDistrict = null
  let matchedTown = null
  let matchedState = cleanState
    ? (STATE_BY_KEY.get(cleanState) || STATE_ALIASES.get(normalizeLocationText(cleanState)) || null)
    : null
  let ambiguous = false
  let hierarchyMismatch = false
  let conflictDistrict = null
  const unmatchedParts = []

  // Resolve any explicit state segments in raw text first so district matching stays state-scoped.
  for (const seg of segments) {
    const sHit = STATE_ALIASES.get(normalizeLocationText(seg))
    if (sHit && !matchedState) matchedState = sHit
  }

  // Try resolving explicit `district` input strictly against selected state if present.
  if (cleanDistrict) {
    const directKeyHit = DISTRICT_BY_KEY.get(cleanDistrict) || (matchedState ? DISTRICT_BY_LOOKUP_KEY.get(`${matchedState.stateKey}:${cleanDistrict}`) : null)
    if (directKeyHit) {
      if (matchedState && directKeyHit.stateKey !== matchedState.stateKey) {
        hierarchyMismatch = true
        conflictDistrict = directKeyHit
      } else {
        matchedDistrict = directKeyHit
        if (!matchedState) matchedState = STATE_BY_KEY.get(directKeyHit.stateKey)
      }
    } else {
      const normD = normalizeLocationText(cleanDistrict)
      const resD = resolveDistrictBucket(normD, matchedState?.stateKey || null)
      if (resD.hit) {
        matchedDistrict = resD.hit
        if (!matchedState) matchedState = STATE_BY_KEY.get(resD.hit.stateKey)
      } else if (resD.conflictState) {
        hierarchyMismatch = true
        conflictDistrict = resD.conflictState
      } else if (resD.ambiguous) {
        ambiguous = true
      }
    }
  }

  for (const seg of segments) {
    const norm = normalizeLocationText(seg)
    if (!norm) continue
    const sHit = STATE_ALIASES.get(norm)
    if (sHit) {
      if (!matchedState) matchedState = sHit
      continue
    }
    if (!matchedDistrict && !hierarchyMismatch) {
      const resD = resolveDistrictBucket(norm, matchedState?.stateKey || null)
      if (resD.hit) {
        matchedDistrict = resD.hit
        if (!matchedState) matchedState = STATE_BY_KEY.get(resD.hit.stateKey)
        continue
      }
      if (resD.ambiguous) {
        ambiguous = true
        continue
      }
    } else if (matchedDistrict && norm === normalizeLocationText(matchedDistrict.label)) {
      continue
    }

    const tHits = TOWN_ALIASES.get(norm)
    if (tHits?.length) {
      const scoped = matchedDistrict
        ? tHits.filter(t => t.districtKey === matchedDistrict.districtKey)
        : matchedState
          ? tHits.filter(t => t.stateKey === matchedState.stateKey)
          : tHits
      if (scoped.length === 1) {
        if (!matchedTown) matchedTown = scoped[0]
      } else if (scoped.length > 1) {
        ambiguous = true
      } else if (!matchedDistrict && tHits.length === 1) {
        if (!matchedTown) matchedTown = tHits[0]
      }
      continue
    }
    unmatchedParts.push(seg)
  }

  const explicitDistrictSupplied = Boolean(cleanDistrict || (matchedDistrict && cleanRaw && splitSegments(cleanRaw).some(s => resolveDistrictBucket(normalizeLocationText(s), matchedState?.stateKey || null).hit)))
  let resolvedDistrictKey = hierarchyMismatch ? null : (matchedDistrict?.districtKey || null)
  let resolvedDistrictLgdCode = hierarchyMismatch ? null : (matchedDistrict?.districtLgdCode || null)
  let resolvedDistrictLookupKey = hierarchyMismatch ? null : (matchedDistrict?.lookupKey || null)
  let resolvedDistrictLabel = hierarchyMismatch ? '' : (matchedDistrict?.label || (cleanDistrict ? titleKeep(cleanDistrict) : ''))
  let resolvedDistrictTa = hierarchyMismatch ? '' : (matchedDistrict?.ta || resolvedDistrictLabel)

  let resolvedVillageKey = matchedTown?.villageKey || null
  let resolvedVillageLabel = matchedTown?.label || ''
  let resolvedVillageTa = matchedTown?.ta || ''
  let locationLevel = 'district'
  let settlementType = null

  let confidence = 'unresolved'
  if (hierarchyMismatch) {
    confidence = 'unresolved'
  } else if (ambiguous && !matchedDistrict) {
    confidence = 'ambiguous'
  } else if (matchedTown && resolvedDistrictKey) {
    confidence = explicitDistrictSupplied ? 'explicit_town' : 'derived_town'
    locationLevel = 'settlement'
    settlementType = matchedTown.settlementType || 'curated_town'
  } else if (matchedTown && !resolvedDistrictKey) {
    const distFromTown = DISTRICT_BY_KEY.get(matchedTown.districtKey)
    resolvedDistrictKey = matchedTown.districtKey
    resolvedDistrictLgdCode = distFromTown?.districtLgdCode || matchedTown.districtLgdCode || null
    resolvedDistrictLookupKey = distFromTown?.lookupKey || matchedTown.districtLookupKey || null
    resolvedDistrictLabel = matchedTown.districtLabel
    resolvedDistrictTa = matchedTown.districtTa
    confidence = 'derived_town'
    locationLevel = 'settlement'
    settlementType = matchedTown.settlementType || 'curated_town'
  } else if (matchedDistrict && (cleanVillage || unmatchedParts.length)) {
    const manualVillage = cleanVillage && normalizeLocationText(cleanVillage) !== normalizeLocationText(matchedDistrict.label)
      ? cleanVillage
      : unmatchedParts[0]
    if (manualVillage && normalizeLocationText(manualVillage) !== normalizeLocationText(matchedDistrict.label)) {
      resolvedVillageLabel = titleKeep(manualVillage)
      resolvedVillageTa = resolvedVillageLabel
      resolvedVillageKey = normalizeSlug(manualVillage) || null
      confidence = 'explicit_town'
      locationLevel = 'settlement'
      settlementType = (src === 'gps_nominatim' || src === 'gps_reverse') ? 'gps_area' : 'custom'
    } else {
      confidence = 'exact_district'
      resolvedVillageLabel = matchedDistrict.label
      resolvedVillageTa = matchedDistrict.ta || matchedDistrict.label
      resolvedVillageKey = matchedDistrict.districtKey
      locationLevel = 'district'
      settlementType = null
    }
  } else if (matchedDistrict) {
    confidence = 'exact_district'
    locationLevel = 'district'
    settlementType = null
    if (cleanVillage && normalizeLocationText(cleanVillage) === normalizeLocationText(matchedDistrict.label)) {
      resolvedVillageLabel = matchedDistrict.label
      resolvedVillageTa = matchedDistrict.ta || matchedDistrict.label
      resolvedVillageKey = matchedDistrict.districtKey
    }
  } else if (unmatchedParts.length) {
    resolvedVillageLabel = titleKeep(cleanVillage || unmatchedParts[0])
    resolvedVillageTa = resolvedVillageLabel
    confidence = 'unresolved'
    locationLevel = 'settlement'
    settlementType = 'custom'
  }

  const finalStateKey = matchedState?.stateKey || matchedTown?.stateKey || matchedDistrict?.stateKey || null
  const finalStateInfo = finalStateKey ? STATE_BY_KEY.get(finalStateKey) : null
  const finalStateLabel = matchedState?.label || finalStateInfo?.label || cleanState || ''
  const locationStatus = confidence === 'unresolved' || confidence === 'ambiguous' ? 'unresolved' : 'resolved'

  return {
    version: GEO_DATASET_VERSION,
    datasetVersion: LGD_MANIFEST.version,
    locationRaw: cleanRaw || [resolvedVillageLabel || cleanVillage, resolvedDistrictLabel].filter(Boolean).join(', '),
    village: resolvedVillageLabel,
    villageTa: resolvedVillageTa || resolvedVillageLabel,
    villageKey: resolvedVillageKey,
    district: resolvedDistrictLabel,
    districtTa: resolvedDistrictTa || resolvedDistrictLabel,
    districtKey: resolvedDistrictKey,
    districtLgdCode: resolvedDistrictLgdCode,
    districtLookupKey: resolvedDistrictLookupKey,
    state: finalStateLabel,
    stateKey: finalStateKey,
    stateLgdCode: finalStateInfo?.stateLgdCode || null,
    pincode: cleanPincode || null,
    locationLevel,
    settlementType,
    confidence,
    locationStatus,
    locationSource: src,
    ...(hierarchyMismatch ? { hierarchyMismatch: true, conflictDistrict } : {}),
  }
}

/**
 * Resolves raw OpenStreetMap/Nominatim reverse-geocode address components cleanly
 * against India's 36 States/UTs & Districts without truncating non-South states to 'Other'.
 */
export function resolveIndiaLocationFromReverse(rawAddress = {}) {
  const a = rawAddress && typeof rawAddress === 'object' ? rawAddress : {}
  const cleanPart = (val, dropWords = 'district|dist|dt|taluk|tehsil|tahsil|block|mandal') =>
    String(val || '').replace(new RegExp(`\\s+(${dropWords})$`, 'i'), '').replace(/\s+/g, ' ').trim()

  const rawState = cleanPart(a.state || a.stateName || '')
  const matchedState = rawState ? (STATE_BY_KEY.get(rawState) || STATE_ALIASES.get(normalizeLocationText(rawState)) || null) : null
  const stateKey = matchedState?.stateKey || null

  const districtCandidates = [
    cleanPart(a.state_district),
    cleanPart(a.stateDistrict),
    cleanPart(a.district),
    cleanPart(a.city_district),
    cleanPart(a.county),
    ...(stateKey !== 'delhi' ? [cleanPart(a.city)] : []),
  ].filter(Boolean)

  let matchedDistrict = null
  for (const cand of districtCandidates) {
    const normC = normalizeLocationText(cand)
    if (!normC) continue
    if (stateKey === 'delhi' && normC === 'new delhi' && !cleanPart(a.state_district) && !cleanPart(a.district)) {
      // Do not blindly assume central "New Delhi" district from generic city="New Delhi" when state_district is absent
      continue
    }
    const res = resolveDistrictBucket(normC, stateKey)
    if (res.hit) {
      matchedDistrict = res.hit
      break
    }
  }

  const settlementCandidate = cleanPart(
    a.village || a.hamlet || a.town || a.suburb || a.neighbourhood || a.area || (matchedDistrict ? a.city : '') || ''
  )
  const pincode = String(a.postcode || a.pincode || '').replace(/\D/g, '').slice(0, 6)

  if (!matchedState && !matchedDistrict && !settlementCandidate) {
    return null
  }

  const resolved = resolveLocationInput({
    village: settlementCandidate,
    district: matchedDistrict?.label || '',
    state: matchedState?.label || rawState,
    pincode: /^\d{6}$/.test(pincode) ? pincode : '',
    source: 'gps_reverse',
  })

  return {
    ...resolved,
    needsDistrict: !resolved.districtKey,
  }
}

export function resolveSubscriberLocation(sub = {}) {
  if (!sub || typeof sub !== 'object') return resolveLocationInput({ source: 'legacy_unknown' })
  if (sub.districtKey || sub.villageKey) {
    const distInfo = (sub.districtLookupKey && DISTRICT_BY_LOOKUP_KEY.get(sub.districtLookupKey))
      || (sub.stateKey && sub.districtKey && DISTRICT_BY_LOOKUP_KEY.get(`${sub.stateKey}:${sub.districtKey}`))
      || (sub.districtKey ? DISTRICT_BY_KEY.get(sub.districtKey) : null)
    const townInfo = sub.villageKey ? TOWN_BY_KEY.get(sub.villageKey) : null
    const stateKey = sub.stateKey || distInfo?.stateKey || null
    const stateInfo = stateKey ? STATE_BY_KEY.get(stateKey) : null
    const vLabel = sub.village || townInfo?.label || ''
    const dLabel = sub.district || distInfo?.label || townInfo?.districtLabel || ''
    const inferredLevel = sub.locationLevel || (vLabel && normalizeLocationText(vLabel) !== normalizeLocationText(dLabel) ? 'settlement' : 'district')
    const inferredType = sub.settlementType || (inferredLevel === 'settlement' ? (townInfo ? 'curated_town' : 'custom') : null)
    return {
      version: sub.locationVersion || GEO_DATASET_VERSION,
      datasetVersion: sub.datasetVersion || LGD_MANIFEST.version,
      locationRaw: sub.location?.raw || sub.locationRaw || [vLabel, dLabel].filter(Boolean).join(', '),
      village: vLabel,
      villageTa: sub.villageTa || townInfo?.ta || vLabel,
      villageKey: sub.villageKey || null,
      district: dLabel,
      districtTa: sub.districtTa || distInfo?.ta || townInfo?.districtTa || dLabel,
      districtKey: sub.districtKey || distInfo?.districtKey || null,
      districtLgdCode: sub.districtLgdCode || distInfo?.districtLgdCode || null,
      districtLookupKey: sub.districtLookupKey || distInfo?.lookupKey || (stateKey && (sub.districtKey || distInfo?.districtKey) ? `${stateKey}:${sub.districtKey || distInfo?.districtKey}` : null),
      state: sub.state || distInfo?.stateLabel || stateInfo?.label || '',
      stateKey,
      stateLgdCode: sub.stateLgdCode || distInfo?.stateLgdCode || stateInfo?.stateLgdCode || null,
      pincode: sub.pincode || null,
      locationLevel: inferredLevel,
      settlementType: inferredType,
      confidence: sub.locationConfidence || (sub.villageKey && sub.districtKey ? 'explicit_town' : sub.districtKey ? 'exact_district' : 'unresolved'),
      locationStatus: sub.districtKey || sub.villageKey ? 'resolved' : 'unresolved',
      locationSource: sub.location?.source || sub.locationSource || 'legacy_unknown',
    }
  }
  const raw = sub.location?.raw || sub.locationRaw || (typeof sub.location === 'string' ? sub.location : '')
  if (!raw && !sub.village && !sub.district) {
    return {
      version: GEO_DATASET_VERSION,
      datasetVersion: LGD_MANIFEST.version,
      locationRaw: '',
      village: '',
      villageTa: '',
      villageKey: null,
      district: '',
      districtTa: '',
      districtKey: null,
      districtLgdCode: null,
      districtLookupKey: null,
      state: sub.state || '',
      stateKey: null,
      stateLgdCode: null,
      pincode: null,
      locationLevel: 'district',
      settlementType: null,
      confidence: 'unresolved',
      locationStatus: 'unresolved',
      locationSource: 'legacy_unknown',
    }
  }
  return resolveLocationInput({
    raw,
    village: sub.village || '',
    district: sub.district || '',
    state: sub.state || '',
    pincode: sub.pincode || '',
    source: sub.location?.source || sub.locationSource || 'legacy_unknown',
  })
}

export function normalizeLocationFilters(input = []) {
  const list = Array.isArray(input) ? input : [input]
  const seen = new Set()
  const out = []
  for (const item of list) {
    if (!item) continue
    if (typeof item === 'object' && item.key) {
      const type = ['district', 'village', 'state'].includes(item.type) ? item.type : 'any'
      const key = normalizeSlug(item.key)
      if (!key) continue
      const stateKey = item.stateKey ? normalizeSlug(item.stateKey) : undefined
      const districtKey = item.districtKey ? normalizeSlug(item.districtKey) : undefined
      const sig = `${type}:${stateKey || ''}:${districtKey || ''}:${key}`
      if (seen.has(sig)) continue
      seen.add(sig)
      const label = item.label || DISTRICT_BY_KEY.get(key)?.label || TOWN_BY_KEY.get(key)?.label || STATE_BY_KEY.get(key)?.label || key
      out.push({
        type,
        key,
        label,
        ...(stateKey ? { stateKey } : {}),
        ...(districtKey ? { districtKey } : {}),
      })
      continue
    }
    const rawStr = String(item).trim()
    if (!rawStr) continue
    const resolved = resolveLocationInput({ raw: rawStr })
    if (resolved.villageKey && (!resolved.districtKey || resolved.confidence !== 'exact_district')) {
      const sig = `village:${resolved.stateKey || ''}:${resolved.districtKey || ''}:${resolved.villageKey}`
      if (!seen.has(sig)) {
        seen.add(sig)
        out.push({
          type: 'village',
          key: resolved.villageKey,
          label: resolved.village || rawStr,
          ...(resolved.districtKey ? { districtKey: resolved.districtKey } : {}),
          ...(resolved.stateKey ? { stateKey: resolved.stateKey } : {}),
        })
      }
      continue
    }
    if (resolved.districtKey) {
      const sig = `district:${resolved.stateKey || ''}:${resolved.districtKey}`
      if (!seen.has(sig)) {
        seen.add(sig)
        out.push({
          type: 'district',
          key: resolved.districtKey,
          label: resolved.district || rawStr,
          ...(resolved.stateKey ? { stateKey: resolved.stateKey } : {}),
        })
      }
      continue
    }
    if (resolved.stateKey) {
      const sig = `state:${resolved.stateKey}`
      if (!seen.has(sig)) {
        seen.add(sig)
        out.push({ type: 'state', key: resolved.stateKey, label: resolved.state || rawStr })
      }
      continue
    }
    const key = normalizeSlug(rawStr)
    if (key && !seen.has(`any:${key}`)) {
      seen.add(`any:${key}`)
      out.push({ type: 'any', key, label: rawStr })
    }
  }
  return out
}

export function hasKnownLocation(sub) {
  const loc = resolveSubscriberLocation(sub)
  return Boolean(loc.districtKey || loc.villageKey)
}

export function doesResolvedLocationMatchTargets(loc = {}, targetLocations = []) {
  if (!loc || (!loc.districtKey && !loc.villageKey && !loc.stateKey)) return []
  const matchedKeys = []
  for (const target of targetLocations || []) {
    if (target.stateKey && loc.stateKey && loc.stateKey !== target.stateKey) continue
    if (target.stateKey && !loc.stateKey) continue
    if (target.type === 'village' && target.districtKey && loc.districtKey !== target.districtKey) continue
    const hit = target.type === 'district'
      ? loc.districtKey === target.key
      : target.type === 'village'
        ? loc.villageKey === target.key
        : target.type === 'state'
          ? loc.stateKey === target.key
          : (loc.districtKey === target.key || loc.villageKey === target.key || loc.stateKey === target.key)
    if (hit) matchedKeys.push(target.key)
  }
  return matchedKeys
}

/**
 * Evaluates whether a subscriber matches selected target locations.
 * Unknown-location subscribers are included when no location filter is active,
 * and excluded by default when any location filter is active unless explicitly enabled.
 */
export function matchesLocationTarget(sub, filters = {}) {
  const locations = normalizeLocationFilters(filters.locations || [])
  if (!locations.length) return true

  const loc = resolveSubscriberLocation(sub)
  if (!loc.districtKey && !loc.villageKey) {
    return filters.includeUnknownLocation === true
  }

  return doesResolvedLocationMatchTargets(loc, locations).length > 0
}

export function formatLocationLabel(loc = {}, { language = 'en', includeState = false } = {}) {
  if (!loc) return ''
  const useTa = language === 'ta'
  const v = useTa ? (loc.villageTa || loc.village) : loc.village
  const d = useTa ? (loc.districtTa || loc.district) : loc.district
  const stInfo = loc.stateKey ? STATE_BY_KEY.get(loc.stateKey) : null
  const s = useTa ? (stInfo?.ta || loc.state) : (loc.state || stInfo?.label || '')
  let base = ''
  if (v && d && normalizeLocationText(v) !== normalizeLocationText(d)) base = `${v}, ${d}`
  else if (v) base = v
  else if (d) base = d
  else base = loc.locationRaw || ''
  if (includeState && s && !normalizeLocationText(base).includes(normalizeLocationText(s))) {
    return base ? `${base}, ${s}` : s
  }
  return base
}

export function formatSubscriberLocation(sub, { language = 'en', includeState = false } = {}) {
  return formatLocationLabel(resolveSubscriberLocation(sub), { language, includeState })
}

export function districtLabelForKey(key, language = 'en') {
  const info = DISTRICT_BY_KEY.get(key)
  if (!info) return key || ''
  return language === 'ta' ? (info.ta || info.label) : info.label
}

export function locationCanonicalKey(loc = {}) {
  if (!loc) return ''
  const d = loc.districtKey || ''
  const v = loc.villageKey || ''
  const s = loc.stateKey || ''
  if (d && v) return `${d}:${v}`
  if (v) return `:${v}`
  if (d) return `${d}:`
  if (s) return `state:${s}`
  return ''
}

export function validatePrimaryFarmLocation(input = {}) {
  const raw = typeof input === 'string' ? input : (input?.raw || input?.locationRaw || '')
  const resolved = resolveLocationInput({
    raw,
    village: input?.village || '',
    district: input?.district || '',
    state: input?.state || '',
    pincode: input?.pincode || '',
    source: input?.source || 'manual',
  })
  if (resolved.hierarchyMismatch) {
    return {
      ok: false,
      needsLocation: false,
      needsDistrict: true,
      hierarchyMismatch: true,
      ambiguous: false,
      error: resolved.conflictDistrict
        ? `${resolved.conflictDistrict.label} belongs to ${resolved.conflictDistrict.stateLabel}, not ${resolved.state || 'selected state'}. Please choose a valid district.`
        : 'Selected district does not belong to the selected state.',
      resolved,
    }
  }
  const hasAnyPlace = Boolean(resolved.villageKey || resolved.districtKey || resolved.locationRaw)
  if (!hasAnyPlace) {
    return {
      ok: false,
      needsLocation: true,
      needsDistrict: true,
      ambiguous: false,
      error: 'Please enter your village / town and district.',
      resolved,
    }
  }
  if (resolved.confidence === 'ambiguous') {
    return {
      ok: false,
      needsLocation: false,
      needsDistrict: true,
      ambiguous: true,
      error: 'Multiple places match that name. Please select State and District.',
      resolved,
    }
  }
  if (!resolved.districtKey) {
    return {
      ok: false,
      needsLocation: false,
      needsDistrict: true,
      ambiguous: false,
      error: 'Please select a recognized district so area weather and outbreak alerts reach you.',
      resolved,
    }
  }
  return {
    ok: true,
    needsLocation: false,
    needsDistrict: false,
    ambiguous: false,
    error: '',
    resolved,
  }
}

/**
 * Resolves a User document's authoritative primary farm location, preferring
 * user.primaryFarmLocation when present and falling back to legacy user.village/district.
 */
export function resolvePrimaryFarmLocation(user = null) {
  if (!user || typeof user !== 'object') return null
  const pfl = user.primaryFarmLocation && typeof user.primaryFarmLocation === 'object' ? user.primaryFarmLocation : null
  const village = pfl?.village ?? user.village ?? ''
  const district = pfl?.district ?? user.district ?? ''
  const state = pfl?.state ?? user.state ?? ''
  const pincode = pfl?.pincode ?? user.pincode ?? ''
  const raw = pfl?.locationRaw || ''
  if (!village && !district && !state && !raw && !pfl?.districtKey && !pfl?.villageKey) {
    return null
  }
  const resolved = (pfl?.districtKey || pfl?.villageKey)
    ? resolveSubscriberLocation({
        ...pfl,
        village,
        district,
        state,
        pincode,
        locationRaw: raw,
        locationSource: pfl.source || pfl.locationSource || 'user_profile',
      })
    : resolveLocationInput({
        raw,
        village,
        district,
        state,
        pincode,
        source: pfl?.source || pfl?.locationSource || 'user_profile',
      })
  const hasKnown = Boolean(resolved.districtKey || resolved.villageKey)
  const confirmed = Boolean(hasKnown && (pfl?.confirmed === true || pfl?.confirmedByUser === true || pfl?.confirmationStatus === 'confirmed'))
  const provenance = !hasKnown
    ? 'unresolved'
    : confirmed
      ? 'confirmed'
      : 'legacy_declared'
  return {
    ...resolved,
    locationId: 'primary',
    role: 'primary',
    confirmed,
    provenance,
    confirmationSource: pfl?.confirmationSource || (confirmed ? 'user_profile' : 'legacy_profile'),
    confirmedAt: pfl?.confirmedAt || null,
    canonicalKey: locationCanonicalKey(resolved),
  }
}

export function resolveSecondaryAdvisoryLocations(subscriber = null, primaryLoc = null) {
  const list = Array.isArray(subscriber?.secondaryLocations) ? subscriber.secondaryLocations : []
  const primaryKey = primaryLoc ? locationCanonicalKey(primaryLoc) : ''
  const seen = new Set()
  const out = []
  for (const item of list) {
    if (!item || item.active === false) continue
    const resolved = (item.districtKey || item.villageKey)
      ? resolveSubscriberLocation({
          ...item,
          locationRaw: item.locationRaw || [item.village, item.district].filter(Boolean).join(', '),
          locationSource: item.source || item.locationSource || 'manual',
        })
      : resolveLocationInput({
          raw: item.locationRaw || item.raw || '',
          village: item.village || '',
          district: item.district || '',
          state: item.state || '',
          pincode: item.pincode || '',
          source: item.source || item.locationSource || 'manual',
        })
    if (!resolved.districtKey && !resolved.villageKey) continue
    const cKey = locationCanonicalKey(resolved)
    if (!cKey || (primaryKey && cKey === primaryKey) || seen.has(cKey)) continue
    seen.add(cKey)
    const cropMode = ['primary', 'custom', 'all_alerts'].includes(item.cropMode) ? item.cropMode : 'primary'
    out.push({
      ...resolved,
      locationId: String(item.locationId || `advloc-${out.length + 1}`),
      role: 'secondary',
      confirmed: item.confirmed !== false && Boolean(resolved.districtKey || resolved.villageKey),
      provenance: item.confirmed === false ? 'suggested' : 'confirmed',
      confirmedAt: item.confirmedAt || item.addedAt || null,
      cropMode,
      crops: Array.isArray(item.crops) ? [...item.crops] : [],
      cropKeys: Array.isArray(item.cropKeys) ? item.cropKeys.map(k => String(k || '').toLowerCase()).filter(Boolean) : [],
      allCropAlerts: item.allCropAlerts === true,
      canonicalKey: cKey,
      active: true,
    })
    if (out.length >= MAX_SECONDARY_ADVISORY_LOCATIONS) break
  }
  return out
}

/**
 * Combines authoritative primary farm location with up to 2 active secondary
 * advisory areas.
 * - Linked user with valid primary: user's primary is authoritative; any different
 *   historical subscriber string becomes `legacyLocationCandidate` for review.
 * - Linked user with incomplete/empty primary: DOES NOT auto-promote subscriber's
 *   stale string to confirmed primary (Rule 3); surfaces `legacyLocationCandidate`.
 * - Standalone unlinked guest subscriber / fixture: uses subscriber's own resolved
 *   location as legacy primary fallback so guest & unit-test contracts stay intact.
 */
export function resolveEffectiveAdvisoryLocations(user = null, subscriber = null) {
  const userPrimary = user ? resolvePrimaryFarmLocation(user) : null
  const hasValidUserPrimary = Boolean(userPrimary && (userPrimary.districtKey || userPrimary.villageKey))
  const subLoc = subscriber ? resolveSubscriberLocation(subscriber) : null
  const hasValidSubLoc = Boolean(subLoc && (subLoc.districtKey || subLoc.villageKey))

  const hasLinkedAccount = Boolean(user || subscriber?._enrichedFromUser || subscriber?.hasUserProfile)
  let primary = null
  if (hasValidUserPrimary) {
    primary = userPrimary
  } else if (!hasLinkedAccount && hasValidSubLoc) {
    primary = {
      ...subLoc,
      locationId: 'primary',
      role: 'primary',
      confirmed: subscriber?.location?.confirmed === true || Boolean(subLoc.districtKey),
      provenance: 'legacy_declared',
      canonicalKey: locationCanonicalKey(subLoc),
    }
  }

  const secondary = resolveSecondaryAdvisoryLocations(subscriber, primary)
  const effectiveLocations = [...(primary ? [primary] : []), ...secondary]

  let legacyLocationCandidate = null
  if (hasValidSubLoc) {
    const subKey = locationCanonicalKey(subLoc)
    const dismissedKey = subscriber?.dismissedLegacyLocationKey || ''
    const matchesPrimary = primary && primary.canonicalKey === subKey
    const matchesSecondary = secondary.some(s => s.canonicalKey === subKey)
    if (!matchesPrimary && !matchesSecondary && subKey && subKey !== dismissedKey && (hasLinkedAccount || !primary)) {
      legacyLocationCandidate = {
        ...subLoc,
        canonicalKey: subKey,
        label: formatLocationLabel(subLoc, { language: 'en' }),
        labelTa: formatLocationLabel(subLoc, { language: 'ta' }),
      }
    }
  }

  return {
    primary,
    secondary,
    effectiveLocations,
    legacyLocationCandidate,
  }
}

export function getMatchedAdvisoryLocations(effectiveLocations = [], filters = {}) {
  const targetLocations = normalizeLocationFilters(filters.locations || [])
  if (!targetLocations.length) return []
  const matched = []
  for (const loc of effectiveLocations || []) {
    if (!loc || (!loc.districtKey && !loc.villageKey)) continue
    const targetKeys = doesResolvedLocationMatchTargets(loc, targetLocations)
    if (targetKeys.length) {
      matched.push({
        ...loc,
        matchedTargetKeys: targetKeys,
      })
    }
  }
  return matched
}

export function matchesAdvisoryLocationsTarget(effectiveLocations = [], filters = {}) {
  const targetLocations = normalizeLocationFilters(filters.locations || [])
  if (!targetLocations.length) return (effectiveLocations || []).length > 0
  return getMatchedAdvisoryLocations(effectiveLocations, { locations: targetLocations }).length > 0
}

export function formatMatchedLocationLabel(matchedLocations = [], { language = 'en' } = {}) {
  const seen = new Set()
  const labels = []
  for (const loc of matchedLocations || []) {
    const label = formatLocationLabel(loc, { language })
    const key = normalizeLocationText(label)
    if (!label || seen.has(key)) continue
    seen.add(key)
    labels.push(label)
  }
  if (!labels.length) return ''
  return labels.join(' · ')
}
