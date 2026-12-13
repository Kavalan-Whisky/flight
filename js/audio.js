import { S } from './state.js';
import { clamp } from './config.js';

// Procedural WebAudio: engine hum + fan/prop, wind rush, warnings, touchdown.
let ctx = null, master, engineOsc, engineOsc2, engineGain, engineFilter,
  windSrc, windGain, windFilter, lastBeep = 0, lastCallout = 0;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain(); master.gain.value = S.muted ? 0 : 0.85;
  master.connect(ctx.destination);
  // engine: two detuned oscillators through a lowpass
  engineFilter = ctx.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
  engineGain = ctx.createGain(); engineGain.gain.value = 0;
  engineOsc = ctx.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 55;
  engineOsc2 = ctx.createOscillator(); engineOsc2.type = 'triangle'; engineOsc2.frequency.value = 110;
  const g2 = ctx.createGain(); g2.gain.value = 0.5;
  engineOsc.connect(engineFilter); engineOsc2.connect(g2); g2.connect(engineFilter);
  engineFilter.connect(engineGain); engineGain.connect(master);
  engineOsc.start(); engineOsc2.start();
  // wind: filtered noise loop
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; data[i] = last * 3.2; }
  windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 600; windFilter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
  windSrc.start();
}

export function setMuted(m) {
  S.muted = m;
  if (master) master.gain.linearRampToValueAtTime(m ? 0 : 0.85, ctx.currentTime + 0.15);
}

export function updateAudio() {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime, jet = S.spec.kind === 'jet';
  const flying = S.mode === 'flying';
  const n1 = flying ? S.n1 : 0;
  const baseFreq = jet ? 42 + n1 * 118 : 28 + n1 * 74;
  engineOsc.frequency.setTargetAtTime(baseFreq, t, 0.12);
  engineOsc2.frequency.setTargetAtTime(baseFreq * (jet ? 2.02 : 2), t, 0.12);
  engineFilter.frequency.setTargetAtTime(jet ? 260 + n1 * 1500 : 220 + n1 * 700, t, 0.15);
  const cockpit = S.cameraMode === 0;
  engineGain.gain.setTargetAtTime(flying ? (0.015 + n1 * (cockpit ? 0.055 : 0.11)) : 0, t, 0.2);
  const windAmt = flying ? clamp(S.iasKt / 340, 0, 1) : 0;
  windGain.gain.setTargetAtTime(windAmt * windAmt * (cockpit ? 0.16 : 0.3), t, 0.25);
  windFilter.frequency.setTargetAtTime(380 + windAmt * 1500, t, 0.3);
  // stall / GPWS warning beeps
  if (flying && (S.stall || S.gpws) && t - lastBeep > 0.85) {
    lastBeep = t; beep(S.stall ? 880 : 660, 0.16, 0.12);
    if (S.gpws) setTimeout(() => beep(660, 0.16, 0.12), 210);
  }
}

export function beep(freq = 880, dur = 0.12, vol = 0.08) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.02);
}
export function click() { beep(1250, 0.045, 0.035); }
export function callout() {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (t - lastCallout < 1) return;
  lastCallout = t; beep(740, 0.1, 0.07); setTimeout(() => beep(990, 0.12, 0.07), 130);
}
export function touchdownSound(vy) {
  if (!ctx) return;
  const strength = clamp(Math.abs(vy) / 4, 0.15, 1);
  const len = ctx.sampleRate * 0.28;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
  const g = ctx.createGain(); g.gain.value = strength * 0.5;
  src.connect(f); f.connect(g); g.connect(master); src.start();
  beep(180, 0.2, strength * 0.12);
}
export function crashSound() {
  touchdownSound(-9);
  setTimeout(() => beep(90, 0.7, 0.22), 60);
}
