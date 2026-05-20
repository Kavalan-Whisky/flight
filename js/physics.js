import * as THREE from 'three';
import { aircraft, gearGroup, flapGroups, SURFACES } from './scene.js';
import {
    STATE, FLAPS, input,
    G, RHO_SL, MS_TO_KT, M_TO_FT, SOUND_SPEED_MS,
    NOSE_LOCAL, UP_LOCAL, RIGHT_LOCAL, ROLL_AXIS,
} from './state.js';
import { wheelClearance, engineLayout, failEngine } from './aircraft.js';
import { terrainHeight } from './world/terrain.js';
import { RUNWAY_LEN, RUNWAY_WID } from './world/airport.js';

export function physicsStep(dt) {
    const spec = STATE.spec;

    const nose  = NOSE_LOCAL.clone().applyQuaternion(aircraft.quaternion);
    const up    = UP_LOCAL.clone().applyQuaternion(aircraft.quaternion);
    const right = RIGHT_LOCAL.clone().applyQuaternion(aircraft.quaternion);

    const vel = STATE.velocity;
    const wheelH = wheelClearance(spec);
    const onGround = aircraft.position.y <= wheelH + 0.05;

    // Wind: steady + gusts (stronger near surface)
    STATE.gustPhase += dt;
    const altM = aircraft.position.y;
    const lowAltTurb = THREE.MathUtils.clamp(1 - altM / 500, 0, 1);
    const gustAmp = 1.5 + lowAltTurb * 3.0;
    STATE.windGust.set(
        Math.sin(STATE.gustPhase * 0.71) * gustAmp,
        Math.sin(STATE.gustPhase * 1.13 + 1.5) * gustAmp * 0.4,
        Math.cos(STATE.gustPhase * 0.59 + 0.7) * gustAmp
    );
    const wind = STATE.windSteady.clone().add(STATE.windGust);

    const airVel = vel.clone().sub(wind);
    const speed = airVel.length();
    STATE.iasKt = speed * MS_TO_KT;

    let aoaRad = 0;
    if (speed > 1) {
        const v = airVel.clone().normalize();
        const vForward = v.dot(nose);
        const vBodyDown = -v.dot(up);
        aoaRad = Math.atan2(vBodyDown, vForward);
    }
    STATE.aoaDeg = THREE.MathUtils.radToDeg(aoaRad);

    // Per-engine spool
    const targetN1 = THREE.MathUtils.lerp(0.21, 1.0, STATE.throttle);
    const fuelOut = STATE.fuelKg <= 0;
    for (let i = 0; i < spec.engines; i++) {
        const dead = STATE.engineFail[i] || fuelOut;
        const tgt = dead ? 0 : targetN1;
        const rate = STATE.engineN1[i] < tgt ? 1.5 : (dead ? 0.4 : 0.45);
        STATE.engineN1[i] += (tgt - STATE.engineN1[i]) * Math.min(1, rate * dt);
    }
    const avgN1 = STATE.engineN1.slice(0, spec.engines).reduce((a, b) => a + b, 0) / spec.engines;
    STATE.n1 = avgN1;

    // Per-engine thrust + asymmetric yaw. THRUST_BOOST trades a bit of realism
    // for a more responsive feel — bigger boot in the back at takeoff and a
    // higher cruise ceiling. Derate is also softened so high-speed thrust holds.
    const THRUST_BOOST = 1.9;
    const perEngineThrustMax = (spec.thrustN / spec.engines) * THRUST_BOOST;
    const speedDerate = (1 - Math.min(0.18, speed / 500));
    const lateralOffsets = engineLayout(spec);
    let totalThrust = 0;
    let yawMomentN_m = 0;
    for (let i = 0; i < spec.engines; i++) {
        const n = STATE.engineN1[i];
        const t = Math.max(0, perEngineThrustMax * (n - 0.18) / 0.82) * speedDerate;
        totalThrust += t;
        yawMomentN_m += t * lateralOffsets[i];
    }
    const Iyy = 0.22 * spec.massKg * spec.wingspanM * spec.wingspanM;
    const yawAccel = yawMomentN_m / Iyy;
    aircraft.rotateOnAxis(UP_LOCAL, yawAccel * dt * dt * 0.5);

    // Fuel burn
    if (!fuelOut) {
        const burnKgPerS = STATE.engineN1.slice(0, spec.engines)
            .reduce((a, n) => a + Math.max(0, (n - 0.18) / 0.82) * spec.fuelBurnKgs, 0);
        STATE.fuelKg = Math.max(0, STATE.fuelKg - burnKgPerS * dt);
    }

    // Density + dynamic pressure
    const rho = RHO_SL * Math.exp(-altM / 9296);
    const q = 0.5 * rho * speed * speed;

    // Cl
    const flap = FLAPS[STATE.flapsNotch];
    const clMax = flap.clMax;
    const clAlpha = 2 * Math.PI;
    const aoaStall = clMax / clAlpha;
    let cl;
    if (Math.abs(aoaRad) < aoaStall) {
        cl = clAlpha * aoaRad;
    } else {
        const over = Math.abs(aoaRad) - aoaStall;
        cl = Math.sign(aoaRad) * Math.max(0, clMax - over * 3.0);
    }

    // Ground effect
    const agl = Math.max(0, aircraft.position.y - terrainHeight(aircraft.position.x, aircraft.position.z));
    const hOverB = agl / spec.wingspanM;
    const geFactor = hOverB < 1.0 ? (1 + (1 - Math.min(1, 1.32 * hOverB)) * 0.35) : 1.0;
    cl *= geFactor;

    // Cd
    const spoilerDrag = STATE.spoilersDeployed ? 0.05 : 0;
    const cd0 = 0.022 + flap.dragK + (STATE.gearDown ? 0.025 : 0) + spoilerDrag;
    const aspectRatio = (spec.wingspanM * spec.wingspanM) / spec.wingAreaM2;
    const oswald = 0.78 / Math.max(0.5, geFactor);
    const k = 1 / (Math.PI * aspectRatio * oswald);
    const cd = cd0 + k * cl * cl;

    if (STATE.spoilersDeployed) cl *= 0.4;

    const liftMag = cl * q * spec.wingAreaM2;
    const dragMag = cd * q * spec.wingAreaM2;

    const drag = airVel.clone();
    if (speed > 0.001) drag.multiplyScalar(-dragMag / speed); else drag.set(0,0,0);

    const lift = right.clone().cross(airVel);
    if (lift.lengthSq() > 1e-6) lift.normalize().multiplyScalar(liftMag);
    else lift.set(0, 0, 0);

    const thrustVec = nose.clone().multiplyScalar(totalThrust);
    const massNow = spec.massKg * 0.7 + STATE.fuelKg;
    const gravity = new THREE.Vector3(0, -G * massNow, 0);
    const totalForce = thrustVec.add(lift).add(drag).add(gravity);
    const accel = totalForce.divideScalar(massNow);

    vel.addScaledVector(accel, dt);

    // Hard airspeed cap: max IAS = 320 kt regardless of throttle setting.
    // Compute the new air-relative velocity, clamp its magnitude, then convert
    // back to world velocity by re-adding the wind so a tailwind still gives
    // higher ground speed.
    const V_MAX_MS = 320 / MS_TO_KT;
    const airAfter = vel.clone().sub(wind);
    if (airAfter.length() > V_MAX_MS) {
        airAfter.setLength(V_MAX_MS);
        vel.copy(airAfter).add(wind);
    }

    aircraft.position.addScaledVector(vel, dt);

    // Ground interaction
    const onRunway = Math.abs(aircraft.position.x) < RUNWAY_WID / 2 &&
                     aircraft.position.z > -200 && aircraft.position.z < RUNWAY_LEN - 200;
    const groundY = onRunway ? 0 : terrainHeight(aircraft.position.x, aircraft.position.z);
    const wheelClear = STATE.gearDown ? wheelH : wheelH * 0.55;
    const minY = groundY + wheelClear;
    if (aircraft.position.y < minY) {
        const vy = vel.y;
        aircraft.position.y = minY;
        if (!STATE.gearDown) {
            STATE.damage = Math.min(1, STATE.damage + 0.5 + Math.abs(vy) * 0.05);
            vel.multiplyScalar(0.2);
        } else if (vy < -3) {
            const dmg = THREE.MathUtils.clamp((Math.abs(vy) - 3) / 6, 0, 1);
            STATE.damage = Math.min(1, STATE.damage + dmg * 0.6);
            vel.y = 0;
            const fricPerSec = STATE.brakes ? 0.25 : 0.985;
            vel.x *= Math.pow(fricPerSec, dt);
            vel.z *= Math.pow(fricPerSec, dt);
        } else {
            vel.y = 0;
            const fricPerSec = STATE.brakes ? 0.25 : 0.985;
            vel.x *= Math.pow(fricPerSec, dt);
            vel.z *= Math.pow(fricPerSec, dt);
        }
        if (STATE.damage >= 1) STATE.crashed = true;
    }
    if (STATE.damage > 0.4 && Math.random() < dt * STATE.damage * 0.5) {
        for (let i = 0; i < spec.engines; i++) {
            if (!STATE.engineFail[i]) { failEngine(i); break; }
        }
    }

    // Control surface inputs
    const authority = THREE.MathUtils.clamp(speed / 80, onGround ? 0.15 : 0.05, 1.5);
    const pitchRate = 0.9 * authority;
    const rollRate  = 1.8 * authority;
    const yawRate   = 0.5 * authority;
    if (input.w) aircraft.rotateOnAxis(RIGHT_LOCAL,  pitchRate * dt);
    if (input.s) aircraft.rotateOnAxis(RIGHT_LOCAL, -pitchRate * dt);
    if (input.a) aircraft.rotateOnAxis(ROLL_AXIS,    rollRate  * dt);
    if (input.d) aircraft.rotateOnAxis(ROLL_AXIS,   -rollRate  * dt);
    if (input.q) aircraft.rotateOnAxis(UP_LOCAL,    -yawRate   * dt);
    if (input.e) aircraft.rotateOnAxis(UP_LOCAL,     yawRate   * dt);

    // Auto-rotation on takeoff roll: once past V_R, raise the nose so the wing
    // builds enough AOA to leave the ground. Pushing the stick forward (S) or
    // applying brakes overrides this so the player still has full authority.
    const VrMs = spec.vStallKt * 1.05 / MS_TO_KT;
    if (onGround && speed > VrMs && !input.s && !STATE.brakes) {
        const pitchNow = Math.asin(THREE.MathUtils.clamp(nose.y, -1, 1));
        const pitchTarget = 0.22; // ~12.5° nose-up
        if (pitchNow < pitchTarget) {
            aircraft.rotateOnAxis(RIGHT_LOCAL, 0.9 * dt);
        }
    }

    // Coordinated turn. A banked wing tilts its lift vector, and that
    // horizontal component is what curves the flight path. We yaw the nose to
    // follow the curving velocity (the sign here matters: a right bank must
    // swing the nose right, not left) and add a modest boost so turns feel
    // responsive at jet speeds. The boost is applied to BOTH the heading and
    // the horizontal velocity so the turn stays coordinated (no sideslip).
    const bank = Math.atan2(right.y, Math.sqrt(right.x * right.x + right.z * right.z));
    if (Math.abs(bank) > 0.03 && speed > 10) {
        const TURN_BOOST = 1.7;
        const baseRate = (G * Math.tan(bank)) / Math.max(speed, 30);
        aircraft.rotateOnAxis(UP_LOCAL, baseRate * TURN_BOOST * dt);
        const extra = baseRate * (TURN_BOOST - 1) * dt;
        const c = Math.cos(extra), s = Math.sin(extra);
        const vx = vel.x, vz = vel.z;
        vel.x = vx * c + vz * s;
        vel.z = -vx * s + vz * c;
    }

    if (input.shift) STATE.throttle = Math.min(1, STATE.throttle + 0.35 * dt);
    if (input.ctrl)  STATE.throttle = Math.max(0, STATE.throttle - 0.35 * dt);
    STATE.brakes = !!input.b;

    if (onGround && STATE.brakes && speed > 5) STATE.spoilersDeployed = true;
    if (!onGround || speed < 3) STATE.spoilersDeployed = false;

    // Animate surfaces
    const targetElev = (input.w ? 0.45 : 0) + (input.s ? -0.45 : 0);
    const targetAil  = (input.a ? 0.4  : 0) + (input.d ? -0.4  : 0);
    const targetRud  = (input.q ? 0.4  : 0) + (input.e ? -0.4  : 0);
    STATE.elevDeflect    += (targetElev - STATE.elevDeflect)    * Math.min(1, 8 * dt);
    STATE.aileronDeflect += (targetAil  - STATE.aileronDeflect) * Math.min(1, 10 * dt);
    STATE.rudderDeflect  += (targetRud  - STATE.rudderDeflect)  * Math.min(1, 8 * dt);

    if (SURFACES.elevL)    SURFACES.elevL.rotation.x   = -STATE.elevDeflect;
    if (SURFACES.elevR)    SURFACES.elevR.rotation.x   = -STATE.elevDeflect;
    if (SURFACES.aileronL) SURFACES.aileronL.rotation.x = -STATE.aileronDeflect;
    if (SURFACES.aileronR) SURFACES.aileronR.rotation.x =  STATE.aileronDeflect;
    if (SURFACES.rudder)   SURFACES.rudder.rotation.y  = -STATE.rudderDeflect;

    const fanSpeed = (1 + STATE.n1 * 28) * Math.PI * 2;
    for (const f of SURFACES.fans) f.rotation.z += fanSpeed * dt;

    const spoilTarget = STATE.spoilersDeployed ? -0.9 : 0;
    for (const s of SURFACES.spoilers) {
        s.rotation.x += (spoilTarget - s.rotation.x) * Math.min(1, 6 * dt);
    }

    const gearTarget = STATE.gearDown ? 1 : 0;
    gearGroup.scale.y += (gearTarget - gearGroup.scale.y) * Math.min(1, 1.2 * dt);
    gearGroup.visible = gearGroup.scale.y > 0.05;
    const flapAngle = (flap.deg * Math.PI / 180);
    for (const f of flapGroups) {
        f.rotation.x += (flapAngle - f.rotation.x) * Math.min(1, 3 * dt);
    }

    if (!onGround) STATE.brakes = false;

    STATE.verticalSpeedFpm = vel.y * M_TO_FT * 60;
    STATE.machNumber = speed / SOUND_SPEED_MS;
}
