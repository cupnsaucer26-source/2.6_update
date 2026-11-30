import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const { sanitizeText, computeFingerprint, normalizeRoute, buildErrorEvent, trackServerError, trackFatalSync } = await import('../errorTracker.js');
const { HttpError, sendError } = await import('../http.js');

test('sanitizeText redacts URIs, Razorpay keys, emails, phones and query strings', () => {
  const dirty = 'Failed mongodb+srv://user:secret@cluster0.mongodb.net/sathyambio with rzp_live_AbCdEf123456 for cupnsaucer26@gmail.com +91 9876543210 /api/orders?token=abc';
  const clean = sanitizeText(dirty, 500);
  assert.equal(clean.includes('secret'), false);
  assert.equal(clean.includes('rzp_live_'), false);
  assert.equal(clean.includes('cupnsaucer26@gmail.com'), false);
  assert.equal(clean.includes('9876543210'), false);
  assert.equal(clean.includes('token=abc'), false);
});

test('normalizeRoute and computeFingerprint normalize dynamic IDs into stable fingerprints', () => {
  assert.equal(normalizeRoute('/api/orders/SAM-ORD-123456?foo=bar'), '/api/orders/:id');
  const fp1 = computeFingerprint({ category: 'backend_5xx', service: 'sathyam-backend', route: '/api/orders/SAM-ORD-111', errorCode: 'ERR_500', message: 'Timeout 123ms' });
  const fp2 = computeFingerprint({ category: 'backend_5xx', service: 'sathyam-backend', route: '/api/orders/SAM-ORD-999', errorCode: 'ERR_500', message: 'Timeout 999ms' });
  assert.equal(fp1, fp2);
  assert.equal(fp1.length, 24);
});

test('trackServerError and trackFatalSync write sanitized JSONL and atomic alert spool only for critical/high', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sathyam-obs-'));
  const prevLog = process.env.ERROR_LOG_PATH;
  const prevSpool = process.env.ALERT_SPOOL_DIR;
  process.env.ERROR_LOG_PATH = path.join(tmpDir, 'errors.jsonl');
  process.env.ALERT_SPOOL_DIR = path.join(tmpDir, 'spool');

  try {
    await trackServerError({ category: 'frontend', severity: 'warning', route: '/shop', message: 'Minor warning 9876543210' });
    assert.equal(fs.existsSync(process.env.ERROR_LOG_PATH), true);
    assert.equal(fs.existsSync(process.env.ALERT_SPOOL_DIR) ? fs.readdirSync(process.env.ALERT_SPOOL_DIR).length : 0, 0);

    await trackServerError({ category: 'payment', severity: 'critical', route: '/api/payments/verify', message: 'Order finalization error' });
    trackFatalSync(new Error('Fatal crash mongodb+srv://u:p@h/db'), 'uncaughtException');

    const lines = fs.readFileSync(process.env.ERROR_LOG_PATH, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].message.includes('9876543210'), false);
    assert.equal(lines[2].message.includes('u:p@h'), false);

    const spoolFiles = fs.readdirSync(process.env.ALERT_SPOOL_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('.tmp-'));
    assert.equal(spoolFiles.length, 2);
  } finally {
    if (prevLog === undefined) delete process.env.ERROR_LOG_PATH; else process.env.ERROR_LOG_PATH = prevLog;
    if (prevSpool === undefined) delete process.env.ALERT_SPOOL_DIR; else process.env.ALERT_SPOOL_DIR = prevSpool;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sendError tracks 500 errors but does not emit alerts for expected 4xx HttpError', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sathyam-http-'));
  const prevLog = process.env.ERROR_LOG_PATH;
  const prevSpool = process.env.ALERT_SPOOL_DIR;
  process.env.ERROR_LOG_PATH = path.join(tmpDir, 'errors.jsonl');
  process.env.ALERT_SPOOL_DIR = path.join(tmpDir, 'spool');

  const fakeRes = () => {
    const out = { statusCode: 200, body: null };
    return {
      status(code) { out.statusCode = code; return this; },
      json(payload) { out.body = payload; return this; },
      out,
    };
  };

  try {
    const r400 = fakeRes();
    sendError(r400, new HttpError(400, 'Bad input'), 'Validation');
    assert.equal(r400.out.statusCode, 400);
    assert.equal(fs.existsSync(process.env.ERROR_LOG_PATH), false);

    const r500 = fakeRes();
    sendError(r500, new Error('Unexpected crash'), 'Checkout', { path: '/api/orders', method: 'POST' });
    assert.equal(r500.out.statusCode, 500);
    assert.equal(fs.existsSync(process.env.ERROR_LOG_PATH), true);
    const spoolFiles = fs.readdirSync(process.env.ALERT_SPOOL_DIR).filter((f) => f.endsWith('.json'));
    assert.equal(spoolFiles.length, 1);
  } finally {
    if (prevLog === undefined) delete process.env.ERROR_LOG_PATH; else process.env.ERROR_LOG_PATH = prevLog;
    if (prevSpool === undefined) delete process.env.ALERT_SPOOL_DIR; else process.env.ALERT_SPOOL_DIR = prevSpool;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('e2e-master-suite hard refuses running against production sathyambio or Atlas URI', () => {
  const suitePath = path.join(repoRoot, 'tests/e2e-master-suite.mjs');
  assert.throws(() => {
    execFileSync(process.execPath, [suitePath], {
      env: { ...process.env, NODE_ENV: 'test', RUN_ISOLATED_DB_TESTS: '1', ALLOW_DESTRUCTIVE_E2E: '1', MONGODB_URI: 'mongodb://127.0.0.1:27017/sathyambio' },
      stdio: 'pipe',
    });
  }, /SAFETY ABORT/);

  assert.throws(() => {
    execFileSync(process.execPath, [suitePath], {
      env: { ...process.env, NODE_ENV: 'test', RUN_ISOLATED_DB_TESTS: '1', ALLOW_DESTRUCTIVE_E2E: '1', MONGODB_URI: 'mongodb+srv://u:p@cluster0.mongodb.net/sathyambio_e2e_1' },
      stdio: 'pipe',
    });
  }, /SAFETY ABORT/);
});
