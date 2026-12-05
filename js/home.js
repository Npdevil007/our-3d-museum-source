import { createGallery } from './gallery.js';

try {
  const view = createGallery(document.querySelector('#gallery-preview'), { demo: true, interactive: false });
  addEventListener('pagehide', event => { if (!event.persisted) view.dispose(); });
} catch {
  // The landing page remains usable when WebGL is disabled.
}
