import { Platform } from 'react-native';

// Where a new business came from. The first visit to the app on this browser is remembered (site, page,
// the site that sent them, and any utm_* tags), and signup() saves it on the business as
// data.signupAttribution, together with how they joined. The console's "How businesses joined" reads it.
// The fyll.app landing page passes its own visitor's tags and referrer along as fy_* parameters, so a
// visitor who came from Instagram to fyll.app and then clicked through still shows as Instagram.

const STORAGE_KEY = 'fyll_first_visit_v1';

export type FirstVisit = {
  at: string;
  host: string;
  path: string;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
};

const clip = (value: string | null | undefined, max = 300) => {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const readStored = (): FirstVisit | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FirstVisit) : null;
  } catch {
    return null;
  }
};

// Called once when the app loads. Keeps the first visit; later visits don't overwrite it.
export function captureFirstVisit(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    if (readStored()) return;
    const url = new URL(window.location.href);
    const params = url.searchParams;
    const ownHost = url.host;
    const rawReferrer = clip(params.get('fy_ref')) ?? clip(document.referrer);
    // Our own pages sending people around isn't a source.
    const referrer = rawReferrer && !rawReferrer.includes(ownHost) ? rawReferrer : null;
    const visit: FirstVisit = {
      at: new Date().toISOString(),
      host: ownHost,
      path: url.pathname,
      referrer,
      utmSource: clip(params.get('utm_source') ?? params.get('fy_source'), 100),
      utmMedium: clip(params.get('utm_medium') ?? params.get('fy_medium'), 100),
      utmCampaign: clip(params.get('utm_campaign') ?? params.get('fy_campaign'), 100),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(visit));
  } catch {
    // Private mode or blocked storage: nothing to remember.
  }
}

export type SignupMethod = 'invite' | 'free_signup' | 'services_signup' | 'app';

// What signup() saves on the new business.
export function buildSignupAttribution(method: SignupMethod): Record<string, unknown> {
  const base: Record<string, unknown> = {
    method,
    platform: Platform.OS,
    signedUpAt: new Date().toISOString(),
  };
  if (Platform.OS !== 'web' || typeof window === 'undefined') return base;
  const first = readStored();
  return {
    ...base,
    signupHost: window.location.host,
    signupPath: window.location.pathname,
    ...(first ? { firstVisit: first } : {}),
  };
}
