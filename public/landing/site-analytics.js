// Anonymous visit and free-tool counter for fyll.app and the fyll.store home page. No cookies, no IP,
// no names: a random visitor id in localStorage so one person counts once. Sends to log_site_event()
// (supabase/migrations/20261228190000_site_events.sql); the console's Website section reads it.
// The key below is Supabase's public (anon) key, the same one the web app ships with.
(function () {
  var host = location.hostname.replace(/^www\./, '');
  if (host !== 'fyll.app' && host !== 'fyll.store') return;
  if (navigator.webdriver) return;
  var URL_ = 'https://pmqmefvzgmlxxbgicdpi.supabase.co/rest/v1/rpc/log_site_event';
  var KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBtcW1lZnZ6Z21seHhiZ2ljZHBpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgyMzYyNjYsImV4cCI6MjA4MzgxMjI2Nn0.v7HnuzNFid8jP_0uvTDNpX4Gp6jOy5DCGf3H04mfI6Q';
  var visitor = '';
  try {
    visitor = localStorage.getItem('fyll_visitor_v1') || '';
    if (!visitor) { visitor = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); localStorage.setItem('fyll_visitor_v1', visitor); }
  } catch (e) {}
  var params = new URLSearchParams(location.search);
  var tool = (document.body && document.body.getAttribute('data-tool')) || null;
  var device = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
  var send = function (event, extra) {
    var body = Object.assign({
      site_input: host,
      path_input: location.pathname,
      event_input: event,
      tool_input: tool,
      referrer_input: document.referrer || null,
      utm_source_input: params.get('utm_source'),
      utm_medium_input: params.get('utm_medium'),
      utm_campaign_input: params.get('utm_campaign'),
      visitor_input: visitor,
      device_input: device
    }, extra || {});
    try {
      fetch(URL_, { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(function () {});
    } catch (e) {}
  };
  window.fyllTrack = send;
  send('pageview');
  if (!tool) return;
  // A tool counts as used when someone copies, downloads or saves what it made.
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-copy],[data-save],[data-qsave]') : null;
    if (!el) return;
    send('tool_use', { action_input: el.getAttribute('data-copy') || el.getAttribute('data-save') || el.getAttribute('data-qsave') || 'use' });
  }, true);
  // And as started the first time they type into it (the profit calculator has nothing to download).
  var started = false;
  document.addEventListener('input', function () { if (started) return; started = true; send('tool_start'); }, true);
})();
