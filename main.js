import { deadline, editUrl, museumRequest, readEditLink, viewUrl } from './js/api.js';

const details = document.querySelector('#details');
const upload = document.querySelector('#upload');
const bulk = document.querySelector('#bulk-upload');
const bulkFiles = document.querySelector('#bulk-files');
const bulkCapacity = document.querySelector('#bulk-capacity');
const bulkQueue = document.querySelector('#bulk-queue');
const bulkButton = bulk.querySelector('button');
let selected = [];
const publish = document.querySelector('#publish');
const termsConsent = publish.elements.termsAccepted;
const expiryConsent = publish.elements.confirmed;
const publishButton = publish.querySelector('button');
const status = document.querySelector('#status');
const itemGrid = document.querySelector('#items');
const fields = ['title', 'creator', 'recipient', 'note', 'theme'];
const locations = [
  'Left wall, upper', 'Left wall, lower', 'Upper pedestal', 'Lower pedestal',
  'Divider, left upper', 'Divider, left lower', 'South wall, left', 'South wall, right',
  'Divider, right upper', 'Divider, right lower', 'Easel, front', 'Easel, back',
  'North wall', 'Right wall, lower', 'Right wall, upper',
];
const FRAME_LIMIT = locations.length;
const mediaPreview = document.querySelector('#media-preview');
const slotSelect = upload.elements.slot;
let credentials;
let museum;
let busy = false;
let expired = false;
let fileVersion = 0;
let sourceUrl;

function report(message) {
  status.textContent = message;
}

function editRequest(resource = '', options) {
  return museumRequest('/edit/' + credentials.id + resource, { ...options, credentials });
}

function remainingFrames() {
  return Math.max(0, FRAME_LIMIT - (museum?.items.length ?? 0));
}

function canPublish() {
  return Boolean(museum && !museum.published && !busy && !expired &&
    Date.parse(museum.expires_at) > Date.now() && termsConsent.checked && expiryConsent.checked);
}

function lock() {
  for (const control of document.querySelectorAll('form button, form input, form select, form textarea, #items button, #items input, #items select')) {
    control.disabled = busy || expired;
  }
  publishButton.disabled = !canPublish();
  const remaining = remainingFrames();
  const capacity = remaining === 1 ? '1 frame available.' : `${remaining} frames available.`;
  if (bulkCapacity.textContent !== capacity) bulkCapacity.textContent = capacity;
  bulkFiles.disabled = busy || expired || remaining === 0;
  bulkButton.disabled = bulkFiles.disabled || !selected.some(entry => !entry.saved);
}

async function run(action, success) {
  if (busy || expired) return;
  busy = true;
  lock();
  report('Saving…');
  try {
    const message = await action();
    report(message ?? success);
  } catch (error) {
    report(error.message);
  } finally {
    busy = false;
    lock();
  }
}

function updateClock() {
  if (!museum) return;
  const text = deadline(museum.expires_at);
  for (const id of ['expiry', 'publish-date', 'share-date']) document.getElementById(id).textContent = text;
  const nowExpired = Date.parse(museum.expires_at) <= Date.now();
  if (nowExpired && !expired) {
    expired = true;
    lock();
  }
}

function itemCards(items) {
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const card = document.createElement('article');
    const heading = document.createElement('strong');
    heading.textContent = `Frame ${item.slot} · ${item.kind === 'video' ? 'Clip' : 'Photo'}`;
    const image = document.createElement('img');
    image.src = item.image;
    image.alt = item.caption || heading.textContent;
    const captionLabel = document.createElement('label');
    captionLabel.textContent = 'Caption';
    const caption = document.createElement('input');
    caption.maxLength = 250;
    caption.value = item.caption;
    captionLabel.append(caption);
    const moveLabel = document.createElement('label');
    moveLabel.textContent = 'Move to frame';
    const move = document.createElement('select');
    for (let slot = 1; slot <= 15; slot++) {
      if (slot !== item.slot) move.add(new Option(`${slot} · ${locations[slot - 1]}`, String(slot)));
    }
    moveLabel.append(move);
    const saveCaption = document.createElement('button');
    saveCaption.textContent = 'Save caption';
    saveCaption.onclick = () => run(async () => {
      await editRequest('/slot/' + item.slot, { method: 'PATCH', data: { caption: caption.value } });
      await refresh();
    }, 'Caption saved.');
    const moveButton = document.createElement('button');
    moveButton.textContent = 'Move';
    moveButton.className = 'quiet';
    moveButton.onclick = () => run(async () => {
      await editRequest('/slot/' + item.slot, { method: 'POST', data: { to: Number(move.value) } });
      await refresh();
    }, 'Frame order saved.');
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.className = 'quiet';
    remove.onclick = () => {
      if (!confirm('Remove this item from the museum?')) return;
      return run(async () => {
        await editRequest('/slot/' + item.slot, { method: 'DELETE' });
        await refresh();
      }, 'Frame removed.');
    };
    card.append(heading, image, captionLabel, saveCaption, moveLabel, moveButton, remove);
    fragment.append(card);
  }
  itemGrid.replaceChildren(fragment);
}

