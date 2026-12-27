import { ScrollViewStyleReset } from 'expo-router/html';

// This file is web-only and used to configure the root HTML for every
// web page during static rendering.
// The contents of this function only run in Node.js environments and
// do not have access to the DOM or browser APIs.
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, shrink-to-fit=no" />
        <meta name="theme-color" content="#111111" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
        <link rel="shortcut icon" href="/favicon-32.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon-180.png" />

        {/*
          Runs synchronously during HTML parsing, before the SPA bundle
          loads/hydrates. iOS reads the <link> tags and page title the
          instant "Add to Home Screen" is tapped, so a React useEffect
          (which only fires after hydration) can lose that race and leave
          the default Fyll icon/name showing. This inline script rewrites
          them for the partner portal domain as early as physically
          possible on the page.
        */}
        <script dangerouslySetInnerHTML={{ __html: partnerBrandingScript }} />

        {/*
          Disable body scrolling on web. This makes ScrollView components work closer to how they do on native. 
          However, body scrolling is often nice to have for mobile web. If you want to enable it, remove this line.
        */}
        <ScrollViewStyleReset />

        {/* Using raw CSS styles as an escape-hatch to ensure the background color never flickers in dark-mode. */}
        <style dangerouslySetInnerHTML={{ __html: responsiveBackground }} />
        <style dangerouslySetInnerHTML={{ __html: iosInstallPromptStyles }} />
        {/* Add any additional <head> elements that you want globally available on web... */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@300;400;500;600;700;800&display=swap" />
        <style dangerouslySetInnerHTML={{ __html: fyllFontStyles }} />
        <style dangerouslySetInnerHTML={{ __html: fyllSplashStyles }} />
      </head>
      <body>
        {/* Launch splash for the Ops app: shows instantly while the app downloads. <LaunchSplash /> takes over. */}
        <script dangerouslySetInnerHTML={{ __html: fyllSplashScript }} />
        {children}
        <script dangerouslySetInnerHTML={{ __html: pwaBootScript }} />
      </body>
    </html>
  );
}

const partnerBrandingScript = `
(function () {
  try {
    var hostname = window.location.hostname.replace(/^www\\./, '');

    // Customer-facing sites (payment, tracking, returns, delivery confirmation) are not
    // an app: no manifest / standalone hints, so browsers never offer "install" or
    // "add to Home Screen as an app".
    if (['payment.fyll.app', 'track.fyll.app', 'returns.fyll.app', 'confirm.fyll.app'].indexOf(hostname) !== -1) {
      var manifest = document.querySelector('link[rel="manifest"]');
      if (manifest && manifest.parentNode) manifest.parentNode.removeChild(manifest);
      var capable = document.querySelectorAll('meta[name="apple-mobile-web-app-capable"], meta[name="mobile-web-app-capable"]');
      for (var i = 0; i < capable.length; i++) capable[i].parentNode.removeChild(capable[i]);
      return;
    }

    var isServices = hostname === 'services.fyll.app' || hostname === 'services.localhost';
    if (hostname !== 'partner.fyll.app' && !isServices) return;

    document.title = isServices ? 'Fyll Services' : 'Fyll Partner';

    var setMeta = function (name, content) {
      var el = document.querySelector('meta[name="' + name + '"]');
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute('name', name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    setMeta('apple-mobile-web-app-title', isServices ? 'Fyll Services' : 'Fyll Partner');

    var setLinkHref = function (selector, href) {
      var el = document.querySelector(selector);
      if (el) el.setAttribute('href', href);
    };
    // Added to the Home Screen, Fyll Services opens straight into the app under its own name.
    // Its icon is the fyll wordmark, so it is easy to tell apart from Fyll Ops on the Home Screen.
    if (isServices) { setLinkHref('link[rel="manifest"]', '/manifest-services.json'); setLinkHref('link[rel="apple-touch-icon"]', '/icons/apple-touch-icon-services-180.png'); return; }
    setLinkHref('link[rel="icon"]', '/favicon-partner-32.png');
    setLinkHref('link[rel="shortcut icon"]', '/favicon-partner-32.png');
    setLinkHref('link[rel="apple-touch-icon"]', '/icons/apple-touch-icon-partner-180.png');
    setLinkHref('link[rel="manifest"]', '/manifest-partner.json');
  } catch (e) {}
})();
`;

// Fyll font: Public Sans for every text and input that doesn't set its own font (an explicit fontFamily,
// such as Bricolage on buttons, is an inline style and still wins).
const fyllFontStyles = `
div[dir="auto"], input, textarea { font-family: "Public Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
`;

const fyllSplashStyles = `
#fyll-splash{position:fixed;inset:0;z-index:2147483646;background:#141414;display:flex;align-items:center;justify-content:center}
#fyll-splash img{width:96px;height:auto;display:block}
`;

