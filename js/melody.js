// Original melody composed for the museum. No recordings or samples are used.
const beat = 60 / 76;
const bars = [
  { bass: [48, 55], chord: [60, 64, 67, 71], melody: [[0, 76], [1.5, 79], [2.5, 74]] },
  { bass: [45, 52], chord: [57, 60, 64, 67], melody: [[0, 72], [1, 76], [3, 71]] },
  { bass: [41, 48], chord: [57, 60, 64, 65], melody: [[0, 72], [1.5, 69], [2.5, 67]] },
  { bass: [43, 50], chord: [59, 62, 65, 69], melody: [[0, 74], [2, 71], [3, 69]] },
  { bass: [48, 55], chord: [60, 64, 67, 74], melody: [[0, 76], [1, 74], [2, 79], [3, 76]] },
  { bass: [45, 52], chord: [57, 60, 64, 67], melody: [[0, 72], [1.5, 76], [3, 81]] },
  { bass: [41, 48], chord: [57, 60, 64, 65], melody: [[0, 79], [1.5, 77], [2.5, 76]] },
  { bass: [43, 50], chord: [59, 62, 65, 67], melody: [[0, 74], [1.5, 71], [3, 74]] },
];

function renderLoop(context) {
  const rate = 24000;
  const length = Math.round(bars.length * 4 * beat * rate);
  const buffer = context.createBuffer(2, length, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  function note(pitch, at, duration, volume, pan) {
    const size = Math.round(duration * rate);
    const offset = Math.round(at * beat * rate);
    const phaseStep = 2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12) / rate;
    const attack = Math.round(.025 * rate);
    const tail = Math.round(.22 * rate);
    const delay = Math.round(.19 * rate);
    const decay = Math.exp(-2.7 / size);
    let envelope = volume;

    for (let i = 0; i < size; i++) {
      const phase = i * phaseStep;
      const shaped = Math.min(1, i / attack, (size - i) / tail) * envelope;
      const sample = shaped * (Math.sin(phase) + .24 * Math.sin(phase * 2) + .07 * Math.sin(phase * 3));
      const index = (i + offset) % length;
      const echo = (index + delay) % length;
      left[index] += sample * (1 - pan);
      right[index] += sample * pan;
      left[echo] += sample * pan * .22;
      right[echo] += sample * (1 - pan) * .22;
      envelope *= decay;
    }
  }

  for (const [index, bar] of bars.entries()) {
    const at = index * 4;
    bar.bass.forEach((pitch, i) => note(pitch, at + i * 2, 2.2, .17, .39));
    bar.chord.forEach((pitch, i) => note(pitch, at + i * .5, 1.9, .10, .34 + i * .10));
    for (const [offset, pitch] of bar.melody) note(pitch, at + offset, 1.8, .16, .58);
  }
  return buffer;
}

export function createMelody() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  let context;
  let source;

  return {
    play() {
      if (!Audio) return;
      if (!context) {
        context = new Audio();
        const gain = context.createGain();
        gain.gain.value = .17;
        gain.connect(context.destination);
        source = context.createBufferSource();
        source.buffer = renderLoop(context);
        source.loop = true;
        source.connect(gain);
        source.start();
      }
      context.resume().catch(() => {});
    },
    pause() {
      if (context) context.suspend().catch(() => {});
    },
    dispose() {
      if (!context) return;
      source.stop();
      context.close().catch(() => {});
      context = undefined;
      source = undefined;
    },
  };
}
