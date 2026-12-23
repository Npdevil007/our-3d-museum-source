import { createClient } from 'npm:@supabase/supabase-js@2.90.1';
import { BlobSource, Input, MP4 } from 'npm:mediabunny@1.66.5';
import { publishConsentError } from './publish-consent.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const media = db.storage.from('museum-media');
const allowedOrigins = (Deno.env.get('MUSEUM_ORIGINS') ?? 'https://sushilnepali.com.np,http://localhost:5173').split(',').map(s => s.trim());
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const limit = { image: 15_000_000, video: 20_000_000, poster: 300_000 };
const metadata = 'id,view_token,title,creator,recipient,note,theme,created_at,expires_at,published';

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function digest(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function checked<T>({ data, error }: { data: T; error: { code?: string; message: string } | null }): T {
  if (!error) return data;
  const messages: Record<string, [number, string]> = {
    EDIT_DENIED: [404, 'This edit link is unavailable or expired.'],
    INVALID_SLOT: [400, 'Select a different frame.'],
    UPLOAD_IN_PROGRESS: [409, 'Wait for the upload to finish before moving this item.'],
    FRAME_OCCUPIED: [409, 'That frame was filled in another edit. Add the selected file again to use the next open frame.'],
    VIDEO_LIMIT: [409, 'A museum can contain up to five videos.'],
    STORAGE_FULL: [503, 'Museum storage is full. Try again after space becomes available.'],
    UPLOAD_NOT_PENDING: [409, 'The upload expired. Please try again.'],
    ITEM_NOT_FOUND: [404, 'That frame is empty.'],
  };
  const known = messages[error.message];
  if (known) throw new HttpError(...known);
  if (error.code === '23505') throw new HttpError(409, 'Another upload is in progress for this frame.');
  console.error('Museum storage or database error', error.code ?? 'storage', error.message.slice(0, 160));
  throw new HttpError(500, 'The museum service could not complete this request.');
}

async function rate(req: Request, scope: string, max: number) {
  // Supabase's Cloudflare gateway supplies CF-Connecting-IP. Local requests share one bucket.
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  const allowed = checked(await db.rpc('museum_rate', {
    p_scope: scope, p_ip: ip.slice(0, 64), p_limit: max,
  }));
  if (!allowed) throw new HttpError(429, 'Too many requests. Please try again later.');
}

async function readBytes(req: Request, max: number) {
  if (Number(req.headers.get('content-length')) > max) throw new HttpError(413, 'The file exceeds the size limit.');
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, 'A request body is required.');
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, 'The upload exceeds the size limit.');
    }
    chunks.push(new Uint8Array(value));
  }
  return new Blob(chunks);
}

async function body(req: Request) {
  try {
    const value = JSON.parse(await (await readBytes(req, 16_384)).text());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'Invalid request data.');
  }
}

function field(value: unknown, max: number, fallback = '') {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || Array.from(value).length > max) throw new HttpError(400, 'A text field exceeds its limit.');
  return value.trim();
}

function details(value: Record<string, unknown>) {
  const title = field(value.title, 80);
  const theme = value.theme ?? 'amber';
  if (!title || (theme !== 'amber' && theme !== 'sage')) throw new HttpError(400, 'Enter a title and choose a room style.');
  return { title, theme, creator: field(value.creator, 100), recipient: field(value.recipient, 100), note: field(value.note, 1000) };
}

async function editKey(req: Request) {
  const token = req.headers.get('x-museum-edit') ?? '';
  if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(404, 'This edit link is unavailable or expired.');
  return digest(token);
}

async function findMuseum(column: string, value: string, hash?: string) {
  let query = db.from('museums').select(metadata).eq(column, value);
  query = hash ? query.eq('edit_hash', hash) : query.eq('published', true);
  const museum = checked(await query.maybeSingle());
  if (!museum || Date.parse(museum.expires_at) <= Date.now()) {
    throw new HttpError(hash ? 404 : 410, hash ? 'This edit link is unavailable or expired.' : 'This museum has expired or is unavailable.');
  }
  return museum;
}

