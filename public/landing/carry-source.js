// Carries where a visitor came from (the site that sent them and any utm_* tags) onto links into the
// Fyll app, so a signup can be traced back to Instagram, Google, a campaign, etc. The app reads the
// fy_* parameters in src/lib/signup-attribution.ts. Kept for the browser tab's session only.
(function () {
  var KEY = 'fyll_source_v1';
  var source = null;
  try { source = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (!source) {
    var params = new URLSearchParams(location.search);
    var ref = document.referrer && document.referrer.indexOf(location.host) === -1 ? document.referrer : '';
    source = {
      fy_ref: ref,
      fy_source: params.get('utm_source') || '',
      fy_medium: params.get('utm_medium') || '',
      fy_campaign: params.get('utm_campaign') || ''
    };
    try { sessionStorage.setItem(KEY, JSON.stringify(source)); } catch (e) {}
  }
  var hasAny = Object.keys(source).some(function (k) { return source[k]; });
  if (!hasAny) return;
  var APP = /^https:\/\/(dashboard|services)\.fyll\.app(\/|$)/;
  var tag = function () {
    document.querySelectorAll('a[href]').forEach(function (a) {
      if (!APP.test(a.href) || a.dataset.fySource) return;
      var url = new URL(a.href);
      Object.keys(source).forEach(function (k) { if (source[k]) url.searchParams.set(k, source[k].slice(0, 300)); });
      a.href = url.toString();
      a.dataset.fySource = '1';
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tag); else tag();
})();
