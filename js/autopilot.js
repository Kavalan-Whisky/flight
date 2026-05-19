import * as THREE from 'three';
import { aircraft } from './scene.js';
import {
    STATE, FMS, ILS, M_TO_FT,
    NOSE_LOCAL, RIGHT_LOCAL,
} from './state.js';

export function angleDeltaDeg(target, current) {
    let d = ((target - current + 540) % 360) - 180;
    return d;
}

export function computeILS() {
    const dx = aircraft.position.x - ILS.tdzPos.x;
    const dz = aircraft.position.z - ILS.tdzPos.z;
    const dy = aircraft.position.y - ILS.tdzPos.y;
    const slantDist = Math.sqrt(dx * dx + dz * dz);
    const onApproachSide = dz < -500;
    const inRange = slantDist < 28000;
    const trackDist = Math.max(50, -dz);
    const locDeg = Math.atan2(dx, trackDist) * 180 / Math.PI;
    const gsNominal = trackDist * Math.tan(ILS.glideAngleDeg * Math.PI / 180);
    const gsErrM = dy - gsNominal;
    const gsDeg = Math.atan2(gsErrM, trackDist) * 180 / Math.PI;
    const valid = onApproachSide && inRange && Math.abs(locDeg) < 35 && Math.abs(gsDeg) < 5;
    return { valid, locDeg, gsDeg, trackDist, gsNominal };
}

const PID_STATE = { rollI: 0, pitchI: 0, thrI: 0 };

export function autopilotStep(dt) {
    const ap = STATE.ap;
    if (!ap.masterOn && !ap.autoThr) return;

    const ias = STATE.iasKt;
    const altFt = aircraft.position.y * M_TO_FT;
    const nose = NOSE_LOCAL.clone().applyQuaternion(aircraft.quaternion);
    const right = RIGHT_LOCAL.clone().applyQuaternion(aircraft.quaternion);
    const hdgDeg = ((Math.atan2(nose.x, nose.z) * 180 / Math.PI) + 360) % 360;

    let useLoc = false, useGs = false;
    let locDeg = 0, gsDeg = 0;
    if (ap.apprArmed && ap.masterOn) {
        const ils = computeILS();
        if (ils.valid) {
            if (Math.abs(ils.locDeg) < 6) ap.locCaptured = true;
            if (ap.locCaptured && Math.abs(ils.gsDeg) < 1.5) ap.gsCaptured = true;
            if (ap.locCaptured) { useLoc = true; locDeg = ils.locDeg; }
            if (ap.gsCaptured)  { useGs  = true; gsDeg  = ils.gsDeg; }
        }
    }

    let useLnav = false, lnavBearing = 0;
    if (ap.masterOn && ap.lnav && FMS.waypoints.length > 0) {
        const wp = FMS.waypoints[ap.nextWp];
        if (wp) {
            const dx = wp.x - aircraft.position.x;
            const dz = wp.z - aircraft.position.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            lnavBearing = ((Math.atan2(dx, dz) * 180 / Math.PI) + 360) % 360;
            useLnav = true;
            if (dist < 600) ap.nextWp = (ap.nextWp + 1) % FMS.waypoints.length;
            if (wp.alt) ap.altTarget = wp.alt;
        }
    }

    if (ap.masterOn && (ap.hdgHold || useLoc || useLnav)) {
        let hdgErr;
        if (useLoc) hdgErr = -locDeg * 2.5;
        else if (useLnav) hdgErr = angleDeltaDeg(lnavBearing, hdgDeg);
        else hdgErr = angleDeltaDeg(ap.hdgTarget, hdgDeg);
        const desiredBankDeg = THREE.MathUtils.clamp(hdgErr * 1.2, -25, 25);
        const currentBankDeg = -Math.atan2(right.y, Math.sqrt(right.x*right.x + right.z*right.z)) * 180 / Math.PI;
        const bankErr = desiredBankDeg - currentBankDeg;
        const rollCmd = THREE.MathUtils.clamp(bankErr * 0.04, -1, 1);
        const ROLL_AXIS = new THREE.Vector3(0,0,1);
        aircraft.rotateOnAxis(ROLL_AXIS, -rollCmd * 1.8 * dt);
    }

    if (ap.masterOn && (ap.altHold || useGs)) {
        let targetVS;
        if (useGs) {
            const errFt = -gsDeg * 60;
            targetVS = THREE.MathUtils.clamp(-700 + errFt * 20, -1500, 200);
        } else {
            const altErr = ap.altTarget - altFt;
            targetVS = THREE.MathUtils.clamp(altErr * 8, -2500, 2500);
        }
        const vsErr = targetVS - STATE.verticalSpeedFpm;
        PID_STATE.pitchI = THREE.MathUtils.clamp(PID_STATE.pitchI + vsErr * dt * 0.00001, -0.2, 0.2);
        const pitchCmd = THREE.MathUtils.clamp(vsErr * 0.0006 + PID_STATE.pitchI, -1, 1);
        aircraft.rotateOnAxis(RIGHT_LOCAL, pitchCmd * 0.9 * dt);
    }

    if (ap.autoThr) {
        const target = ap.iasTarget;
        const err = target - ias;
        PID_STATE.thrI = THREE.MathUtils.clamp(PID_STATE.thrI + err * dt * 0.001, -0.3, 0.3);
        const cmd = THREE.MathUtils.clamp(0.45 + err * 0.012 + PID_STATE.thrI, 0, 1);
        STATE.throttle += (cmd - STATE.throttle) * Math.min(1, 0.8 * dt);
    }
}
