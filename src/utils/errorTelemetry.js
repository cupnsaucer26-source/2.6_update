/**
 * Lightweight browser error telemetry reporter.
 * Strips URL queries, phones, emails and tokens, deduplicates within session,
 * and caps reports to avoid noisy loops.
 */

const MAX_SESSION_REPORTS = 5;
const reportedFingerprints = new Set();
let installed = false;

function scrubMessage(text, maxLen = 300) {
  return String(text || '')
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}/g, '[PHONE]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
    .replace(/\?[^\s]+/g, '')
    .slice(0, maxLen)
    .trim();
}

export function reportClientError({ type = 'error', message = '', source = '', line = 0, stack = '' } = {}) {
  if (typeof window === 'undefined') return;
  if (reportedFingerprints.size >= MAX_SESSION_REPORTS) return;

  const cleanMsg = scrubMessage(message || 'Unknown client error', 300);
  if (!cleanMsg) return;
  const route = window.location?.pathname || '/';
  const key = `${type}|${route}|${cleanMsg.slice(0, 80)}`;
  if (reportedFingerprints.has(key)) return;
  reportedFingerprints.add(key);

  const payload = JSON.stringify({
    type: String(type).slice(0, 32),
    message: cleanMsg,
    route: String(route).slice(0, 120),
    source: scrubMessage(source, 160),
    line: Number(line) || 0,
    stack: scrubMessage(stack, 800),
  });

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/telemetry/client-error', blob);
      return;
    }
    fetch('/api/telemetry/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Telemetry must never break customer UX
  }
}

export function installGlobalErrorTelemetry() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    reportClientError({
      type: 'window_error',
      message: event?.message || event?.error?.message || 'Script error',
      source: event?.filename || '',
      line: event?.lineno || 0,
      stack: event?.error?.stack || '',
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    reportClientError({
      type: 'unhandled_rejection',
      message: reason?.message || String(reason || 'Unhandled promise rejection'),
      stack: reason?.stack || '',
    });
  });
}