function render(fill = false) {
  // Confirm the current gallery, not an earlier version of its content.
  termsConsent.checked = false;
  expiryConsent.checked = false;
  if (fill) for (const field of fields) details.elements[field].value = museum[field];
  document.querySelector('#heading').textContent = museum.published ? 'Edit your museum' : 'Prepare your museum';
  document.querySelector('#save-details').textContent = 'Save dedication';
  document.querySelector('#expiry').hidden = false;
  document.querySelector('#workspace').hidden = false;
  document.querySelector('#preview').href = editUrl(credentials, true);
  document.querySelector('#count').textContent = `${museum.items.length}/15 spots · ${museum.items.filter(i => i.kind === 'video').length}/5 clips`;
  const firstFree = Array.from({ length: 15 }, (_, i) => i + 1).find(slot => !museum.items.some(item => item.slot === slot));
  slotSelect.replaceChildren();
  for (let i = 1; i <= 15; i++) {
    const item = museum.items.find(row => row.slot === i);
    const availability = item ? ` · replace ${item.kind === 'video' ? 'clip' : 'photo'}` : '';
    slotSelect.add(new Option(`${i} · ${locations[i - 1]}${availability}`, String(i)));
  }
  slotSelect.value = String(firstFree ?? 1);
  itemCards(museum.items);
  document.querySelector('#publish-section').hidden = museum.published;
  document.querySelector('#share').hidden = !museum.published;
  document.querySelector('#view-link').value = viewUrl(museum.view_token);
  document.querySelector('#edit-link').value = editUrl(credentials);
  updateClock();
}

async function refresh(fill = false) {
  const updated = await editRequest();
  museum = { ...updated, id: credentials.id };
  render(fill);
}

details.addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(details));
  const creating = !credentials;
  run(async () => {
    if (creating) {
      museum = await museumRequest('/draft', { method: 'POST', data });
      credentials = { id: museum.id, key: museum.editToken };
      delete museum.editToken;
      history.replaceState(null, '', editUrl(credentials));
    } else {
      museum = await editRequest('', { method: 'PATCH', data });
    }
    render(true);
  }, creating ? 'Draft created. Keep this page’s link so you can return.' : 'Dedication saved.');
});

function clearPreview() {
  mediaPreview.replaceChildren();
  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  sourceUrl = undefined;
  document.querySelector('#trim-options').hidden = true;
  document.querySelector('#crop-options').hidden = true;
}

function isVideo(file) {
  return file.type.startsWith('video/') || /\.(mp4|m4v|mov|qt|webm|mkv|avi|ogv|mpeg|mpg|mts|m2ts|ts|3gp|3g2|wmv|flv)$/i.test(file.name);
}

upload.elements.media.addEventListener('change', async () => {
  const version = ++fileVersion;
  clearPreview();
  const file = upload.elements.media.files[0];
  if (!file) return;
  sourceUrl = URL.createObjectURL(file);
  if (!isVideo(file)) {
    const image = new Image();
    image.src = sourceUrl;
    image.alt = 'Photo preview';
    document.querySelector('#crop-options').hidden = false;
    mediaPreview.append(image);
    return;
  }
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = sourceUrl;
  mediaPreview.append(video);
  try {
    const { openClip } = await import('./js/media.js');
    const { input, duration } = await openClip(file);
    input.dispose();
    if (version !== fileVersion) return;
    upload.elements.start.value = '0';
    upload.elements.end.value = String(Math.min(15, duration));
    document.querySelector('#trim-options').hidden = false;
    if (duration > 15) report('Set the start and end to the part you want. The default is the first 15 seconds.');
  } catch (error) {
    if (version === fileVersion) report(error.message);
  }
});

async function uploadFile(file, { slot, caption = '', crop = 0, start, end, addOnly = false, progress = report }) {
  const { compressPhoto, openClip, prepareClip, readMediaFile } = await import('./js/media.js');
  await readMediaFile(file);
  const data = new FormData();
  data.append('caption', caption);
  if (addOnly) data.append('addOnly', 'true');

  if (isVideo(file)) {
    if (addOnly) {
      const { input, duration } = await openClip(file);
      input.dispose();
      if (duration > 15) throw new Error('Use Crop, trim, or replace a frame to shorten this clip to 15 seconds.');
      start = 0;
      end = duration;
    }
    const result = await prepareClip(file, start, end, progress);
    data.append('kind', 'video');
    data.append('file', result.file, 'clip.mp4');
    data.append('poster', result.poster, 'poster.webp');
  } else {
    data.append('kind', 'image');
    data.append('file', await compressPhoto(file, Number(crop)), 'photo.webp');
  }

  progress('Uploading…');
  return editRequest('/slot/' + slot, { method: 'PUT', data });
}

