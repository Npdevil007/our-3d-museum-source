import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output } from 'mediabunny';

const PHOTO_LIMIT = 15_000_000;
const CLIP_LIMIT = 20_000_000;

function webp(source, width, height, maxSize, ratio = 0, quality = .8) {
  const w = ratio ? Math.min(width, height * ratio) : width;
  const h = ratio ? Math.min(height, width / ratio) : height;
  const scale = Math.min(1, maxSize / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  canvas.getContext('2d').drawImage(source, (width - w) / 2, (height - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob?.type === 'image/webp') resolve(blob);
    else reject(new Error('This browser could not create a WebP image.'));
  }, 'image/webp', quality));
}

async function decodePhoto(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Some browsers can display images they cannot decode as ImageBitmaps.
    }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    return {
      source: image, width: image.naturalWidth, height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This browser could not decode the photo. Try exporting it as JPEG or PNG.');
  }
}

export async function readMediaFile(file) {
  if (!file.size) throw new Error('This file is empty. Select a local copy and retry.');
  try {
    return new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified });
  } catch {
    throw new Error('The browser could not read this file. Download it to your device, select it again, and retry.');
  }
}

export async function compressPhoto(file, crop) {
  if (file.size > PHOTO_LIMIT) throw new Error('Select a photo under 15 MB.');
  const { source, width, height, release } = await decodePhoto(file);
  try {
    return await webp(source, width, height, 2048, crop);
  } finally {
    release();
  }
}

function mediaEvent(video, event) {
  return new Promise((resolve, reject) => {
    const finish = (callback, value) => {
      clearTimeout(timeout);
      video.removeEventListener(event, succeed);
      video.removeEventListener('error', fail);
      callback(value);
    };
    const succeed = () => finish(resolve);
    const fail = () => finish(reject, new Error('This clip could not be played in this browser.'));
    const timeout = setTimeout(fail, 8000);
    video.addEventListener(event, succeed);
    video.addEventListener('error', fail);
  });
}

async function posterFor(file) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(file);
  try {
    const loaded = mediaEvent(video, 'loadeddata');
    video.src = url;
    await loaded;
    return await webp(video, video.videoWidth, video.videoHeight, 480, 0, .75);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export async function openClip(file, formats = ALL_FORMATS) {
  const input = new Input({ source: new BlobSource(file), formats });
  try {
    const video = await input.getPrimaryVideoTrack();
    const duration = await input.computeDuration();
    if (!video || !Number.isFinite(duration) || duration <= 0) throw new Error();
    return { input, video, duration, format: await input.getFormat() };
  } catch {
    input.dispose();
    throw new Error('This browser could not open this video container. Try exporting it as an H.264 MP4.');
  }
}

export async function prepareClip(file, from, to, report) {
  const { input, video, duration, format } = await openClip(file);
  try {
    const start = Number(from);
    const end = Number(to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > duration ||
        end <= start || end - start > 15) throw new Error('Select a clip range of up to 15 seconds.');
    const full = start === 0 && end === duration;
    const width = await video.getDisplayWidth();
    const height = await video.getDisplayHeight();
    const scale = Math.min(1, 1280 / Math.max(width, height), 720 / Math.min(width, height));
    const compliant = format === MP4 && full && file.size <= CLIP_LIMIT && await video.getCodec() === 'avc';
    let result = file.slice(0, file.size, 'video/mp4');
    if (!compliant || (globalThis.VideoEncoder && (file.size > 10_000_000 || scale < 1))) {
      try {
        const target = new BufferTarget();
        const output = new Output({ target, format: new Mp4OutputFormat({ fastStart: 'in-memory' }) });
        const conversion = await Conversion.init({
          input, output, trim: full ? undefined : { start, end },
          tags: {}, tracks: 'primary',
          video: {
            codec: 'avc', bitrate: 3_200_000, frameRate: 30,
            width: Math.max(2, Math.floor(width * scale / 2) * 2),
            height: Math.max(2, Math.floor(height * scale / 2) * 2),
            fit: 'contain',
          },
          audio: { codec: 'aac', bitrate: 96_000 },
          showWarnings: false,
        });
        if (!conversion.isValid || !conversion.utilizedTracks.includes(video) ||
            conversion.discardedTracks.some(({ track }) => track.type === 'audio')) throw new Error();
        conversion.onProgress = progress => report(`Compressing clip… ${Math.round(progress * 100)}%`);
        await conversion.execute();
        result = new Blob([target.buffer], { type: 'video/mp4' });
      } catch {
        if (!compliant) {
          throw new Error('This browser could not compress the clip. Try Chrome or an H.264 MP4 already within 15 seconds and 20 MB.');
        }
      }
    }
    if (result.size > CLIP_LIMIT) throw new Error('The compressed clip must be 20 MB or smaller.');
    const output = await openClip(result, [MP4]);
    try {
      if (output.duration > 15) {
        throw new Error('Encoding rounded this clip over 15 seconds. Reduce the end time slightly and retry.');
      }
    } finally {
      output.input.dispose();
    }
    return { file: result, poster: await posterFor(result) };
  } finally {
    input.dispose();
  }
}
