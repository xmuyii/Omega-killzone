/// <reference types="vite/client" />
import * as Sentry from '@sentry/react';

export type BugSeverity = 'critical' | 'high' | 'later';

export interface MonitoringMatchContext {
  callsign?: string;
  mode?: string;
  mapId?: string;
  heroId?: string;
  roomId?: string;
  matchType?: 'menu' | 'solo' | 'multiplayer';
}

export interface DeviceDiagnostics {
  device: string;
  browser: string;
  screen: string;
  input: string;
  language: string;
  url: string;
  userAgent: string;
  match: MonitoringMatchContext;
  timestamp: string;
}

export interface BugReportPayload {
  severity: BugSeverity;
  whatHappened: string;
  expected: string;
  email?: string;
}

function sanitizeHttpUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed URLs
  }
  return '';
}

function normalizeGoatCounterEndpoint(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '/count';
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      return '';
    }
  }
  const cleanCode = trimmed
    .replace(/^https?:\/\//i, '')
    .replace(/\.goatcounter\.com.*$/i, '')
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanCode) return '';
  return `https://${cleanCode}.goatcounter.com/count`;
}

export const MONITORING_CONFIG = {
  sentryDsn: (import.meta.env.VITE_SENTRY_DSN || '').trim(),
  bugReportUrl: sanitizeHttpUrl(import.meta.env.VITE_BUG_REPORT_URL),
  discordUrl: sanitizeHttpUrl(import.meta.env.VITE_DISCORD_URL),
  supportEmail: (import.meta.env.VITE_SUPPORT_EMAIL || 'oyekumonster.support@gmail.com').trim(),
  goatCounterEndpoint: normalizeGoatCounterEndpoint(import.meta.env.VITE_GOATCOUNTER_CODE),
  cfAnalyticsToken: (import.meta.env.VITE_CF_ANALYTICS_TOKEN || '').trim(),
};

type WindowWithSentry = Window & {
  Sentry?: {
    captureException?: (err: unknown) => void;
    captureMessage?: (msg: string, level?: string) => void;
  };
};

function getCdnSentry() {
  if (typeof window === 'undefined') return undefined;
  return (window as WindowWithSentry).Sentry;
}

let isInitialized = false;
let isSentryActive = false;
let activeMatchContext: MonitoringMatchContext = { matchType: 'menu' };

function detectDeviceSummary(ua: string): string {
  if (/iPad|Tablet/i.test(ua)) return 'Tablet (iPadOS/Android)';
  if (/iPhone|iPod/i.test(ua)) return 'Mobile (iPhone / iOS)';
  if (/Android/i.test(ua)) return 'Mobile (Android)';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'Desktop (macOS)';
  if (/Windows/i.test(ua)) return 'Desktop (Windows)';
  if (/Linux/i.test(ua)) return 'Desktop (Linux)';
  return 'Unknown Device';
}

function detectBrowserSummary(ua: string): string {
  const edg = ua.match(/Edg\/([\d.]+)/);
  if (edg) return `Edge ${edg[1]}`;
  const fx = ua.match(/Firefox\/([\d.]+)/);
  if (fx) return `Firefox ${fx[1]}`;
  const cr = ua.match(/Chrome\/([\d.]+)/);
  if (cr) return `Chrome ${cr[1]}`;
  const saf = ua.match(/Version\/([\d.]+).*Safari/);
  if (saf) return `Safari ${saf[1]}`;
  return 'Web Browser';
}

export function initCrashAndAnalytics(): void {
  if (isInitialized || typeof window === 'undefined') return;
  isInitialized = true;

  // 1. Sentry Crash & Error Reporting
  if (MONITORING_CONFIG.sentryDsn) {
    try {
      Sentry.init({
        dsn: MONITORING_CONFIG.sentryDsn,
        environment: import.meta.env.MODE || 'production',
        release: import.meta.env.VITE_APP_VERSION || 'oyeku-killzone-0',
        tracesSampleRate: 0.1,
      });

      const ua = navigator.userAgent || '';
      Sentry.setTags({
        device_type: detectDeviceSummary(ua),
        browser_name: detectBrowserSummary(ua),
        touch_capable: navigator.maxTouchPoints > 0 ? 'yes' : 'no',
        viewport: `${window.innerWidth}x${window.innerHeight}`,
      });
      isSentryActive = true;
    } catch {
      // Never break game boot if monitoring initialization fails
    }
  }

  // 2. GoatCounter Visitor Analytics
  if (MONITORING_CONFIG.goatCounterEndpoint && !document.querySelector('script[data-goatcounter]')) {
    const gcScript = document.createElement('script');
    gcScript.async = true;
    gcScript.src = 'https://gc.zgo.at/count.js';
    gcScript.setAttribute('data-goatcounter', MONITORING_CONFIG.goatCounterEndpoint);
    document.head.appendChild(gcScript);
  }

  // 3. Cloudflare Web Analytics
  if (
    MONITORING_CONFIG.cfAnalyticsToken &&
    !document.querySelector('script[data-cf-beacon]')
  ) {
    const cfScript = document.createElement('script');
    cfScript.defer = true;
    cfScript.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    cfScript.setAttribute(
      'data-cf-beacon',
      JSON.stringify({ token: MONITORING_CONFIG.cfAnalyticsToken })
    );
    document.head.appendChild(cfScript);
  }
}

export function isSentryConfigured(): boolean {
  return isSentryActive || Boolean(getCdnSentry());
}