function keys(museum: string, id: string, kind: string) {
  const prefix = museum + '/' + id;
  return kind === 'video' ? [prefix + '.mp4', prefix + '-poster.webp'] : [prefix + '.webp'];
}

async function sign(path: string, expires: string) {
  const seconds = Math.min(1800, Math.floor((Date.parse(expires) - Date.now()) / 1000) - 1);
  if (seconds < 1) throw new HttpError(410, 'This museum has expired.');
  const signed = checked(await media.createSignedUrl(path, seconds));
  if (!signed) throw new HttpError(500, 'The frame could not be opened.');
  return signed.signedUrl;
}

async function readMuseum(museum: Record<string, unknown>) {
  const rows = checked(await db.from('museum_uploads').select('id,slot,kind,caption')
    .eq('museum_id', museum.id).eq('state', 'ready').order('slot'));
  const items = await Promise.all((rows ?? []).map(async item => {
    const paths = keys(String(museum.id), item.id, item.kind);
    return { ...item, image: await sign(paths.at(-1)!, String(museum.expires_at)) };
  }));
  const { id: _id, ...publicMuseum } = museum;
  return { ...publicMuseum, items };
}

async function validateWebp(blob: Blob, cap: number, maxDimension: number) {
  if (!blob.size || blob.size > cap) throw new HttpError(413, 'The WebP file exceeds its size limit.');
  const header = new DataView(await blob.slice(0, 30).arrayBuffer());
  const tag = (offset: number) => header.getUint32(offset);
  if (header.byteLength < 26 || tag(0) !== 0x52494646 || tag(8) !== 0x57454250 ||
      header.getUint32(4, true) !== blob.size - 8) throw new HttpError(400, 'Upload a valid WebP image.');
  let width = 0;
  let height = 0;
  switch (tag(12)) {
    case 0x56503858:
      if (header.byteLength < 30 || header.getUint8(20) & 2) break;
      width = 1 + (header.getUint16(24, true) | (header.getUint8(26) << 16));
      height = 1 + (header.getUint16(27, true) | (header.getUint8(29) << 16));
      break;
    case 0x56503820:
      if (header.byteLength < 30 || header.getUint8(23) !== 157 ||
          header.getUint8(24) !== 1 || header.getUint8(25) !== 42) break;
      width = header.getUint16(26, true) & 0x3fff;
      height = header.getUint16(28, true) & 0x3fff;
      break;
    case 0x5650384c: {
      if (header.getUint8(20) !== 47) break;
      const packed = header.getUint32(21, true);
      width = 1 + (packed & 0x3fff);
      height = 1 + ((packed >>> 14) & 0x3fff);
      break;
    }
  }
  if (!width || !height || Math.max(width, height) > maxDimension) {
    throw new HttpError(400, 'Upload a valid WebP image within the frame size limit.');
  }
}

async function validateVideo(blob: Blob) {
  if (!blob.size || blob.size > limit.video) throw new HttpError(413, 'Clips must be 20 MB or smaller.');
  const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
  try {
    const video = await input.getPrimaryVideoTrack();
    const duration = await input.computeDuration();
    if (!video || await video.getCodec() !== 'avc' || !Number.isFinite(duration) ||
        duration <= 0 || duration > 15) throw new Error();
  } catch {
    throw new HttpError(400, 'Use an H.264 MP4 clip that runs for 15 seconds or less.');
  } finally {
    input.dispose();
  }
}

