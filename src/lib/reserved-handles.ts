// Words a business can never use as its public name in links, because pay.fyll.app
// (Fyll Pay) uses them for its own pages, e.g. pay.fyll.app/p/CODE. Kept in step with Fyll Pay.
// "admin" is blocked too; the test business Glow by Amaka keeps it.
export const RESERVED_HANDLES = new Set([
  'p', 'r', 'c', 'v1', 'pay', 'q', 'setup', 'signup', 'signin', 'login', 'settings', 'links',
  'customers', 'payments', 'confirm', 'checkout', 'api', 'assets', 'expo', 'img', 'static',
  'index', 'home', 'app', 'www', 'help', 'support', 'about', 'terms', 'privacy', 'pricing',
  'admin', 'console-signin', 'bill', 'bills', 'quote', 'quotes', 'receipt', 'receipts', 'dashboard',
]);

// Handles are letters and digits only, so "sign-up" and "_expo" arrive as "signup" and "expo".
export const isReservedHandle = (handle: string) => RESERVED_HANDLES.has(handle.toLowerCase().replace(/[^a-z0-9]+/g, ''));

/** A reserved handle gets "shop" added, so "home" becomes "homeshop". */
export const safeHandle = (handle: string) => (isReservedHandle(handle) ? `${handle}shop` : handle);