// Ops app only: never on payment, tracking, returns, partner, storefront or other customer pages.
// Once per browser tab, so moving around or refreshing doesn't replay it.
const fyllSplashScript = `
(function () {
  try {
    var host = window.location.hostname.replace(/^www\\./, '').toLowerCase();
    var opsHost = host === 'dashboard.fyll.app' || host === 'services.fyll.app' || host === 'services.localhost' || host === 'fyll.app' || host === 'localhost' || host === '127.0.0.1' || /\\.vercel\\.app$/.test(host);
    if (!opsHost) return;
    var parts = window.location.pathname.split('/').filter(Boolean);
    var first = parts[0] || '';
    var second = parts[1] || '';
    var publicFirst = ['track', 'order-tracking', 'confirm-delivery', 'start-return', 'checkout', 'partner', 'partner-login', 'partner-invite', 'q', 'quotes', 'pay', 'bill', 'privacy', 'support'];
    var publicSecond = ['confirm-delivery', 'order-tracking', 'start-return', 'track', 'checkout', 'bill', 'pay', 'quote', 'quotes'];
    if (publicFirst.indexOf(first) !== -1 || publicSecond.indexOf(second) !== -1) return;
    if (window.sessionStorage && sessionStorage.getItem('fyll-splash-played') === '1') return;
    var el = document.createElement('div');
    el.id = 'fyll-splash';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<img src="/splash-wordmark.png" alt="">';
    document.body.insertBefore(el, document.body.firstChild);
    // Safety net: never leave it up if the app fails to start.
    setTimeout(function () { var s = document.getElementById('fyll-splash'); if (s) s.remove(); }, 20000);
  } catch (e) {}
})();
`;

const responsiveBackground = `
body {
  background-color: #fff;
}
@media (prefers-color-scheme: dark) {
  body {
    background-color: #000;
  }
}`;

const iosInstallPromptStyles = `
#ios-install-coachmark {
  position: fixed;
  left: 12px;
  right: 12px;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 12px);
  z-index: 2147483647;
  background: rgba(17, 17, 17, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  color: #fff;
  padding: 12px 14px 14px 14px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
}
#ios-install-coachmark::after {
  content: "";
  position: absolute;
  right: 34px;
  bottom: -10px;
  width: 0;
  height: 0;
  border-left: 10px solid transparent;
  border-right: 10px solid transparent;
  border-top: 10px solid rgba(17, 17, 17, 0.94);
}
#ios-install-coachmark .title {
  margin: 0 24px 4px 0;
  font-size: 14px;
  font-weight: 700;
}
#ios-install-coachmark .body {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  line-height: 1.35;
  color: rgba(255, 255, 255, 0.9);
}
#ios-install-coachmark .icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.2);
  font-size: 12px;
  font-weight: 700;
}
#ios-install-coachmark .close {
  position: absolute;
  top: 8px;
  right: 8px;
  border: 0;
  border-radius: 999px;
  width: 24px;
  height: 24px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
@media (min-width: 768px) {
  #ios-install-coachmark {
    max-width: 420px;
    left: auto;
    right: 16px;
  }
}
`;

const pwaBootScript = `
(function () {
  var DISMISS_KEY = 'fyll_ios_install_prompt_hidden_until';
  var DISMISS_MS = 10 * 365 * 24 * 60 * 60 * 1000; // closed once, gone for good on this phone

  function isIosDevice() {
    var ua = window.navigator.userAgent.toLowerCase();
    var iOS = /iphone|ipad|ipod/.test(ua);
    var iPadOS = window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
    return iOS || iPadOS;
  }

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  // Pages customers open from a link (payment, tracking, returns, delivery confirmation)
  // never ask to be installed — on their own hosts, or on the main hosts at the same paths.
  var CUSTOMER_HOSTS = ['payment.fyll.app', 'track.fyll.app', 'returns.fyll.app', 'confirm.fyll.app'];
  var CUSTOMER_PAGE = '(checkout|track|order-tracking|start-return|confirm-delivery)';

  function isCustomerPage() {
    var host = window.location.hostname.replace(/^www\\./, '');
    var path = window.location.pathname;
    return CUSTOMER_HOSTS.indexOf(host) !== -1
      || new RegExp('^/' + CUSTOMER_PAGE + '(/|$)').test(path)
      || new RegExp('^/[^/]+/' + CUSTOMER_PAGE + '(/|$)').test(path);
  }

  function shouldShowCoachMark() {
    if (isCustomerPage()) return false;
    if (!isIosDevice() || isStandalone()) return false;
    try {
      var hiddenUntil = Number(window.localStorage.getItem(DISMISS_KEY) || '0');
      return Date.now() > hiddenUntil;
    } catch (_err) {
      return true;
    }
  }

  function hideCoachMark() {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_MS));
    } catch (_err) {}
    var existing = document.getElementById('ios-install-coachmark');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function showCoachMark() {
    if (document.getElementById('ios-install-coachmark')) return;
    var el = document.createElement('div');
    el.id = 'ios-install-coachmark';
    el.innerHTML =
      '<button class="close" aria-label="Dismiss">×</button>' +
      '<p class="title">Install ' + (/^services\.(fyll\.app|localhost)$/.test(window.location.hostname.replace(/^www\./, '')) ? 'Fyll Services' : 'Fyll') + ' on your Home Screen</p>' +
      '<p class="body">Tap <span class="icon">↑</span> Share, then <span class="icon">⊞</span> Add to Home Screen.</p>';
    var close = el.querySelector('.close');
    if (close) {
      close.addEventListener('click', hideCoachMark);
    }
    document.body.appendChild(el);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    var isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      /\.localhost$/.test(window.location.hostname);
    if (isLocalhost) {
      navigator.serviceWorker.getRegistrations().then(function (registrations) {
        registrations.forEach(function (registration) {
          registration.unregister().catch(function () {});
        });
      }).catch(function () {});
      return;
    }
    window.addEventListener('load', function () {
      var serviceWorkerUrl = new URL('/service-worker.js', window.location.origin).toString();
      navigator.serviceWorker.register(serviceWorkerUrl).catch(function (error) {
        console.warn('Service worker registration failed:', error);
      });
    });
  }

  registerServiceWorker();
  if (shouldShowCoachMark()) {
    window.setTimeout(showCoachMark, 1200);
  }
})();
`;
