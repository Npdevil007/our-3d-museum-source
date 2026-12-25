const endpoint = import.meta.env.VITE_MUSEUM_API_URL?.replace(/\/$/, '');

export async function museumRequest(path, { method = 'GET', credentials, data } = {}) {
  if (!endpoint) throw new Error('The museum service has not been connected to Supabase.');
  const headers = {};
  if (credentials) headers['X-Museum-Edit'] = credentials.key;
  if (data !== undefined && !(data instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(endpoint + path, {
    method, headers, cache: 'no-store', referrerPolicy: 'no-referrer',
    body: data === undefined || data instanceof FormData ? data : JSON.stringify(data),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The museum service could not complete this request.');
  return result;
}

export function readEditLink() {
  if (!location.hash) return null;
  const fields = new URLSearchParams(location.hash.slice(1));
  const id = fields.get('draft');
  const key = fields.get('key');
  if (!/^[a-f0-9-]{36}$/i.test(id ?? '') || !/^[a-f0-9]{64}$/.test(key ?? '')) {
    throw new Error('This edit link is incomplete.');
  }
  return { id, key };
}

export function editUrl(credentials, preview = false) {
  const url = new URL(preview ? './museum.html' : './edit.html', location.href);
  url.hash = new URLSearchParams({ draft: credentials.id, key: credentials.key }).toString();
  return url.href;
}

export function viewUrl(token) {
  const url = new URL('./museum.html', location.href);
  url.searchParams.set('view', token);
  return url.href;
}

export function deadline(expiresAt) {
  const remaining = Math.max(0, Date.parse(expiresAt) - Date.now());
  const minutes = Math.ceil(remaining / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const date = new Intl.DateTimeFormat(undefined, {
    year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
    second: '2-digit', timeZoneName: 'short',
  }).format(new Date(expiresAt));
  return remaining
    ? `${remaining <= 86400000 ? 'Less than a day left. ' : ''}Access ends ${date}. ${days}d ${hours}h ${minutes % 60}m remaining. Scheduled cleanup follows.`
    : `Access ended ${date}. This museum has expired.`;
}
