import * as THREE from 'three';
import { scene, sun, aircraft, WORLD } from './scene.js';
import {
    STATE, FLAPS, FMS, MS_TO_KT, M_TO_FT,
    NOSE_LOCAL,
} from './state.js';
import { computeILS } from './autopilot.js';

let stallBlink = 0;
let _els = null;
function els() {
    if (_els) return _els;
    _els = {
        adiBall: document.getElementById('adi-ball'),
        stallFlash: document.getElementById('stall-flash'),
        ltGear: document.getElementById('lt-gear'),
        ltFlaps: document.getElementById('lt-flaps'),
        ltSpoil: document.getElementById('lt-spoil'),
        ltStall: document.getElementById('lt-stall'),
        ltOver: document.getElementById('lt-overspd'),
    };
    return _els;
}

export function updateHUD(dt) {
    const e = els();
    const spec = STATE.spec;
    const ias = STATE.iasKt;
    const altFt = aircraft.position.y * M_TO_FT;

    document.getElementById('hud-speed').innerText = Math.max(0, Math.round(ias));
    document.getElementById('hud-mach').innerText = STATE.machNumber.toFixed(2);
    document.getElementById('hud-alt').innerText = Math.max(0, Math.round(altFt));
    document.getElementById('hud-vs').innerText = Math.round(STATE.verticalSpeedFpm);
    document.getElementById('hud-throttle').innerText = Math.round(STATE.throttle * 100) + '%';
    document.getElementById('hud-throttle-bar').style.width = (STATE.throttle * 100) + '%';
    document.getElementById('hud-n1').innerText = Math.round(STATE.n1 * 100) + '%';
    document.getElementById('hud-n1-bar').style.width = (STATE.n1 * 100) + '%';
    document.getElementById('hud-flaps').innerText = STATE.flapsNotch === 0 ? 'UP' : (FLAPS[STATE.flapsNotch].deg + '°');
    document.getElementById('hud-gear').innerText = STATE.gearDown ? 'DOWN' : 'UP';
    document.getElementById('hud-aoa').innerText = STATE.aoaDeg.toFixed(1) + '°';

    const nose = NOSE_LOCAL.clone().applyQuaternion(aircraft.quaternion);
    let hdg = (Math.atan2(nose.x, nose.z) * 180 / Math.PI + 360) % 360;
    document.getElementById('heading-marker').innerText = String(Math.round(hdg)).padStart(3, '0');

    const eul = new THREE.Euler().setFromQuaternion(aircraft.quaternion, 'ZYX');
    const pitchDeg = THREE.MathUtils.radToDeg(eul.x);
    const rollDeg  = THREE.MathUtils.radToDeg(eul.z);
    const pitchPx = THREE.MathUtils.clamp(pitchDeg * 2, -120, 120);
    e.adiBall.setAttribute('transform', `rotate(${-rollDeg}) translate(0 ${pitchPx})`);

    e.ltGear.classList.toggle('warn', STATE.gearDown && ias > 270);
    e.ltGear.classList.toggle('on', STATE.gearDown);
    e.ltFlaps.classList.toggle('on', STATE.flapsNotch > 0);
    e.ltFlaps.classList.toggle('warn', STATE.flapsNotch > 0 && ias > 250);

    const stalling = Math.abs(STATE.aoaDeg) > 12 && ias < spec.vStallKt * 1.15 && altFt > 5;
    if (stalling) {
        stallBlink += dt;
        e.ltStall.classList.toggle('warn', Math.floor(stallBlink * 4) % 2 === 0);
        e.stallFlash.classList.toggle('on', Math.floor(stallBlink * 4) % 2 === 0);
    } else {
        stallBlink = 0;
        e.ltStall.classList.remove('warn');
        e.stallFlash.classList.remove('on');
    }
    e.ltOver.classList.toggle('warn', ias > spec.vMaxKt);
    e.ltSpoil.classList.toggle('on', STATE.spoilersDeployed);

    const w = STATE.windSteady;
    const windMag = w.length() * MS_TO_KT;
    const windFromRad = Math.atan2(-w.x, -w.z);
    const windFromDeg = ((windFromRad * 180 / Math.PI) + 360) % 360;
    document.getElementById('wind-dir').innerText = String(Math.round(windFromDeg)).padStart(3, '0');
    document.getElementById('wind-spd').innerText = Math.round(windMag);
    const gsKt = Math.sqrt(STATE.velocity.x * STATE.velocity.x + STATE.velocity.z * STATE.velocity.z) * MS_TO_KT;
    document.getElementById('wind-gld').innerText = Math.round(gsKt);

    const ils = computeILS();
    const locD = document.getElementById('ils-loc-diamond');
    const gsD  = document.getElementById('ils-gs-diamond');
    if (ils.valid) {
        locD.style.display = '';
        gsD.style.display = '';
        const lx = THREE.MathUtils.clamp(ils.locDeg / 2.5, -1, 1) * 50;
        const gy = THREE.MathUtils.clamp(ils.gsDeg / 0.7, -1, 1) * 50;
        locD.setAttribute('transform', `translate(${lx} 0)`);
        gsD.setAttribute('transform', `translate(0 ${gy})`);
    } else {
        locD.style.display = 'none';
        gsD.style.display = 'none';
    }

    const ap = STATE.ap;
    const fma = [];
    if (ap.autoThr) fma.push('A/THR');
    if (ap.masterOn) {
        if (ap.locCaptured && ap.gsCaptured) fma.push('LOC GS');
        else if (ap.locCaptured) fma.push('LOC');
        else if (ap.apprArmed) fma.push('APPR ARM');
        else if (ap.hdgHold) fma.push('HDG ' + String(Math.round(ap.hdgTarget)).padStart(3,'0'));
        if (ap.gsCaptured) {} else if (ap.altHold) fma.push('ALT ' + ap.altTarget);
    }
    document.getElementById('ap-fma-text').innerHTML = fma.join(' &middot; ') || '&nbsp;';
    for (const id of ['ap-master','ap-at','ap-appr','ap-hdg-btn','ap-alt-btn','ap-ias-btn']) {
        const el = document.getElementById(id);
        const flags = {
            'ap-master': ap.masterOn, 'ap-at': ap.autoThr, 'ap-appr': ap.apprArmed,
            'ap-hdg-btn': ap.hdgHold, 'ap-alt-btn': ap.altHold, 'ap-ias-btn': ap.iasHold,
        };
        el.classList.toggle('on', !!flags[id]);
    }
    document.getElementById('ap-hdg-val').innerText = String(Math.round(ap.hdgTarget)).padStart(3,'0');
    document.getElementById('ap-alt-val').innerText = ap.altTarget;
    document.getElementById('ap-ias-val').innerText = ap.iasTarget;
    document.getElementById('ap-lnav-btn').classList.toggle('on', ap.lnav);
    const wp = FMS.waypoints[ap.nextWp];
    document.getElementById('ap-wp-name').innerText = wp ? wp.name : '---';

    const fuelPct = STATE.fuelStartKg > 0 ? STATE.fuelKg / STATE.fuelStartKg : 0;
    document.getElementById('sys-fuel').innerText = Math.round(STATE.fuelKg) + ' kg';
    document.getElementById('sys-fuel-bar').style.width = (fuelPct * 100) + '%';
    const burnNow = STATE.engineN1.slice(0, spec.engines)
        .reduce((a, n) => a + Math.max(0, (n - 0.18) / 0.82) * spec.fuelBurnKgs, 0);
    const endurSec = burnNow > 0.01 ? STATE.fuelKg / burnNow : Infinity;
    if (isFinite(endurSec)) {
        const hh = Math.floor(endurSec / 3600);
        const mm = Math.floor((endurSec % 3600) / 60);
        document.getElementById('sys-endur').innerText = String(hh).padStart(2,'0') + ':' + String(mm).padStart(2,'0');
    } else {
        document.getElementById('sys-endur').innerText = '--:--';
    }
    document.getElementById('sys-dmg').innerText = Math.round(STATE.damage * 100) + '%';
    document.getElementById('sys-dmg-bar').style.width = (STATE.damage * 100) + '%';

    const engRow = document.getElementById('eng-row');
    for (let i = 0; i < engRow.children.length; i++) {
        const b = engRow.children[i];
        const failed = STATE.engineFail[i] || (STATE.fuelKg <= 0);
        b.classList.toggle('fail', failed);
        b.innerText = 'E' + (i + 1) + ' ' + Math.round(STATE.engineN1[i] * 100) + '%';
    }
}