export function setMonitoringMatchContext(ctx: MonitoringMatchContext): void {
  activeMatchContext = { ...activeMatchContext, ...ctx };
  if (!isSentryActive) return;

  try {
    Sentry.setTag('match_type', ctx.matchType || 'menu');
    if (ctx.mode) Sentry.setTag('game_mode', ctx.mode);
    if (ctx.mapId) Sentry.setTag('map_id', ctx.mapId);
    if (ctx.heroId) Sentry.setTag('hero_id', ctx.heroId);
    Sentry.setContext('match', {
      matchType: ctx.matchType || 'menu',
      mode: ctx.mode || 'none',
      mapId: ctx.mapId || 'none',
      heroId: ctx.heroId || 'none',
      roomId: ctx.roomId || 'none',
    });
  } catch {
    // Ignore scope sync issues
  }
}

export function captureAppError(error: unknown, context?: Record<string, unknown>): void {
  const err = error instanceof Error ? error : new Error(String(error));
  if (isSentryActive) {
    try {
      Sentry.withScope((scope) => {
        if (context) {
          scope.setContext('extra_context', context);
        }
        Sentry.captureException(err);
      });
      return;
    } catch {
      // Ignore reporting errors
    }
  }
  try {
    getCdnSentry()?.captureException?.(err);
  } catch {
    // Ignore reporting errors
  }
}

export function getDeviceDiagnostics(): DeviceDiagnostics {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const hasTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  const w = typeof window !== 'undefined' ? window.innerWidth : 0;
  const h = typeof window !== 'undefined' ? window.innerHeight : 0;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  return {
    device: detectDeviceSummary(ua),
    browser: detectBrowserSummary(ua),
    screen: `${w}x${h} (DPR ${Number(dpr.toFixed(2))})`,
    input: hasTouch ? 'Touch + Pointer' : 'Keyboard & Mouse',
    language: typeof navigator !== 'undefined' ? navigator.language || 'en' : 'en',
    url:
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '',
    userAgent: ua,
    match: { ...activeMatchContext },
    timestamp: new Date().toISOString(),
  };
}

export function formatBugReportTemplate(payload: BugReportPayload): string {
  const diag = getDeviceDiagnostics();
  const severityLabel =
    payload.severity === 'critical'
      ? 'CRITICAL (Game cannot load or play)'
      : payload.severity === 'high'
      ? 'HIGH (Breaks gameplay)'
      : 'LATER (Minor / visual polish)';

  const matchLabel =
    diag.match.matchType === 'menu'
      ? 'Main Menu'
      : `${diag.match.matchType?.toUpperCase() || 'ARENA'} · Mode: ${diag.match.mode || '-'} · Map: ${diag.match.mapId || '-'} · Operator: ${diag.match.heroId || '-'}`;

  return [
    `[OYEKU KILLZONE 0 — BUG REPORT]`,
    `Priority: ${severityLabel}`,
    `What happened: ${payload.whatHappened.trim() || '(Describe what happened)'}`,
    `What you expected: ${payload.expected.trim() || '(Describe what you expected)'}`,
    `Device: ${diag.device} | ${diag.browser} | ${diag.screen} | ${diag.input}`,
    `Location: ${matchLabel}${diag.match.callsign ? ` | Callsign: ${diag.match.callsign}` : ''}`,
    payload.email?.trim() ? `Email (optional): ${payload.email.trim()}` : null,
    `Time: ${diag.timestamp}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildPrefilledFormUrl(baseUrl: string, payload: BugReportPayload): string {
  if (!baseUrl) return '';
  try {
    const url = new URL(baseUrl);
    const diag = getDeviceDiagnostics();
    url.searchParams.set('severity', payload.severity);
    if (payload.whatHappened.trim()) {
      url.searchParams.set('what_happened', payload.whatHappened.trim().slice(0, 500));
    }
    if (payload.expected.trim()) {
      url.searchParams.set('expected', payload.expected.trim().slice(0, 500));
    }
    url.searchParams.set(
      'device',
      `${diag.device} | ${diag.browser} | ${diag.screen} | ${diag.match.matchType || 'menu'}`
    );
    if (payload.email?.trim()) {
      url.searchParams.set('email', payload.email.trim());
    }
    return url.toString();
  } catch {
    return baseUrl;
  }
}

export function submitBugReportToSentry(payload: BugReportPayload): boolean {
  const diag = getDeviceDiagnostics();
  const level: Sentry.SeverityLevel =
    payload.severity === 'critical'
      ? 'error'
      : payload.severity === 'high'
      ? 'warning'
      : 'info';

  if (isSentryActive) {
    try {
      Sentry.withScope((scope) => {
        scope.setLevel(level);
        scope.setTag('bug_severity', payload.severity);
        scope.setTag('report_source', 'in_game_modal');
        if (payload.email?.trim()) {
          scope.setUser({ email: payload.email.trim(), username: diag.match.callsign });
        }
        scope.setContext('bug_report', {
          severity: payload.severity,
          whatHappened: payload.whatHappened.trim(),
          expected: payload.expected.trim(),
          device: diag.device,
          browser: diag.browser,
          screen: diag.screen,
          input: diag.input,
          match: diag.match,
        });
        Sentry.captureMessage(
          `Player Bug [${payload.severity.toUpperCase()}]: ${payload.whatHappened.trim().slice(0, 120)}`
        );
      });
      return true;
    } catch {
      return false;
    }
  }

  const cdnSentry = getCdnSentry();
  if (cdnSentry?.captureMessage) {
    try {
      cdnSentry.captureMessage(
        formatBugReportTemplate(payload),
        level
      );
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
