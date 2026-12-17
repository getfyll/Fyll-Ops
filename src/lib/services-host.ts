import { Platform } from 'react-native';

// Fyll Services has its own address: the same app and accounts as Fyll Ops, with its own login page and name.
// "/" is kept for a future landing page, so links into the app should use /login or /dashboard.
export const SERVICES_HOSTNAME = 'services.fyll.app';
export const FYLL_SERVICES_ORIGIN = `https://${SERVICES_HOSTNAME}`;

/** services.localhost is the same thing on a development computer. */
export const isServicesHostname = (hostname?: string | null) => {
  const name = (hostname ?? '').trim().toLowerCase().replace(/^www\./, '');
  return name === SERVICES_HOSTNAME || name === 'services.localhost';
};

export const isOnServicesHost = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && isServicesHostname(window.location?.hostname);