const SKY_COLORS = {
    night: new THREE.Color(0x05080f),
    dawn:  new THREE.Color(0xf28a4a),
    day:   new THREE.Color(0x8ec5e8),
    dusk:  new THREE.Color(0xc0613f),
};
export function updateSky(dt) {
    STATE.timeOfDay = (STATE.timeOfDay + (dt * STATE.timeScale) / 86400 + 1) % 1;
    const phase = STATE.timeOfDay;
    const sunAngle = (phase - 0.25) * Math.PI * 2;
    const sx = Math.cos(sunAngle);
    const sy = Math.sin(sunAngle);
    sun.position.set(sx * 1200, sy * 1200, 400);
    sun.target.position.set(0, 0, 0);

    const day = THREE.MathUtils.clamp(sy * 4 + 0.1, 0, 1);
    const dawnDuskBoost = THREE.MathUtils.clamp(1 - Math.abs(sy) * 3, 0, 1);
    sun.color.copy(SKY_COLORS.day).lerp(SKY_COLORS.dawn, dawnDuskBoost);
    sun.intensity = 2.4 * day + 0.05;

    let skyCol;
    if (sy > 0.3) skyCol = SKY_COLORS.day;
    else if (sy > 0) skyCol = SKY_COLORS.day.clone().lerp(SKY_COLORS.dawn, 1 - sy / 0.3);
    else if (sy > -0.15) skyCol = SKY_COLORS.dawn.clone().lerp(SKY_COLORS.night, (-sy) / 0.15);
    else skyCol = SKY_COLORS.night;
    scene.background.copy(skyCol);
    scene.fog.color.copy(skyCol);

    scene.children.forEach(c => {
        if (c.isHemisphereLight) c.intensity = 0.15 + 0.4 * day;
    });

    const isNight = day < 0.35;
    const lightOn = isNight ? 1 : 0;
    for (const m of WORLD.runwayEdgeLights) {
        if (m.userData._origColor === undefined) m.userData._origColor = m.color.getHex();
        const orig = m.userData._origColor;
        const dim = new THREE.Color(orig).multiplyScalar(0.15);
        const bright = new THREE.Color(orig);
        m.color.copy(dim.lerp(bright, lightOn));
    }
    for (const m of WORLD.approachLights) {
        const seq = (performance.now() / 33) % WORLD.approachLights.length;
        const idx = WORLD.approachLights.indexOf(m);
        const flash = (Math.abs(idx - seq) < 1.5) ? 1.0 : 0.25;
        m.color.setScalar(lightOn * flash);
    }
    for (const m of WORLD.taxiwayLights) {
        m.color.setRGB(0, 0.25 + 0.75 * lightOn, 1.0 * lightOn);
    }
    for (const m of WORLD.terminalWindows) {
        m.emissiveIntensity = 1.2 * lightOn;
    }
    for (const b of WORLD.beaconLights) {
        const pulse = (Math.sin(performance.now() * 0.005) + 1) * 0.5;
        b.scale.setScalar(0.5 + pulse * 1.5);
        b.material.color.setRGB(0.2, 1.0, 0.4 + 0.4 * pulse);
    }

    const totalMin = Math.floor(phase * 1440);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    const clockEl = document.getElementById('tod-clock');
    if (clockEl) clockEl.innerText = `${hh}:${mm}`;
}
