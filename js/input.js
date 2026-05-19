import * as THREE from 'three';
import { renderer } from './scene.js';
import { STATE, input, FMS } from './state.js';
import { resetAircraft, setAircraftType, failEngine, restoreEngines } from './aircraft.js';
import { setWeather } from './world/weather.js';
import { initAudio, AUDIO } from './audio.js';

// ----- Keyboard
addEventListener('keydown', (ev) => {
    const k = ev.key.toLowerCase();
    if (k in input) input[k] = 1;
    if (k === 'shift') input.shift = 1;
    if (k === 'control') input.ctrl = 1;
    if (k === 'f') STATE.flapsNotch = Math.min(4, STATE.flapsNotch + 1);
    if (k === 'g') STATE.flapsNotch = Math.max(0, STATE.flapsNotch - 1);
    if (k === 'l') STATE.gearDown = !STATE.gearDown;
    if (k === 'c') STATE.cameraMode = (STATE.cameraMode + 1) % 3;
    if (k === 'r') resetAircraft();
});
addEventListener('keyup', (ev) => {
    const k = ev.key.toLowerCase();
    if (k in input) input[k] = 0;
    if (k === 'shift') input.shift = 0;
    if (k === 'control') input.ctrl = 0;
});

// ----- Plane picker
document.getElementById('planePicker').addEventListener('change', (ev) => {
    setAircraftType(ev.target.value);
    rebuildEngineButtons();
});

// ----- Audio toggle
document.getElementById('audio-btn').addEventListener('click', () => {
    STATE.audioOn = !STATE.audioOn;
    const btn = document.getElementById('audio-btn');
    if (STATE.audioOn) {
        initAudio();
        AUDIO.ctx.resume();
        btn.classList.add('on');
        btn.innerHTML = '\u{1F50A} AUDIO ON';
    } else {
        if (AUDIO.ctx) AUDIO.ctx.suspend();
        btn.classList.remove('on');
        btn.innerHTML = '\u{1F50A} AUDIO OFF';
    }
});

// ----- Time of day
document.getElementById('tod-slider').addEventListener('input', (ev) => {
    STATE.timeOfDay = parseFloat(ev.target.value);
});
function setTimeScale(s, btnId) {
    STATE.timeScale = s;
    for (const id of ['tod-pause', 'tod-slow', 'tod-fast', 'tod-vfast']) {
        document.getElementById(id).classList.toggle('on', id === btnId);
    }
}
document.getElementById('tod-pause').addEventListener('click', () => setTimeScale(0, 'tod-pause'));
document.getElementById('tod-slow').addEventListener('click',  () => setTimeScale(1, 'tod-slow'));
document.getElementById('tod-fast').addEventListener('click',  () => setTimeScale(60, 'tod-fast'));
document.getElementById('tod-vfast').addEventListener('click', () => setTimeScale(600, 'tod-vfast'));
setTimeScale(0, 'tod-pause');

// ----- Weather
function setWxBtn(mode, btnId) {
    setWeather(mode);
    for (const id of ['wx-clear','wx-scattered','wx-broken','wx-rain']) {
        document.getElementById(id).classList.toggle('on', id === btnId);
    }
}
document.getElementById('wx-clear').addEventListener('click',     () => setWxBtn('clear', 'wx-clear'));
document.getElementById('wx-scattered').addEventListener('click', () => setWxBtn('scattered', 'wx-scattered'));
document.getElementById('wx-broken').addEventListener('click',    () => setWxBtn('broken', 'wx-broken'));
document.getElementById('wx-rain').addEventListener('click',      () => setWxBtn('rain', 'wx-rain'));
setWxBtn('scattered', 'wx-scattered');

// ----- Mouse-look in cockpit
renderer.domElement.addEventListener('click', () => {
    if (STATE.cameraMode === 1 && document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock();
    }
});
addEventListener('mousemove', (ev) => {
    if (document.pointerLockElement === renderer.domElement) {
        STATE.lookYaw   -= ev.movementX * 0.002;
        STATE.lookPitch -= ev.movementY * 0.002;
        STATE.lookPitch = THREE.MathUtils.clamp(STATE.lookPitch, -1.0, 1.0);
        STATE.lookYaw   = THREE.MathUtils.clamp(STATE.lookYaw,   -1.8, 1.8);
    }
});

// ----- Autopilot panel
{
    const ap = STATE.ap;
    document.getElementById('ap-master').addEventListener('click', () => {
        ap.masterOn = !ap.masterOn;
        if (!ap.masterOn) { ap.locCaptured = ap.gsCaptured = false; }
    });
    document.getElementById('ap-at').addEventListener('click', () => { ap.autoThr = !ap.autoThr; });
    document.getElementById('ap-appr').addEventListener('click', () => {
        ap.apprArmed = !ap.apprArmed;
        if (!ap.apprArmed) { ap.locCaptured = ap.gsCaptured = false; }
    });
    document.getElementById('ap-hdg-btn').addEventListener('click', () => { ap.hdgHold = !ap.hdgHold; });
    document.getElementById('ap-alt-btn').addEventListener('click', () => { ap.altHold = !ap.altHold; });
    document.getElementById('ap-ias-btn').addEventListener('click', () => { ap.iasHold = !ap.iasHold; ap.autoThr = ap.iasHold; });
    document.getElementById('ap-lnav-btn').addEventListener('click', () => { ap.lnav = !ap.lnav; });
    document.getElementById('ap-wp-prev').addEventListener('click', () => { ap.nextWp = (ap.nextWp - 1 + FMS.waypoints.length) % FMS.waypoints.length; });
    document.getElementById('ap-wp-next').addEventListener('click', () => { ap.nextWp = (ap.nextWp + 1) % FMS.waypoints.length; });
    document.querySelectorAll('#ap-panel [data-knob]').forEach(btn => {
        btn.addEventListener('click', () => {
            const knob = btn.dataset.knob;
            const d = parseInt(btn.dataset.d, 10);
            if (knob === 'hdg') ap.hdgTarget = ((ap.hdgTarget + d) % 360 + 360) % 360;
            if (knob === 'alt') ap.altTarget = Math.max(0, Math.min(45000, ap.altTarget + d));
            if (knob === 'ias') ap.iasTarget = Math.max(80, Math.min(STATE.spec.vMaxKt, ap.iasTarget + d));
        });
    });
}

// ----- Systems / engine buttons
export function rebuildEngineButtons() {
    const row = document.getElementById('eng-row');
    row.innerHTML = '';
    for (let i = 0; i < STATE.spec.engines; i++) {
        const b = document.createElement('button');
        b.className = 'eng-btn';
        b.innerText = 'E' + (i + 1);
        b.addEventListener('click', () => {
            if (STATE.engineFail[i]) STATE.engineFail[i] = false;
            else failEngine(i);
        });
        row.appendChild(b);
    }
}
document.getElementById('eng-restore').addEventListener('click', () => restoreEngines());
