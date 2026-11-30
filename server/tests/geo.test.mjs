// The optional GPS point on a delivery address. Run from server/: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanGeo, mapsUrl } from '../geo.js';

test('a point in India is kept, rounded, with its accuracy', () => {
  const geo = cleanGeo({ lat: '10.6583451234', lng: 77.0081239876, accuracy: 18.6 });
  assert.equal(geo.lat, 10.658345);
  assert.equal(geo.lng, 77.008124);
  assert.equal(geo.accuracy, 19);
  assert.ok(!Number.isNaN(Date.parse(geo.capturedAt)));
});

test('no point, or a broken one, is simply not kept', () => {
  for (const value of [undefined, null, '', 'x', {}, { lat: 'a', lng: 77 }, { lat: 10 }, { lat: NaN, lng: 77 }]) {
    assert.equal(cleanGeo(value), null);
  }
});

test('points outside India are refused', () => {
  assert.equal(cleanGeo({ lat: 51.5, lng: -0.12 }), null); // London
  assert.equal(cleanGeo({ lat: 0, lng: 0 }), null);
  assert.equal(cleanGeo({ lat: 13.08, lng: 120 }), null);
});

test('a missing or odd accuracy is null, a huge one is capped', () => {
  assert.equal(cleanGeo({ lat: 11, lng: 78 }).accuracy, null);
  assert.equal(cleanGeo({ lat: 11, lng: 78, accuracy: -5 }).accuracy, null);
  assert.equal(cleanGeo({ lat: 11, lng: 78, accuracy: 9e9 }).accuracy, 100000);
});

test('only the coordinates reach the stored point', () => {
  const geo = cleanGeo({ lat: 11, lng: 78, accuracy: 5, extra: '<script>' });
  assert.deepEqual(Object.keys(geo).sort(), ['accuracy', 'capturedAt', 'lat', 'lng']);
});

test('maps link', () => {
  assert.equal(mapsUrl({ lat: 10.5, lng: 77.25 }), 'https://www.google.com/maps/search/?api=1&query=10.5,77.25');
  assert.equal(mapsUrl(null), '');
});

test('visitor location report: kept only with a proper id and a point in India', async () => {
  const { cleanVisitorPing } = await import('../geo.js');
  const ok = cleanVisitorPing({ visitorId: 'v_1a2b3c4d5e', geo: { lat: 11, lng: 77, accuracy: 30 }, page: '/products', lang: 'ta' });
  assert.equal(ok.visitorId, 'v_1a2b3c4d5e');
  assert.equal(ok.geo.lat, 11);
  assert.equal(ok.page, '/products');
  assert.equal(ok.lang, 'ta');
  assert.equal(cleanVisitorPing({ visitorId: 'short', geo: { lat: 11, lng: 77 } }), null);
  assert.equal(cleanVisitorPing({ visitorId: 'bad id with spaces', geo: { lat: 11, lng: 77 } }), null);
  assert.equal(cleanVisitorPing({ visitorId: 'v_1a2b3c4d5e', geo: { lat: 51.5, lng: -0.1 } }), null);
  assert.equal(cleanVisitorPing({ visitorId: 'v_1a2b3c4d5e' }), null);
  const odd = cleanVisitorPing({ visitorId: 'v_1a2b3c4d5e', geo: { lat: 11, lng: 77 }, page: 'https://evil.example', lang: 'xx' });
  assert.equal(odd.page, '/');
  assert.equal(odd.lang, 'en');
});

