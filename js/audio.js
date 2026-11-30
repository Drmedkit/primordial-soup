// OERSOEP — geluid: synthetische diepzee-ambience en interface-blieps (WebAudio, geen assets)

let ctx = null;
let master = null;
let ambienceNodes = [];
let aan = true;

function ensure() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = aan ? 0.5 : 0;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function toggleSound() {
  aan = !aan;
  if (master) master.gain.linearRampToValueAtTime(aan ? 0.5 : 0, ensure().currentTime + 0.2);
  return aan;
}

export function soundOn() { return aan; }

export function startAmbience() {
  const c = ensure();
  stopAmbience();
  // twee diepe, licht ontstemde sinussen + gefilterde ruis = onderwaterdrone
  const freqs = [55, 55.7, 110.3];
  for (const f of freqs) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.value = 0.018;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.07 + Math.random() * 0.08;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.01;
    lfo.connect(lfoG); lfoG.connect(g.gain);
    o.connect(g); g.connect(master);
    o.start(); lfo.start();
    ambienceNodes.push(o, lfo);
  }
  const bufferSize = c.sampleRate * 2;
  const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  const noise = c.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = 220;
  const ng = c.createGain();
  ng.gain.value = 0.05;
  noise.connect(filt); filt.connect(ng); ng.connect(master);
  noise.start();
  ambienceNodes.push(noise);
}

export function stopAmbience() {
  for (const n of ambienceNodes) { try { n.stop(); } catch {} }
  ambienceNodes = [];
}

function blip(freq, dur, type = 'sine', vol = 0.12) {
  const c = ensure();
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start();
  o.stop(c.currentTime + dur);
}

export const sfx = {
  absorb() { blip(620 + Math.random() * 140, 0.12, 'sine', 0.05); },
  klik() { blip(880, 0.06, 'triangle', 0.08); },
  plaats() { blip(440, 0.15, 'triangle', 0.1); blip(660, 0.2, 'sine', 0.06); },
  fout() { blip(160, 0.25, 'sawtooth', 0.07); },
  waarschuwing() { blip(330, 0.3, 'square', 0.05); },
  deel() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => blip(f, 0.4, 'sine', 0.1), i * 110));
  },
  dood() {
    [392, 311, 233, 175].forEach((f, i) => setTimeout(() => blip(f, 0.5, 'sine', 0.09), i * 160));
  },
  schade() { blip(110, 0.18, 'sawtooth', 0.09); },
};