async function upload(req: Request, museumId: string, hash: string, slot: number) {
  await rate(req, 'upload', 45);
  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.startsWith('multipart/form-data;')) throw new HttpError(400, 'Select a photo or MP4 clip.');
  const buffered = await readBytes(req, limit.video + limit.poster + 16_384);
  const form = await new Response(buffered, { headers: { 'content-type': contentType } }).formData()
    .catch(() => { throw new HttpError(400, 'Invalid upload.'); });
  const file = form.get('file');
  const poster = form.get('poster');
  const kind = form.get('kind');
  const caption = field(form.get('caption') ?? '', 250);
  if (!(file instanceof Blob) || (kind !== 'image' && kind !== 'video')) throw new HttpError(400, 'Select a photo or clip.');
  if (kind === 'video') {
    if (!(poster instanceof Blob)) throw new HttpError(400, 'The clip needs a poster image.');
    await validateWebp(poster, limit.poster, 640);
    await validateVideo(file);
  } else {
    if (poster !== null) throw new HttpError(400, 'Only clips can have posters.');
    await validateWebp(file, limit.image, 2048);
  }

  const reserve = form.get('addOnly') === 'true' ? 'museum_reserve_empty' : 'museum_reserve';
  const id = checked(await db.rpc(reserve, {
    p_museum: museumId, p_hash: hash, p_slot: slot, p_kind: kind,
    p_bytes: file.size, p_poster: poster instanceof Blob ? poster.size : 0, p_caption: caption,
  }));
  const paths = keys(museumId, id, kind);
  try {
    checked(await media.upload(paths[0], file, {
      contentType: kind === 'video' ? 'video/mp4' : 'image/webp', cacheControl: '0',
    }));
    if (poster instanceof Blob) {
      checked(await media.upload(paths[1], poster, { contentType: 'image/webp', cacheControl: '0' }));
    }
    checked(await db.rpc('museum_finish', { p_museum: museumId, p_hash: hash, p_upload: id }));
    return { id };
  } catch (error) {
    // A lost finalize response can leave a valid ready item. Only discard a still-pending reservation.
    await db.from('museum_uploads').update({ state: 'discarded' }).eq('id', id).eq('state', 'pending');
    throw error;
  }
}

async function cleanup() {
  const now = new Date().toISOString();
  const stale = new Date(Date.now() - 3_600_000).toISOString();
  checked(await db.from('museum_uploads').update({ state: 'discarded' })
    .eq('state', 'pending').lt('created_at', stale));
  const expired = checked(await db.from('museums').select('id').lte('expires_at', now).order('expires_at').limit(100));
  let deleted = 0;
  let failures = 0;
  for (const { id } of expired ?? []) {
    const rows = checked(await db.from('museum_uploads').select('id,kind,state')
      .eq('museum_id', id).neq('state', 'pending').order('created_at').limit(200)) ?? [];
    const paths = rows.flatMap(row => keys(id, row.id, row.kind));
    if (paths.length && (await media.remove(paths)).error) { failures++; continue; }
    if (rows.length) {
      checked(await db.from('museum_uploads').delete().in('id', rows.map(row => row.id)));
    }
    const remaining = checked(await db.from('museum_uploads').select('id').eq('museum_id', id).limit(1)) ?? [];
    if (remaining.length) continue;
    checked(await db.from('museums').delete().eq('id', id).lte('expires_at', now));
    deleted++;
  }
  const discarded = checked(await db.from('museum_uploads').select('id,museum_id,kind')
    .eq('state', 'discarded').lt('created_at', stale).order('created_at').limit(200)) ?? [];
  if (discarded.length) {
    const paths = discarded.flatMap(row => keys(row.museum_id, row.id, row.kind));
    if ((await media.remove(paths)).error) failures++;
    else checked(await db.from('museum_uploads').delete().in('id', discarded.map(row => row.id)).eq('state', 'discarded'));
  }
  checked(await db.from('museum_rate_limits').delete().lt('bucket', new Date(Date.now() - 86_400_000).toISOString()));
  if (failures) throw new HttpError(503, 'Some files could not be removed. Cleanup will retry.');
  return { deleted };
}