test('reverseGeocodeCoordinates handles All-India LGD resolution, Delhi disambiguation, HMAC cache & failure safety', async () => {
  const { reverseGeocodeCoordinates, hmacGridCacheKey } = await import('../geo.js');
  const kvStore = new Map();
  let nominatimCalls = 0;

  // 1. Key determinism & grid snap (~1km precision) without exposing coordinates.
  const k1 = hmacGridCacheKey(13.0067, 80.2571, 'test-secret');
  const k2 = hmacGridCacheKey(13.0068, 80.2572, 'test-secret');
  assert.equal(k1, k2);
  assert.doesNotMatch(k1, /13\.00|80\.25/);

  // 2. Punjab address keeps full Indian State (not truncated to Other) & caches hits.
  const pbFetch = async () => {
    nominatimCalls += 1;
    return {
      ok: true,
      json: async () => ({
        address: { town: 'Jagraon', state_district: 'Ludhiana District', state: 'Punjab', postcode: '142026', country_code: 'in' },
      }),
    };
  };
  const firstPb = await reverseGeocodeCoordinates({
    lat: 30.7851, lng: 75.4751, secret: 'test-secret', minGapMs: 0,
    kvGet: async k => kvStore.get(k) || null,
    kvSet: async (k, v) => kvStore.set(k, v),
    fetchImpl: pbFetch,
  });
  assert.equal(firstPb.invalid, false);
  assert.equal(firstPb.cached, false);
  assert.equal(firstPb.resolved.stateKey, 'punjab');
  assert.equal(firstPb.resolved.state, 'Punjab');
  assert.equal(firstPb.resolved.districtKey, 'ludhiana');
  assert.equal(firstPb.resolved.village, 'Jagraon');
  assert.equal(firstPb.resolved.lat, undefined);
  assert.equal(firstPb.resolved.lng, undefined);

  const cachedPb = await reverseGeocodeCoordinates({
    lat: 30.7852, lng: 75.4752, secret: 'test-secret', minGapMs: 0,
    kvGet: async k => kvStore.get(k) || null,
    kvSet: async (k, v) => kvStore.set(k, v),
    fetchImpl: pbFetch,
  });
  assert.equal(cachedPb.cached, true);
  assert.equal(nominatimCalls, 1);

  // 3. Generic New Delhi without explicit state_district flags needsDistrict: true instead of forcing central district.
  const dlRes = await reverseGeocodeCoordinates({
    lat: 28.6139, lng: 77.2090, secret: 'test-secret', minGapMs: 0,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ address: { city: 'New Delhi', state: 'National Capital Territory of Delhi', country_code: 'in' } }),
    }),
  });
  assert.equal(dlRes.resolved.stateKey, 'delhi');
  assert.equal(dlRes.resolved.districtKey, null);
  assert.equal(dlRes.resolved.needsDistrict, true);

  // 4. Upstream 429 rate-limit or network failure returns geocodeUnavailable: true safely & invalid coords return invalid: true.
  const errRes = await reverseGeocodeCoordinates({
    lat: 11.748, lng: 79.771, secret: 'test-secret', minGapMs: 0,
    fetchImpl: async () => ({ ok: false, status: 429 }),
  });
  assert.equal(errRes.geocodeUnavailable, true);
  assert.equal(errRes.resolved, null);

  const badCoord = await reverseGeocodeCoordinates({ lat: 51.5, lng: -0.1, secret: 'test-secret', minGapMs: 0 });
  assert.equal(badCoord.invalid, true);
});

test('Client GPS fallback resilience (Stage 1 timeout -> Stage 2 low accuracy; permission denied never retries) & proxy cache', async () => {
  const { currentPosition, advisoryAddressAt } = await import('../../src/storefront/location.js');
  const { reverseGeocodeAndCache } = await import('../../src/storefront/locationCache.js');

  // 1. Timeout (code 3) on Stage 1 high accuracy falls back automatically to enableHighAccuracy: false.
  const calls = [];
  const point = await currentPosition({
    isSupported: true,
    geolocation: {
      getCurrentPosition: (_ok, err, opts) => {
        calls.push(opts);
        if (opts.enableHighAccuracy) err({ code: 3 });
        else _ok({ coords: { latitude: 11.748, longitude: 79.771, accuracy: 85 } });
      },
    },
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].enableHighAccuracy, true);
  assert.equal(calls[1].enableHighAccuracy, false);
  assert.equal(point.lat, 11.748);

  // 2. Permission denied (code 1) stops immediately without retrying Stage 2.
  const deniedCalls = [];
  await assert.rejects(
    currentPosition({
      isSupported: true,
      geolocation: {
        getCurrentPosition: (_ok, err, opts) => {
          deniedCalls.push(opts);
          err({ code: 1 });
        },
      },
    }),
    /blocked/i,
  );
  assert.equal(deniedCalls.length, 1);

  // 3. advisoryAddressAt sends POST /api/geo/reverse JSON body (never lat/lng in URL) & preserves village/stateKey in cache.
  let seenUrl = '';
  let seenMethod = '';
  let seenBody = '';
  const mem = new Map();
  const store = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  };
  const rev = await reverseGeocodeAndCache(
    { lat: 10.766, lng: 76.654, accuracy: 30 },
    {
      visitorId: 'vis_gps_1',
      storage: store,
      reverseGeocode: pt => advisoryAddressAt({
        ...pt,
        fetchImpl: async (url, init) => {
          seenUrl = url;
          seenMethod = init.method;
          seenBody = init.body;
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: {
                state: 'Kerala',
                stateKey: 'kerala',
                district: 'Palakkad',
                districtKey: 'palakkad',
                districtLookupKey: 'kerala:palakkad',
                village: 'Ottapalam',
                locationLevel: 'settlement',
                settlementType: 'curated_town',
                needsDistrict: false,
                source: 'gps_reverse',
              },
            }),
          };
        },
      }),
    },
  );
  assert.equal(seenUrl, '/api/geo/reverse');
  assert.equal(seenMethod, 'POST');
  assert.doesNotMatch(seenUrl, /lat|10\.76/);
  assert.match(seenBody, /10\.766/);
  assert.equal(rev.geocodeFailed, false);
  assert.equal(rev.resolved.stateKey, 'kerala');
  assert.equal(rev.resolved.districtKey, 'palakkad');
  assert.equal(rev.resolved.village, 'Ottapalam');
});
