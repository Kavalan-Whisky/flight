import * as THREE from 'three';
import { aircraft } from './scene.js';
import { STATE, M_TO_FT } from './state.js';
import { terrainHeight } from './world/terrain.js';

export const AUDIO = {
    ctx: null, master: null,
    engOsc: null, engGain: null, engHi: null, engHiGain: null,
    windSrc: null, windGain: null, windFilter: null,
    rumbleSrc: null, rumbleGain: null,
};

export function initAudio() {
    if (AUDIO.ctx) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    AUDIO.ctx = ctx;
    AUDIO.master = ctx.createGain();
    AUDIO.master.gain.value = 0.7;
    AUDIO.master.connect(ctx.destination);

    AUDIO.engOsc = ctx.createOscillator();
    AUDIO.engOsc.type = 'sawtooth';
    AUDIO.engOsc.frequency.value = 60;
    AUDIO.engGain = ctx.createGain();
    AUDIO.engGain.gain.value = 0;
    const engLP = ctx.createBiquadFilter();
    engLP.type = 'lowpass'; engLP.frequency.value = 600;
    AUDIO.engOsc.connect(engLP).connect(AUDIO.engGain).connect(AUDIO.master);
    AUDIO.engOsc.start();

    AUDIO.engHi = ctx.createOscillator();
    AUDIO.engHi.type = 'square';
    AUDIO.engHi.frequency.value = 400;
    AUDIO.engHiGain = ctx.createGain();
    AUDIO.engHiGain.gain.value = 0;
    const hiBP = ctx.createBiquadFilter();
    hiBP.type = 'bandpass'; hiBP.frequency.value = 1200; hiBP.Q.value = 3;
    AUDIO.engHi.connect(hiBP).connect(AUDIO.engHiGain).connect(AUDIO.master);
    AUDIO.engHi.start();

    const bufSize = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    AUDIO.windSrc = ctx.createBufferSource();
    AUDIO.windSrc.buffer = noiseBuf;
    AUDIO.windSrc.loop = true;
    AUDIO.windFilter = ctx.createBiquadFilter();
    AUDIO.windFilter.type = 'lowpass'; AUDIO.windFilter.frequency.value = 400;
    AUDIO.windGain = ctx.createGain();
    AUDIO.windGain.gain.value = 0;
    AUDIO.windSrc.connect(AUDIO.windFilter).connect(AUDIO.windGain).connect(AUDIO.master);
    AUDIO.windSrc.start();

    AUDIO.rumbleSrc = ctx.createBufferSource();
    AUDIO.rumbleSrc.buffer = noiseBuf;
    AUDIO.rumbleSrc.loop = true;
    const rumLP = ctx.createBiquadFilter();
    rumLP.type = 'lowpass'; rumLP.frequency.value = 90;
    AUDIO.rumbleGain = ctx.createGain();
    AUDIO.rumbleGain.gain.value = 0;
    AUDIO.rumbleSrc.connect(rumLP).connect(AUDIO.rumbleGain).connect(AUDIO.master);
    AUDIO.rumbleSrc.start();
}

export function updateAudio() {
    if (!AUDIO.ctx || !STATE.audioOn) return;
    const t = AUDIO.ctx.currentTime;
    const n1 = STATE.n1;
    const engFreq = 35 + n1 * 175;
    AUDIO.engOsc.frequency.setTargetAtTime(engFreq, t, 0.15);
    AUDIO.engGain.gain.setTargetAtTime(THREE.MathUtils.clamp(n1 * 0.18, 0, 0.22), t, 0.15);
    AUDIO.engHi.frequency.setTargetAtTime(engFreq * 6, t, 0.15);
    AUDIO.engHiGain.gain.setTargetAtTime(THREE.MathUtils.clamp((n1 - 0.4) * 0.08, 0, 0.06), t, 0.15);
    const ias = STATE.iasKt;
    AUDIO.windGain.gain.setTargetAtTime(THREE.MathUtils.clamp((ias - 40) / 320, 0, 0.35), t, 0.2);
    AUDIO.windFilter.frequency.setTargetAtTime(300 + Math.min(1500, ias * 6), t, 0.2);
    AUDIO.rumbleGain.gain.setTargetAtTime(THREE.MathUtils.clamp(n1 * 0.12, 0, 0.14), t, 0.2);
}

// GPWS
const GPWS = { callouts: new Set(), pullUpLast: 0 };

function gpwsBeep(freqs, dur, gain = 0.18) {
    if (!AUDIO.ctx) return;
    const t0 = AUDIO.ctx.currentTime;
    for (let i = 0; i < freqs.length; i++) {
        const o = AUDIO.ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = freqs[i];
        const g = AUDIO.ctx.createGain();
        g.gain.setValueAtTime(0, t0 + i * dur);
        g.gain.linearRampToValueAtTime(gain, t0 + i * dur + 0.02);
        g.gain.linearRampToValueAtTime(gain, t0 + (i + 1) * dur - 0.02);
        g.gain.linearRampToValueAtTime(0, t0 + (i + 1) * dur);
        o.connect(g).connect(AUDIO.master);
        o.start(t0 + i * dur);
        o.stop(t0 + (i + 1) * dur + 0.05);
    }
}

export function gpwsStep(dt) {
    if (!STATE.audioOn || !AUDIO.ctx) return;
    const agl = Math.max(0, aircraft.position.y - terrainHeight(aircraft.position.x, aircraft.position.z));
    const aglFt = agl * M_TO_FT;
    const vs = STATE.verticalSpeedFpm;
    const now = AUDIO.ctx.currentTime;
    if (aglFt < 2500 && aglFt > 50 && vs < -2000 && (now - GPWS.pullUpLast) > 2) {
        gpwsBeep([520, 440, 520, 440], 0.18, 0.22);
        GPWS.pullUpLast = now;
    }
    const calls = [2500, 1000, 500, 400, 300, 200, 100, 50, 40, 30, 20, 10];
    for (const c of calls) {
        const key = 'c' + c;
        if (aglFt < c && aglFt > c - 30 && vs < -100 && !GPWS.callouts.has(key)) {
            GPWS.callouts.add(key);
            const f = 300 + c * 0.3;
            gpwsBeep([f, f * 1.05], 0.12, 0.16);
        }
    }
    if (vs > 100 && aglFt > 2600) GPWS.callouts.clear();
}
