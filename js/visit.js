import { museumRequest, readEditLink } from './api.js';
import { createGallery } from './gallery.js';
import { createMelody } from './melody.js';

const title = document.querySelector('#title');
const welcome = document.querySelector('#welcome');
const farewell = document.querySelector('#farewell');
const farewellTitle = document.querySelector('#farewell-title');
const confetti = document.querySelector('#confetti');
const controls = document.querySelector('#controls');
const form = document.querySelector('#enter');
const world = document.querySelector('#world');
const seat = document.querySelector('#seat');
const seatLabel = document.querySelector('#seat-label');
const status = document.querySelector('#visit-status');
const query = new URLSearchParams(location.search);
const musicButton = document.querySelector('#music');
const melody = createMelody();
let gallery;
let expiryTimer;
let soundOn = false;
let musicOn = true;
let inTour = false;
let clipPlaying = false;

function updateMusic() {
  if (musicOn && inTour && !clipPlaying && !document.hidden) melody.play();
  else melody.pause();
  musicButton.textContent = musicOn ? 'Music on' : 'Music off';
  musicButton.setAttribute('aria-pressed', String(musicOn));
}

function showUnavailable(message) {
  clearTimeout(expiryTimer);
  inTour = false;
  gallery?.dispose();
  gallery = undefined;
  melody.dispose();
  farewell.hidden = true;
  confetti.replaceChildren();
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
        seatLabel.textContent = seated ? 'Stand' : 'Sit';
        seat.title = seated ? 'Stand up (E)' : 'Sit on bench (E)';
      },
      onCaption: caption => document.querySelector('#caption').textContent = caption,
      onClipStatus: message => document.querySelector('#clip-status').textContent = message,
      onClipPlaying: playing => {
        clipPlaying = playing;
        updateMusic();
      },
    });
    form.hidden = false;
  } catch {
    status.textContent = 'This device could not start WebGL. Try a browser with hardware acceleration enabled.';
    if (museum.items.length) {
      const fallback = document.createElement('div');
      fallback.className = 'item-grid';
      for (const item of museum.items) {
        const frame = document.createElement('div');
        const label = item.caption || `Frame ${item.slot}`;
        const image = document.createElement('img');
        image.src = item.image;
        image.alt = label;
        frame.append(image);
        if (item.kind === 'video') {
          const play = document.createElement('button');
          play.type = 'button';
          play.textContent = `Load clip: ${label}`;
          play.onclick = async () => {
            play.disabled = true;
            try {
              const { url } = await museumRequest(path + '/clip/' + item.id, { credentials });
              if (!frame.isConnected) return;
              const video = document.createElement('video');
              video.controls = true;
              video.playsInline = true;
              video.poster = item.image;
              video.width = 240;
              video.setAttribute('aria-label', label);
              video.addEventListener('error', () => {
                video.remove();
                image.hidden = false;
                play.hidden = false;
                play.disabled = false;
                play.textContent = `Retry clip: ${label}`;
              }, { once: true });
              frame.append(video);
              image.hidden = true;
              play.hidden = true;
              video.src = url;
              video.play().catch(() => {});
            } catch {
              play.textContent = `Retry clip: ${label}`;
              play.disabled = false;
            }
          };
          frame.append(play);
        }
        fallback.append(frame);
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
  inTour = true;
  updateMusic();
  welcome.hidden = true;
  controls.hidden = false;
  document.activeElement?.blur();
});
function celebrate() {
  confetti.replaceChildren();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  for (let index = 0; index < 34; index++) {
    const piece = document.createElement('span');
    confetti.append(piece);
    const start = (index * 37) % 100;
    const drift = (index % 2 ? 1 : -1) * (5 + index % 12);
    const animation = piece.animate([
      { transform: `translate(${start}vw, -10vh) rotate(${index * 21}deg)`, opacity: 1 },
      { opacity: 1, offset: .7 },
      { transform: `translate(${start + drift}vw, 105vh) rotate(${720 + index * 21}deg)`, opacity: 0 },
    ], { duration: 1600 + index % 8 * 135, delay: index % 6 * 58, fill: 'both' });
    animation.finished.then(() => piece.remove(), () => {});
  }
}

document.querySelector('#leave').onclick = () => {
  inTour = false;
  resetJoystick();
  gallery?.leave();
  updateMusic();
  controls.hidden = true;
  farewell.hidden = false;
  farewellTitle.focus();
  celebrate();
};
document.querySelector('#revisit').onclick = () => {
  farewell.hidden = true;
  confetti.replaceChildren();
  welcome.hidden = false;
  form.querySelector('button').focus();
};
seat.onclick = () => { gallery?.toggleSeat(); seat.blur(); };
musicButton.onclick = () => {
  musicOn = !musicOn;
  updateMusic();
};
document.querySelector('#sound').onclick = event => {
  soundOn = !soundOn;
  gallery?.sound(soundOn);
  event.currentTarget.textContent = soundOn ? 'Clip sound on' : 'Clip sound off';
  event.currentTarget.setAttribute('aria-pressed', String(soundOn));
};
const joystick = document.querySelector('#touch');
const knob = joystick.querySelector('.joystick-knob');
let joystickPointer = null;

function resetJoystick() {
  joystickPointer = null;
  knob.style.transform = '';
  gallery?.move(0, 0);
}

function dragJoystick(event) {
  const bounds = joystick.getBoundingClientRect();
  const radius = bounds.width * .32;
  const x = event.clientX - bounds.left - bounds.width / 2;
  const y = event.clientY - bounds.top - bounds.height / 2;
  const distance = Math.hypot(x, y);
  const scale = distance > radius ? radius / distance : 1;
  knob.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
  const strength = Math.max(0, (Math.min(distance / radius, 1) - .12) / .88);
  gallery?.move(distance ? x / distance * strength : 0, distance ? -y / distance * strength : 0);
}

joystick.addEventListener('pointerdown', event => {
  if (!inTour || joystickPointer !== null || event.button !== 0) return;
  event.preventDefault();
  joystickPointer = event.pointerId;
  joystick.setPointerCapture(event.pointerId);
});
joystick.addEventListener('pointermove', event => {
  if (event.pointerId === joystickPointer) dragJoystick(event);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  joystick.addEventListener(type, event => {
    if (event.pointerId === joystickPointer) resetJoystick();
  });
}
addEventListener('blur', resetJoystick);
document.addEventListener('visibilitychange', updateMusic);
addEventListener('pagehide', event => {
  resetJoystick();
  melody.pause();
  if (!event.persisted) {
    inTour = false;
    gallery?.dispose();
    melody.dispose();
  }
});
addEventListener('pageshow', updateMusic);
