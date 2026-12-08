// On iOS/Android there is a `window` object but no `window.location`.
// Web-only code that reads window.location.* would crash the app at launch,
// so give native a harmless empty location. Imported first in src/app/_layout.tsx.
import { Platform } from 'react-native';

if (Platform.OS !== 'web' && typeof window !== 'undefined' && !(window as { location?: unknown }).location) {
  const noop = () => undefined;
  (window as unknown as { location: unknown }).location = {
    hostname: '',
    host: '',
    origin: '',
    href: '',
    pathname: '/',
    search: '',
    hash: '',
    protocol: '',
    port: '',
    assign: noop,
    replace: noop,
    reload: noop,
    toString: () => '',
  };
}
