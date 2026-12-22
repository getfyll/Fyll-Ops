import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const FIELD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900" viewBox="0 0 1440 900">
  <defs>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.009" numOctaves="4" seed="41" result="n" />
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.52  0 0 0 0 0.62  0 0 0 0 0.05  0 0 0 1.4 -0.35" result="c" />
      <feComposite in="c" in2="SourceGraphic" operator="in" />
    </filter>
    <filter id="dust" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="turbulence" baseFrequency="0.85" numOctaves="2" seed="5" result="g" />
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.08 0" />
    </filter>
    <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4a560a" />
      <stop offset="0.45" stop-color="#7b8a14" />
      <stop offset="0.8" stop-color="#2c3306" />
      <stop offset="1" stop-color="#1b1d10" />
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.4" r="0.6">
      <stop offset="0" stop-color="#d5e057" stop-opacity="0.8" />
      <stop offset="1" stop-color="#d5e057" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1440" height="900" fill="url(#base)" />
  <rect width="1440" height="900" fill="url(#glow)" />
  <rect width="1440" height="900" fill="#d5e057" filter="url(#grain)" />
  <rect width="1440" height="900" filter="url(#dust)" />
</svg>`

// PNGs for the payment emails: the fyll artwork from the logo guide (assets/fyll-ink.png) and a sharp tick
// (public/email-check.png). Served from here so they never depend on a web deploy.
const PNGS: Record<string, string> = {
  'fyll-ink.png': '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',
  'check.png': 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAB+0lEQVR4nO2YO0vDUBiG09YbiLiJDq7i4Cy4OQr+ACfpXygtjuIkDl5WV8HF3cHBxcVBcHUQd3XXQezlkdTv1JcYtV4ST+C8EL60OSd5vpN8lySKgoKCgoKCgoJ6AipRUQWUzJajogmDBhbdb+eQ9wIGzK7xqk05VioKfNXgn83uAWNe3wne4JeBDtAy+2ROrHob2AI/DzwCbduaBn8IDHoZ0G5FgRngzoAV/lTGlnzNNhPAtQG3bIt1CYzG4N6tvgVk2QDPDbgp8DfAlBsb+SRb0YrZY4Fv2/49MJt50P7k5AbtgvZA4DvmQBzEC3a8O86rUh9nE7NbCfiW2eVM4W0FS8lS/034WgLeZZyqjssEXvZ37KK1flZMHpsVyTYKv9bPeX7rQJw1RoDtRKmvf3ZxgV+UYNVcv5sHfEUgHHxb0l6qEzJvDniQYO1VWTePrAuVa6bkGW595oTATwO3KVX2RFNqlHP1rH/hxJDZceBKxjr4Cyti3YIW5SlZ4Y+caNjxYeAspUWI24ZJXZDc1YcTtUShclU2bthmvGiNSXeiY5tTO1Fl53Xuv4v3Tmhb4ODdf0s6xxvxVmEbkmLdnWgm3qj8gk9p0PblcXKFbsdb+A+c2JAY6MF790aVJnFiHTiy/fwK1V9Ic7t2r4USPn/DCQoKCgoKijzUC/wfMp2i0/+uAAAAAElFTkSuQmCC',
}
const decode = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

serve((req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 })
  }

  const name = new URL(req.url).pathname.split('/').pop() ?? ''
  const png = PNGS[name]
  if (png) {
    return new Response(req.method === 'HEAD' ? null : decode(png), {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Type': 'image/png',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }

  return new Response(req.method === 'HEAD' ? null : FIELD_SVG, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})
