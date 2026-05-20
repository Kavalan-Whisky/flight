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

// Cached HUD display elements to reduce DOM queries
let _hudCache = null;
function hudCache() {
    if (_hudCache) return _hudCache;
    _hudCache = {
        speed: document.getElementById('hud-speed'),
        mach: document.getElementById('hud-mach'),
        alt: document.getElementById('hud-alt'),
        vs: document.getElementById('hud-vs'),
        throttle: document.getElementById('hud-throttle'),
        throttleBar: document.getElementById('hud-throttle-bar'),
        n1: document.getElementById('hud-n1'),
        n1Bar: document.getElementById('hud-n1-bar'),
        flaps: document.getElementById('hud-flaps'),
        gear: document.getElementById('hud-gear'),
        aoa: document.getElementById('hud-aoa'),
        headingMarker: document.getElementById('heading-marker'),
        windDir: document.getElementById('wind-dir'),
        windSpd: document.getElementById('wind-spd'),
        windGld: document.getElementById('wind-gld'),
        ilsLocDiamond: document.getElementById('ils-loc-diamond'),
        ilsGsDiamond: document.getElementById('ils-gs-diamond'),
        apFmaText: document.getElementById('ap-fma-text'),
        apMaster: document.getElementById('ap-master'),
        apAt: document.getElementById('ap-at'),
        apAppr: document.getElementById('ap-appr'),
        apHdgBtn: document.getElementById('ap-hdg-btn'),
        apAltBtn: document.getElementById('ap-alt-btn'),
        apIasBtn: document.getElementById('ap-ias-btn'),
        apHdgVal: document.getElementById('ap-hdg-val'),
        apAltVal: document.getElementById('ap-alt-val'),
        apIasVal: document.getElementById('ap-ias-val'),
        apLnavBtn: document.getElementById('ap-lnav-btn'),
        apWpName: document.getElementById('ap-wp-name'),
        sysFuel: document.getElementById('sys-fuel'),
        sysFuelBar: document.getElementById('sys-fuel-bar'),
        sysEndur: document.getElementById('sys-endur'),
        sysDmg: document.getElementById('sys-dmg'),
        sysDmgBar: document.getElementById('sys-dmg-bar'),
        engRow: document.getElementById('eng-row'),
        todClock: document.getElementById('tod-clock'),
    };
    return _hudCache;
}

export function updateHUD(dt) {
    const e = els();
    const h = hudCache();
    const spec = STATE.spec;
    const ias = STATE.iasKt;
    const altFt = aircraft.position.y * M_TO_FT;

    h.speed.innerText = Math.max(0, Math.round(ias));
    h.mach.innerText = STATE.machNumber.toFixed(2);
    h.alt.innerText = Math.max(0, Math.round(altFt));
    h.vs.innerText = Math.round(STATE.verticalSpeedFpm);
    h.throttle.innerText = Math.round(STATE.throttle * 100) + '%';
    h.throttleBar.style.width = (STATE.throttle * 100) + '%';
    h.n1.innerText = Math.round(STATE.n1 * 100) + '%';
    h.n1Bar.style.width = (STATE.n1 * 100) + '%';
    h.flaps.innerText = STATE.flapsNotch === 0 ? 'UP' : (FLAPS[STATE.flapsNotch].deg + '°');
    h.gear.innerText = STATE.gearDown ? 'DOWN' : 'UP';
    h.aoa.innerText = STATE.aoaDeg.toFixed(1) + '°';

    const nose = NOSE_LOCAL.clone().applyQuaternion(aircraft.quaternion);
    let hdg = (Math.atan2(nose.x, nose.z) * 180 / Math.PI + 360) % 360;
    h.headingMarker.innerText = String(Math.round(hdg)).padStart(3, '0');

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
    h.windDir.innerText = String(Math.round(windFromDeg)).padStart(3, '0');
    h.windSpd.innerText = Math.round(windMag);
    const gsKt = Math.sqrt(STATE.velocity.x * STATE.velocity.x + STATE.velocity.z * STATE.velocity.z) * MS_TO_KT;
    h.windGld.innerText = Math.round(gsKt);

    const ils = computeILS();
    if (ils.valid) {
        h.ilsLocDiamond.style.display = '';
        h.ilsGsDiamond.style.display = '';
        const lx = THREE.MathUtils.clamp(ils.locDeg / 2.5, -1, 1) * 50;
        const gy = THREE.MathUtils.clamp(ils.gsDeg / 0.7, -1, 1) * 50;
        h.ilsLocDiamond.setAttribute('transform', `translate(${lx} 0)`);
        h.ilsGsDiamond.setAttribute('transform', `translate(0 ${gy})`);
    } else {
        h.ilsLocDiamond.style.display = 'none';
        h.ilsGsDiamond.style.display = 'none';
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
    h.apFmaText.innerHTML = fma.join(' &middot; ') || '&nbsp;';
    const apButtonIds = [
        { el: h.apMaster, flag: ap.masterOn },
        { el: h.apAt, flag: ap.autoThr },
        { el: h.apAppr, flag: ap.apprArmed },
        { el: h.apHdgBtn, flag: ap.hdgHold },
        { el: h.apAltBtn, flag: ap.altHold },
        { el: h.apIasBtn, flag: ap.iasHold },
    ];
    for (const btn of apButtonIds) {
        btn.el.classList.toggle('on', !!btn.flag);
    }
    h.apHdgVal.innerText = String(Math.round(ap.hdgTarget)).padStart(3,'0');
    h.apAltVal.innerText = ap.altTarget;
    h.apIasVal.innerText = ap.iasTarget;
    h.apLnavBtn.classList.toggle('on', ap.lnav);
    const wp = FMS.waypoints[ap.nextWp];
    h.apWpName.innerText = wp ? wp.name : '---';

    const fuelPct = STATE.fuelStartKg > 0 ? STATE.fuelKg / STATE.fuelStartKg : 0;
    h.sysFuel.innerText = Math.round(STATE.fuelKg) + ' kg';
    h.sysFuelBar.style.width = (fuelPct * 100) + '%';
    const burnNow = STATE.engineN1.slice(0, spec.engines)
        .reduce((a, n) => a + Math.max(0, (n - 0.18) / 0.82) * spec.fuelBurnKgs, 0);
    const endurSec = burnNow > 0.01 ? STATE.fuelKg / burnNow : Infinity;
    if (isFinite(endurSec)) {
        const hh = Math.floor(endurSec / 3600);
        const mm = Math.floor((endurSec % 3600) / 60);
        h.sysEndur.innerText = String(hh).padStart(2,'0') + ':' + String(mm).padStart(2,'0');
    } else {
        h.sysEndur.innerText = '--:--';
    }
    h.sysDmg.innerText = Math.round(STATE.damage * 100) + '%';
    h.sysDmgBar.style.width = (STATE.damage * 100) + '%';

    for (let i = 0; i < h.engRow.children.length; i++) {
        const b = h.engRow.children[i];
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

    const h = hudCache();
    const totalMin = Math.floor(phase * 1440);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    if (h.todClock) h.todClock.innerText = `${hh}:${mm}`;
}