async function route(req: Request) {
  const [, path = ''] = new URL(req.url).pathname.split(/\/museum(?:\/|$)/);
  const [action, token, resource, itemToken, ...extra] = path.split('/');
  const method = req.method;
  if (action === 'cleanup' && !token && method === 'POST') {
    const provided = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1];
    const allowed = provided && checked(await db.rpc('museum_authorize_maintenance', { p_token: provided }));
    if (!allowed) {
      throw new HttpError(404, 'Unknown museum route.');
    }
    return cleanup();
  }
  if (action === 'draft' && !token && method === 'POST') {
    await rate(req, 'create', 8);
    const editToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    const museum = checked(await db.from('museums').insert({
      ...details(await body(req)), edit_hash: await digest(editToken),
    }).select(metadata).single());
    return { ...museum, editToken, items: [] };
  }
  if (!token || !uuid.test(token) || extra.length) throw new HttpError(404, 'Unknown museum route.');
  const isEditor = action === 'edit';
  if (!isEditor && action !== 'view') throw new HttpError(404, 'Unknown museum route.');
  const hash = isEditor ? await editKey(req) : undefined;
  await rate(req, isEditor ? 'edit' : 'view', isEditor ? 300 : 350);
  const museum = await findMuseum(isEditor ? 'id' : 'view_token', token, hash);
  if (method === 'GET' && !resource) return readMuseum(museum);
  if (method === 'GET' && resource === 'clip' && itemToken && uuid.test(itemToken)) {
    const item = checked(await db.from('museum_uploads').select('id').eq('id', itemToken)
      .eq('museum_id', museum.id).eq('state', 'ready').eq('kind', 'video').maybeSingle());
    if (!item) throw new HttpError(404, 'This clip is unavailable.');
    return { url: await sign(keys(museum.id, item.id, 'video')[0], museum.expires_at) };
  }
  if (!hash) throw new HttpError(404, 'Unknown museum route.');
  if (method === 'PATCH' && !resource) {
    const values = details(await body(req));
    const updated = checked(await db.from('museums').update(values).eq('id', museum.id)
      .eq('edit_hash', hash).gt('expires_at', new Date().toISOString()).select(metadata).maybeSingle());
    if (!updated) throw new HttpError(410, 'This museum has expired.');
    return readMuseum(updated);
  }
  if (method === 'POST' && resource === 'publish' && !itemToken) {
    const consentError = publishConsentError(await body(req));
    if (consentError) throw new HttpError(400, consentError);
    const updated = checked(await db.from('museums').update({ published: true }).eq('id', museum.id)
      .eq('edit_hash', hash).gt('expires_at', new Date().toISOString()).select(metadata).maybeSingle());
    if (!updated) throw new HttpError(410, 'This museum has expired.');
    return { view_token: updated.view_token, expires_at: updated.expires_at, published: true };
  }
  const slot = Number(itemToken);
  if (resource === 'slot' && Number.isInteger(slot) && slot >= 1 && slot <= 15) {
    if (method === 'PUT') return upload(req, museum.id, hash, slot);
    if (method === 'POST') {
      const { to } = await body(req);
      if (!Number.isInteger(to) || to < 1 || to > 15) throw new HttpError(400, 'Select a frame from 1 to 15.');
      checked(await db.rpc('museum_move', { p_museum: museum.id, p_hash: hash, p_from: slot, p_to: to }));
      return { saved: true };
    }
    if (method === 'DELETE' || method === 'PATCH') {
      checked(await db.rpc('museum_item', {
        p_museum: museum.id, p_hash: hash, p_slot: slot,
        p_caption: method === 'PATCH' ? field((await body(req)).caption, 250) : '', p_remove: method === 'DELETE',
      }));
      return { saved: true };
    }
  }
  throw new HttpError(404, 'Unknown museum route.');
}

Deno.serve(async req => {
  const origin = req.headers.get('origin');
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'vary': 'Origin',
    'access-control-allow-headers': 'Content-Type, X-Museum-Edit',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  if (origin && !allowedOrigins.includes(origin)) return new Response(null, { status: 403, headers });
  if (origin) headers.set('access-control-allow-origin', origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    return new Response(JSON.stringify(await route(req)), { headers });
  } catch (error) {
    if (!(error instanceof HttpError)) console.error('Unexpected museum request error', error?.constructor?.name);
    return new Response(JSON.stringify({ error: error instanceof HttpError ? error.message : 'The museum service is unavailable.' }),
      { headers, status: error instanceof HttpError ? error.status : 500 });
  }
});
