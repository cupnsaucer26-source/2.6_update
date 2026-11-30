/**
 * Sanitized real-time error tracking & async alert spooling.
 *
 * Writes strict allowlisted events to:
 *   1. Local JSONL file (`ERROR_LOG_PATH`, rotated via logrotate)
 *   2. Separate MongoDB observability DB (`OBS_MONGODB_URI` -> `sathyam_observability.errorevents`, 30d TTL)
 *   3. Atomic alert spool files (`ALERT_SPOOL_DIR`) for `critical`/`high` events so
 *      an independent systemd dispatcher delivers emails outside Express's lifecycle.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';

const RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const ALLOWED_SEVERITIES = new Set(['critical', 'high', 'warning']);
const ALLOWED_CATEGORIES = new Set(['fatal', 'backend_5xx', 'db', 'payment', 'webhook', 'whatsapp', 'frontend', 'synthetic']);

let obsConn = null;
let obsModel = null;
let obsConnecting = null;
let hooksInstalled = false;

export function sanitizeText(value, maxLen = 400) {
  let s = String(value ?? '');
  if (!s) return '';
  s = s
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`<>]+/gi, '[REDACTED_URI]')
    .replace(/rzp_(?:live|test)_[A-Za-z0-9]+/g, '[REDACTED_RZP_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(key_secret|password|secret|token|authorization)\s*[:=]\s*[^\s,;'"`]+/gi, '$1=[REDACTED]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b/g, '[REDACTED_PHONE]')
    .replace(/\?[^\s"'`]+/g, '');
  if (s.length > maxLen) s = s.slice(0, maxLen) + '…';
  return s.trim();
}

export function normalizeRoute(rawRoute) {
  const clean = String(rawRoute || '/').split('?')[0].trim() || '/';
  return clean
    .replace(/\/[0-9a-f]{24}(?=\/|$)/gi, '/:id')
    .replace(/\/(?:sb-|ord-|SAM-ORD-|rcpt-|USR-|TKT-|tkt-|order_|pay_|evt_)[A-Za-z0-9_-]+/g, '/:id')
    .replace(/\/\d+(?=\/|$)/g, '/:num')
    .slice(0, 160);
}

export function computeFingerprint({ category = 'backend_5xx', service = 'sathyam-backend', route = '/', errorCode = '', message = '' }) {
  const normalizedMsg = sanitizeText(message, 140)
    .replace(/\b[0-9a-f]{8,}\b/gi, ':hex')
    .replace(/\d+/g, ':n');
  const raw = `${category}|${service}|${normalizeRoute(route)}|${String(errorCode || '').slice(0, 48)}|${normalizedMsg}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export function buildErrorEvent(input = {}) {
  const now = new Date();
  const severity = ALLOWED_SEVERITIES.has(input.severity) ? input.severity : 'warning';
  const category = ALLOWED_CATEGORIES.has(input.category) ? input.category : 'backend_5xx';
  const service = sanitizeText(input.service || 'sathyam-backend', 48) || 'sathyam-backend';
  const route = normalizeRoute(input.route || '/');
  const errorCode = sanitizeText(input.errorCode || '', 64);
  const safeMessage = sanitizeText(input.message || 'Unknown error', 400);
  const safeStack = sanitizeText(input.stack || '', 1000);
  const fingerprint = computeFingerprint({ category, service, route, errorCode, message: safeMessage });

  return {
    eventId: `err-${crypto.randomUUID()}`,
    fingerprint,
    category,
    severity,
    service,
    route,
    method: sanitizeText(input.method || '', 12).toUpperCase(),
    statusCode: Number.isInteger(input.statusCode) ? input.statusCode : Number(input.statusCode) || 0,
    errorCode,
    message: safeMessage,
    stack: safeStack,
    requestId: sanitizeText(input.requestId || '', 64),
    release: sanitizeText(process.env.APP_RELEASE || 'production', 48),
    occurredAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + RETENTION_DAYS * DAY_MS),
  };
}

function appendJsonlSync(event) {
  const logPath = String(process.env.ERROR_LOG_PATH || '').trim();
  if (!logPath) return;
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const row = { ...event, expiresAt: event.expiresAt instanceof Date ? event.expiresAt.toISOString() : event.expiresAt };
    fs.appendFileSync(logPath, JSON.stringify(row) + '\n', { encoding: 'utf8', mode: 0o640 });
  } catch {
    // Non-fatal: observability must never crash production request handling.
  }
}

function enqueueSpoolSync(event) {
  if (event.severity !== 'critical' && event.severity !== 'high') return;
  const spoolDir = String(process.env.ALERT_SPOOL_DIR || '').trim();
  if (!spoolDir) return;
  try {
    fs.mkdirSync(spoolDir, { recursive: true });
    const fileBase = `${Date.now()}-${event.eventId}.json`;
    const tmpPath = path.join(spoolDir, `.tmp-${fileBase}`);
    const finalPath = path.join(spoolDir, fileBase);
    const payload = {
      ...event,
      expiresAt: event.expiresAt instanceof Date ? event.expiresAt.toISOString() : event.expiresAt,
      enqueuedAt: new Date().toISOString(),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload), { encoding: 'utf8', mode: 0o640 });
    fs.renameSync(tmpPath, finalPath);
  } catch {
    // Non-fatal fallback
  }
}

async function getObservabilityModel() {
  const uri = String(process.env.OBS_MONGODB_URI || '').trim();
  if (!uri) return null;
  if (obsModel && obsConn?.readyState === 1) return obsModel;
  if (obsConnecting) return obsConnecting;

  obsConnecting = (async () => {
    try {
      const conn = mongoose.createConnection(uri, {
        serverSelectionTimeoutMS: 3000,
        socketTimeoutMS: 5000,
        maxPoolSize: 3,
      });
      await conn.asPromise();
      const schema = new mongoose.Schema(
        {
          eventId: String,
          fingerprint: String,
          category: String,
          severity: String,
          service: String,
          route: String,
          method: String,
          statusCode: Number,
          errorCode: String,
          message: String,
          stack: String,
          requestId: String,
          release: String,
          occurredAt: Date,
          expiresAt: Date,
        },
        { strict: false, versionKey: false, collection: 'errorevents' }
      );
      schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      schema.index({ fingerprint: 1, occurredAt: -1 });
      schema.index({ severity: 1, occurredAt: -1 });
      const model = conn.model('ErrorEvent', schema);
      await model.createIndexes().catch(() => {});
      obsConn = conn;
      obsModel = model;
      return model;
    } catch {
      return null;
    } finally {
      obsConnecting = null;
    }
  })();
  return obsConnecting;
}

export async function trackServerError(input = {}) {
  const event = buildErrorEvent(input);
  appendJsonlSync(event);
  enqueueSpoolSync(event);

  try {
    const Model = await getObservabilityModel();
    if (Model) {
      await Model.create({ ...event, occurredAt: new Date(event.occurredAt) });
    }
  } catch {
    // Non-fatal: JSONL and spool already captured it safely.
  }
  return event;
}

export function trackFatalSync(err, origin = 'uncaughtException') {
  const event = buildErrorEvent({
    category: 'fatal',
    severity: 'critical',
    service: 'sathyam-backend',
    route: `/_process/${origin}`,
    statusCode: 500,
    errorCode: err?.code || origin,
    message: err?.message || String(err || origin),
    stack: err?.stack || '',
  });
  appendJsonlSync(event);
  enqueueSpoolSync(event);
  return event;
}

export function initErrorTracking() {
  if (hooksInstalled) return;
  hooksInstalled = true;

  // uncaughtExceptionMonitor runs synchronously without blocking Node's non-zero crash exit.
  process.on('uncaughtExceptionMonitor', (err, origin) => {
    trackFatalSync(err, origin || 'uncaughtException');
  });

  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason || 'Unhandled rejection'));
    trackServerError({
      category: 'fatal',
      severity: 'critical',
      service: 'sathyam-backend',
      route: '/_process/unhandledRejection',
      statusCode: 500,
      errorCode: err?.code || 'UNHANDLED_REJECTION',
      message: err.message,
      stack: err.stack || '',
    }).catch(() => {});
  });
}

export async function closeObservabilityConnection() {
  if (obsConn) {
    await obsConn.close().catch(() => {});
    obsConn = null;
    obsModel = null;
  }
}
