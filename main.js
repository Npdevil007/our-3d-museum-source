import { deadline, editUrl, museumRequest, readEditLink, viewUrl } from './js/api.js';

const details = document.querySelector('#details');
const upload = document.querySelector('#upload');
const publish = document.querySelector('#publish');
const status = document.querySelector('#status');
const itemGrid = document.querySelector('#items');
const fields = ['title', 'creator', 'recipient', 'note', 'theme'];
const locations = [
  'Left wall, upper', 'Left wall, lower', 'Upper pedestal', 'Lower pedestal',
  'Divider, left upper', 'Divider, left lower', 'South wall, left', 'South wall, right',
  'Divider, right upper', 'Divider, right lower', 'Easel, top', 'Easel, bottom',
  'North wall', 'Right wall, lower', 'Right wall, upper',
];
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

function lock() {
  for (const control of document.querySelectorAll('form button, form input, form select, form textarea, #items button, #items input, #items select')) {
    control.disabled = busy || expired;
  }
  publish.querySelector('button').disabled = busy || expired || !publish.querySelector('input').checked;
}

async function run(action, success) {
  if (busy || expired) return;
  busy = true;
  lock();
  report('Saving…');
  try {
    await action();
    report(success);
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
  return file.type === 'video/mp4' || /\.mp4$/i.test(file.name);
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

upload.addEventListener('submit', event => {
  event.preventDefault();
  const file = upload.elements.media.files[0];
  if (!file) return;
  const { slot, caption, crop, start, end } = Object.fromEntries(new FormData(upload));
  run(async () => {
    const { compressPhoto, prepareClip } = await import('./js/media.js');
    const data = new FormData();
    data.append('caption', caption);
    if (isVideo(file)) {
      const result = await prepareClip(file, start, end, report);
      data.append('kind', 'video');
      data.append('file', result.file, 'clip.mp4');
      data.append('poster', result.poster, 'poster.webp');
    } else {
      data.append('kind', 'image');
      data.append('file', await compressPhoto(file, Number(crop)), 'photo.webp');
    }
    report('Uploading media…');
    await editRequest('/slot/' + slot, { method: 'PUT', data });
    upload.reset();
    ++fileVersion;
    clearPreview();
    await refresh();
  }, 'Media saved to the gallery.');
});

publish.querySelector('input').addEventListener('change', lock);
publish.addEventListener('submit', event => {
  event.preventDefault();
  if (!publish.querySelector('input').checked) return;
  run(async () => {
    const result = await editRequest('/publish', { method: 'POST', data: { confirmed: true } });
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
setInterval(updateClock, 1000);
