import { Platform } from 'react-native';

// Fyll Lite has its own address: the same app and accounts as Fyll Ops (free Lite sign-ups are ordinary
// businesses in Lite mode), with "Fyll Lite" on the sign-in page. "/" opens the free Get started sign-up
// for new people; signed-in people land in the app as usual. Decline emails from the console link here.
export const LITE_HOSTNAME = 'lite.fyll.app';
export const FYLL_LITE_ORIGIN = `https://${LITE_HOSTNAME}`;

/** lite.localhost is the same thing on a development computer. */
export const isLiteHostname = (hostname?: string | null) => {
  const name = (hostname ?? '').trim().toLowerCase().replace(/^www\./, '');
  return name === LITE_HOSTNAME || name === 'lite.localhost';
};

export const isOnLiteHost = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && isLiteHostname(window.location?.hostname);
