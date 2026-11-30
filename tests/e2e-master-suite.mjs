/**
 * Master Automated End-to-End Suite (Strictly Isolated Disposable DB Only)
 *
 * Safety Locks (enforced before importing app or connecting to MongoDB):
 *   1. Requires NODE_ENV=test, RUN_ISOLATED_DB_TESTS=1, ALLOW_DESTRUCTIVE_E2E=1
 *   2. Requires DISABLE_DOTENV=1 and an explicit MONGODB_URI pointing ONLY to
 *      localhost/127.0.0.1 with database name prefixed `sathyambio_e2e_`.
 *   3. Refuses `sathyambio` production DB and any `.mongodb.net` Atlas host.
 *   4. Binds an ephemeral `127.0.0.1:0` loopback port (never touches port 5000).
 *   5. Uses only disposable test users & drops ONLY the disposable DB on exit.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function assertSafetyLocks() {
  if (process.env.NODE_ENV !== 'test' || process.env.RUN_ISOLATED_DB_TESTS !== '1' || process.env.ALLOW_DESTRUCTIVE_E2E !== '1') {
    throw new Error('SAFETY ABORT: E2E suite requires NODE_ENV=test RUN_ISOLATED_DB_TESTS=1 ALLOW_DESTRUCTIVE_E2E=1.');
  }
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) {
    throw new Error('SAFETY ABORT: Explicit isolated MONGODB_URI (database prefixed sathyambio_e2e_) is required.');
  }
  if (/mongodb\+srv:|mongodb\.net/i.test(uri)) {
    throw new Error('SAFETY ABORT: Refusing to run destructive E2E suite against Atlas / remote cluster.');
  }
  const parsed = new URL(uri.replace(/^mongodb:\/\//, 'http://'));
  const host = parsed.hostname.toLowerCase();
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(`SAFETY ABORT: Refusing non-local MongoDB host "${host}".`);
  }
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!dbName.startsWith('sathyambio_e2e_') || dbName === 'sathyambio') {
    throw new Error(`SAFETY ABORT: Database name "${dbName}" must start with "sathyambio_e2e_".`);
  }
  return dbName;
}

const disposableDbName = assertSafetyLocks();

// Force safe isolated environment BEFORE importing server modules.
process.env.DISABLE_DOTENV = '1';
process.env.ORDER_WHATSAPP_MESSAGES = 'off';
process.env.OTP_RATE_LIMITS = 'off';
process.env.TRUSTED_PROXY_HOPS = '1';
process.env.AUTH_TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');
process.env.OTP_HASH_SECRET = process.env.OTP_HASH_SECRET || crypto.randomBytes(32).toString('hex');
process.env.RAZORPAY_KEY_ID = 'rzp_test_e2e_mock';
process.env.RAZORPAY_KEY_SECRET = 'e2e_mock_razorpay_secret_12345';
process.env.RAZORPAY_WEBHOOK_SECRET = 'e2e_mock_webhook_secret_67890';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sathyam-e2e-'));
process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');
process.env.ERROR_LOG_PATH = path.join(tmpDir, 'errors.jsonl');
process.env.ALERT_SPOOL_DIR = path.join(tmpDir, 'spool');

import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const serverRequire = createRequire(new URL('../server/package.json', import.meta.url));
const mongoose = (await import(pathToFileURL(serverRequire.resolve('mongoose')).href)).default;
const { db, connectDB } = await import('../server/db.js');
const { signToken, hashPassword } = await import('../server/security.js');
const { closeObservabilityConnection } = await import('../server/errorTracker.js');
const { default: app } = await import('../server/server.js');

async function request(baseUrl, pathname, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}

async function runMasterE2ESuite() {
  const start = Date.now();
  let server = null;
  let passed = 0;
  let total = 0;

  function check(cond, name) {
    total++;
    assert.ok(cond, name);
    passed++;
    console.log(`  ✔ [PASS] ${name}`);
  }

  console.log(`=== SATHYAM AGRO MART ISOLATED E2E SUITE (db=${disposableDbName}) ===`);
  try {
    await connectDB();
    server = await new Promise((resolve) => {
      const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Health & Public Storefront Catalog
    const health = await request(baseUrl, '/api/health');
    check(health.status === 200 && health.json?.database === 'connected', 'Health endpoint reports connected DB');

    const catalogOpts = await request(baseUrl, '/api/catalog-options');
    check(catalogOpts.status === 200 && catalogOpts.json?.success === true, 'Catalog options endpoint returns 200');

    // 2. Disposable Admin & Farmer Setup + Auth Enforcement
    async function makeDisposableUser(role, name, phone, passwordPlain, sessionId) {
      const user = await db.createUser({
        name,
        phone,
        email: `${role}-${Date.now()}@example.invalid`,
        role,
        password: passwordPlain,
        status: 'active',
      });
      await db.setUserSessionId(user.id, sessionId);
      const stored = await db.getUserById(user.id, { includePassword: true });
      const token = signToken(user.id, stored.password, sessionId);
      return { user, token };
    }

    const { token: adminToken } = await makeDisposableUser('admin', 'E2E Admin', '9000011111', 'E2eAdmin#2026!', 'e2e-admin-sess');
    const { token: farmerToken } = await makeDisposableUser('farmer', 'E2E Farmer', '9000022222', 'E2eFarmer#2026!', 'e2e-farmer-sess');

    const meAdmin = await request(baseUrl, '/api/auth/me', { headers: { Authorization: `Bearer ${adminToken}` } });
    check(meAdmin.status === 200 && meAdmin.json?.data?.role === 'admin', 'Disposable admin token authenticated');

    const deniedAdmin = await request(baseUrl, '/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${farmerToken}` },
      body: { name: 'Should Fail', price: 10 },
    });
    check(deniedAdmin.status === 403, 'Farmer role rejected from admin product creation (403)');

    // 3. Admin Product Lifecycle & Validation
    const badProd = await request(baseUrl, '/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {},
    });
    check(badProd.status === 400, 'Empty product rejected with 400');

    const created = await request(baseUrl, '/api/products', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: 'E2E Bio Booster',
        category: 'Bio-Stimulant',
        price: 250,
        originalPrice: 300,
        mrp: 300,
        stock: 25,
        gstRate: 5,
        packSizes: ['500 ml'],
        selectedPack: '500 ml',
        online: true,
        visibility: 'both',
      },
    });
    check(created.status === 201 || (created.status === 200 && created.json?.success), 'Admin created isolated product');
    const prodId = created.json?.data?.id;
    check(!!prodId, `Created product ID present: ${prodId}`);

    // 4. Server-Side Priced COD Order Lifecycle & Tracking
    const codOrder = await request(baseUrl, '/api/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${farmerToken}` },
      body: {
        customerName: 'E2E Farmer',
        customerPhone: '9000022222',
        doorNo: '12',
        street: 'Test Street',
        area: 'Test Area',
        taluk: 'Erode',
        district: 'Erode',
        state: 'Tamil Nadu',
        pincode: '638001',
        items: [{ id: prodId, qty: 2, selectedPack: '500 ml', price: 1 }], // Client-tampered price=1 must be ignored
      },
    });
    check(codOrder.status === 200 && codOrder.json?.success === true, 'COD order created via server pricing');
    check(codOrder.json?.data?.subtotal === 500, 'Server ignored tampered client price (subtotal=500, not 2)');

    const myOrders = await request(baseUrl, '/api/orders', { headers: { Authorization: `Bearer ${farmerToken}` } });
    check(myOrders.status === 200 && myOrders.json?.data?.some((o) => o.id === codOrder.json.data.id), 'Farmer tracks placed order');

    // 5. Razorpay Cryptography & Webhook Idempotency
    const tooSmall = await request(baseUrl, '/api/create-order', { method: 'POST', body: { amount: 50 } });
    check(tooSmall.status === 400, 'Razorpay minimum charge (<100 paise) rejected with 400');

    const badSig = await request(baseUrl, '/api/payments/verify', {
      method: 'POST',
      body: { razorpay_order_id: 'order_e2e_1', razorpay_payment_id: 'pay_e2e_1', razorpay_signature: 'deadbeef' },
    });
    check(badSig.status === 400, 'Tampered Razorpay signature rejected with 400');

    const badWebhook = await request(baseUrl, '/api/payments/webhook', {
      method: 'POST',
      headers: { 'x-razorpay-signature': 'invalid_sig', 'x-razorpay-event-id': 'evt_e2e_bad' },
      body: { event: 'payment.captured' },
    });
    check(badWebhook.status === 400, 'Invalid Razorpay webhook signature rejected with 400');

    const whPayload = JSON.stringify({ event: 'order.paid', payload: { payment: { entity: { id: 'pay_e2e_wh', order_id: 'order_e2e_wh' } } } });
    const whSig = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(whPayload).digest('hex');
    const wh1 = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig, 'x-razorpay-event-id': 'evt_e2e_unique_1' },
      body: whPayload,
    });
    const wh1Json = await wh1.json();
    check(wh1.status === 200 && wh1Json.success === true, 'Valid signed Razorpay webhook processed');

    const wh2 = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': whSig, 'x-razorpay-event-id': 'evt_e2e_unique_1' },
      body: whPayload,
    });
    const wh2Json = await wh2.json();
    check(wh2.status === 200 && wh2Json.deduplicated === true, 'Duplicate Razorpay webhook event idempotently deduplicated');

    // 6. Frontend Error Telemetry Endpoint & Product Delete Cleanup
    const telemetryOk = await request(baseUrl, '/api/telemetry/client-error', {
      method: 'POST',
      body: { type: 'window_error', message: 'E2E synthetic UI error', route: '/shop', line: 42 },
    });
    check(telemetryOk.status === 202 && telemetryOk.json?.success === true, 'Client error telemetry accepted (202)');

    const telemetryBig = await request(baseUrl, '/api/telemetry/client-error', {
      method: 'POST',
      body: { type: 'window_error', message: 'X'.repeat(9000) },
    });
    check(telemetryBig.status === 413, 'Oversized client telemetry payload (>8KB) rejected (413)');

    const delProd = await request(baseUrl, `/api/products/${prodId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    check(delProd.status === 200 && delProd.json?.success === true, 'Created product deleted cleanly');

    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`\nALL ${passed}/${total} ISOLATED E2E CHECKS PASSED (${elapsed}s)`);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection?.readyState === 1) {
      await mongoose.connection.dropDatabase().catch(() => {});
      await mongoose.disconnect().catch(() => {});
    }
    await closeObservabilityConnection().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runMasterE2ESuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('E2E SUITE FAILED:', err);
    process.exit(1);
  });