function renderQueue() {
  bulkQueue.hidden = selected.length === 0;
  bulkQueue.replaceChildren();
  for (const entry of selected) {
    const row = document.createElement('li');
    const name = document.createElement('strong');
    name.title = entry.file.name;
    name.textContent = compactFilename(name.title);
    const message = document.createElement('span');
    message.textContent = entry.message;
    if (entry.failed) message.dataset.error = '';
    row.append(name, message);
    bulkQueue.append(row);
  }
}

bulkFiles.addEventListener('change', () => {
  const files = Array.from(bulkFiles.files);
  const remaining = remainingFrames();
  const tooMany = files.length > remaining;
  if (tooMany) bulkFiles.value = '';
  selected = tooMany ? [] : files.map(file => ({ file, message: 'Ready to add' }));
  renderQueue();
  lock();
  if (tooMany) {
    bulkCapacity.textContent = remaining
      ? `You selected ${files.length} files. Choose ${remaining} or fewer.`
      : 'All frames are full. Replace an existing frame to add another file.';
  }
});

bulk.addEventListener('submit', event => {
  event.preventDefault();
  const pending = selected.filter(entry => !entry.saved);
  if (!pending.length) return;

  run(async () => {
    await refresh();
    let added = 0;
    for (const [index, entry] of pending.entries()) {
      if (expired) break;
      const slot = locations.findIndex((_, i) => !museum.items.some(item => item.slot === i + 1)) + 1;
      entry.failed = false;
      if (!slot) {
        entry.message = 'All 15 frames are full.';
        entry.failed = true;
      } else if (isVideo(entry.file) && museum.items.filter(item => item.kind === 'video').length >= 5) {
        entry.message = 'This museum already has 5 clips.';
        entry.failed = true;
      } else {
        report(`Adding file ${index + 1} of ${pending.length}…`);
        try {
          const result = await uploadFile(entry.file, { slot, addOnly: true, progress: message => {
            entry.message = message;
            renderQueue();
          } });
          entry.message = `Added to frame ${slot}`;
          entry.saved = true;
          // Keep the next assignment correct even if the final gallery reload fails.
          museum.items.push({ id: result.id, slot, kind: isVideo(entry.file) ? 'video' : 'image' });
          added++;
        } catch (error) {
          entry.message = error.message;
          entry.failed = true;
          renderQueue();
          // A network error can arrive after the server has already accepted a file.
          await refresh();
        }
      }
      renderQueue();
    }

    await refresh();
    if (pending.every(entry => entry.saved)) bulkFiles.value = '';
    const missed = pending.length - added;
    return missed
      ? `${added} added. ${missed} could not be added. See the file list for details.`
      : `${added} ${added === 1 ? 'file' : 'files'} added to your gallery.`;
  });
});

upload.addEventListener('submit', event => {
  event.preventDefault();
  const file = upload.elements.media.files[0];
  if (!file) return;
  const settings = Object.fromEntries(new FormData(upload));
  if (museum.items.some(item => item.slot === Number(settings.slot)) && !confirm('Replace the item in this frame?')) return;

  run(async () => {
    await uploadFile(file, settings);
    upload.reset();
    ++fileVersion;
    clearPreview();
    await refresh();
  }, 'Media saved to the gallery.');
});

for (const checkbox of [termsConsent, expiryConsent]) checkbox.addEventListener('change', lock);
publish.addEventListener('submit', event => {
  event.preventDefault();
  if (!canPublish()) return;
  const data = { confirmed: expiryConsent.checked, termsAccepted: termsConsent.checked, termsVersion: publish.dataset.termsVersion };
  run(async () => {
    const result = await editRequest('/publish', { method: 'POST', data });
    Object.assign(museum, result);
    render();
    document.querySelector('#share').scrollIntoView({ block: 'start' });
  }, 'Museum published.');
});

for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const input = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(input.value);
      report('Link copied.');
    } catch {
      input.focus();
      input.select();
      report('Copy the selected link.');
    }
  });
}

try {
  credentials = readEditLink();
  if (credentials) {
    await run(async () => {
      try { await refresh(true); }
      catch (error) {
        expired = true;
        throw error;
      }
    }, '');
  }
} catch (error) {
  expired = true;
  report(error.message);
  lock();
}
lock();
setInterval(updateClock, 1000);


function compactFilename(filename) {
  const letters = Array.from(filename);
  return letters.length > 32
    ? letters.slice(0, 12).join('') + '…' + letters.slice(-19).join('')
    : filename;
}
