const headers = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "connect-src 'self' https://*.supabase.co",
    "media-src 'self' blob: https://*.supabase.co",
    "img-src 'self' data: blob: https://*.supabase.co",
  ].join('; '),
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/museum') {
      url.pathname = '/museum/';
      return Response.redirect(url, 308);
    }
    if (!url.pathname.startsWith('/museum/')) return new Response('Not found', { status: 404, headers });
    url.pathname = url.pathname.slice('/museum'.length);
    if (url.pathname === '/') url.pathname = '/index.html';
    const asset = await env.ASSETS.fetch(new Request(url, request));
    const response = new Response(asset.body, asset);
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
  },
};
