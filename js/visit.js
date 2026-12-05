import { museumRequest, readEditLink } from './api.js';
import { createGallery } from './gallery.js';

const title = document.querySelector('#title');
const welcome = document.querySelector('#welcome');
const controls = document.querySelector('#controls');
const form = document.querySelector('#enter');
const world = document.querySelector('#world');
const seat = document.querySelector('#seat');
const status = document.querySelector('#visit-status');
const query = new URLSearchParams(location.search);
let gallery;
let expiryTimer;
let soundOn = false;

function showUnavailable(message) {
  clearTimeout(expiryTimer);
  gallery?.dispose();
  gallery = undefined;
  welcome.hidden = false;
  controls.hidden = true;
  form.hidden = true;
  title.textContent = 'Museum unavailable';
  status.textContent = message;
  document.querySelector('#greeting').textContent = '';
  document.querySelector('#note').hidden = true;
  document.querySelector('#from').hidden = true;
}

try {
  const credentials = readEditLink();
  const token = query.get('view');
  const demo = query.get('demo') === '1' && !credentials && !token;
  const path = credentials ? '/edit/' + credentials.id : '/view/' + token;
  if (!demo && !credentials && !token) throw new Error('Open the view link shared by the creator.');
  const museum = demo ? { title: 'The gallery', items: [] } : await museumRequest(path, { credentials });
  title.textContent = museum.title;
  document.title = museum.title + ' | Our Museum';
  if (museum.recipient) document.querySelector('#greeting').textContent = 'Welcome, ' + museum.recipient;
  for (const [key, value] of [['note', museum.note], ['from', museum.creator ? 'From ' + museum.creator : '']]) {
    const element = document.getElementById(key);
    element.textContent = value ?? '';
    element.hidden = !value;
  }
  try {
    gallery = createGallery(world, {
      museum, demo,
      loadClip: async item => (await museumRequest(path + '/clip/' + item.id, { credentials })).url,
      onBench: (available, seated) => {
        seat.hidden = !available;
        seat.textContent = seated ? 'Stand up' : 'Sit on bench';
      },
      onCaption: caption => document.querySelector('#caption').textContent = caption,
      onClipStatus: message => document.querySelector('#clip-status').textContent = message,
    });
    form.hidden = false;
  } catch {
    status.textContent = 'This device could not start WebGL. Try a browser with hardware acceleration enabled.';
    if (museum.items.length) {
      const fallback = document.createElement('div');
      fallback.className = 'item-grid';
      for (const item of museum.items) {
        const image = document.createElement('img');
        image.src = item.image;
        image.alt = item.caption || `Frame ${item.slot}`;
        fallback.append(image);
      }
      document.querySelector('.welcome-content').append(fallback);
    }
  }
  if (museum.expires_at) {
    const expire = () => {
      document.querySelector('.welcome-content > .item-grid')?.remove();
      showUnavailable('This museum has expired.');
    };
    expiryTimer = setTimeout(expire, Math.max(0, Date.parse(museum.expires_at) - Date.now()));
    document.addEventListener('visibilitychange', () => {
      if (Date.parse(museum.expires_at) <= Date.now()) expire();
    });
  }
} catch (error) {
  showUnavailable(error.message);
}

form.addEventListener('change', () => {
  form.elements.display.placeholder = form.elements.character.value;
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!gallery) return;
  const choice = form.elements.character.value;
  document.querySelector('#visitor-name').textContent = form.elements.display.value.trim() || choice;
  gallery.enter(choice);
  welcome.hidden = true;
  controls.hidden = false;
  document.activeElement?.blur();
});
document.querySelector('#leave').onclick = () => {
  gallery?.leave();
  welcome.hidden = false;
  controls.hidden = true;
};
seat.onclick = () => { gallery?.toggleSeat(); seat.blur(); };
document.querySelector('#sound').onclick = event => {
  soundOn = !soundOn;
  gallery?.sound(soundOn);
  event.currentTarget.textContent = soundOn ? 'Sound on' : 'Sound off';
  event.currentTarget.setAttribute('aria-pressed', String(soundOn));
};
for (const button of document.querySelectorAll('#touch button')) {
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    gallery?.press(button.dataset.key, true);
  });
  button.addEventListener('lostpointercapture', () => gallery?.press(button.dataset.key, false));
}
addEventListener('pagehide', event => { if (!event.persisted) gallery?.dispose(); });
