import * as THREE from 'three';
import { S, say, headingDeg } from './state.js';
import { clamp, lerp, D2R, R2D, KT, FT, WEATHER, angDiff, NORTH_FIELD } from './config.js';
import { terrainHeight, windVector } from './world.js';

export const events = { onTouchdown: () => {}, onCrash: () => {}, onCallout: () => {} };
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
const _air = new THREE.Vector3(), _force = new THREE.Vector3(), _tmp = new THREE.Vector3();
let wasAirborne = false, vrCalled = false, gustT = Math.random() * 100;

export function aircraftQuaternion(out = _q) {
  _e.set(S.pitch, -S.heading, -S.bank, 'YXZ');
  return out.setFromEuler(_e);
}
export function forwardVector(out = new THREE.Vector3()) {
  return out.set(Math.sin(S.heading) * Math.cos(S.pitch), Math.sin(S.pitch),
    -Math.cos(S.heading) * Math.cos(S.pitch));
}

export function resetToStart(startId, record = true) {
  const spec = S.spec, jet = spec.kind === 'jet';
  if (record) S.startId = startId;
  S.vel.set(0, 0, 0); S.pitch = 0; S.bank = 0; S.pitchRate = 0; S.bankRate = 0;
  S.throttle = 0; S.n1 = jet ? 0.2 : 0; S.flapsIdx = 0; S.flapsPos = 0;
  S.gearPos = 1; S.gearTarget = 1; S.spoilers = false; S.spoilerPos = 0;
  S.brakes = false; S.parkingBrake = false; S.trim = 0.15;
  S.input.pitch = 0; S.input.roll = 0; S.input.rudder = 0;
  S.crashed = false; S.crashReason = ''; S.damaged = false; S.touchdownVs = null;
  S.fuelKg = spec.fuelKg * 0.72; S.elapsed = 0;
  S.ap.on = false; S.ap.hdg = S.ap.alt = S.ap.spd = false;
  vrCalled = false; wasAirborne = false;
  const gh = spec.gearHeight;
  const setAir = (speedKt, pitchDeg, throttle) => {
    S.pitch = pitchDeg * D2R; S.throttle = throttle;
    S.n1 = jet ? 0.2 + 0.8 * throttle : throttle;
    forwardVector(S.vel).multiplyScalar(speedKt * KT);
    wasAirborne = true;
  };
  switch (startId) {
    case 'rwy18':
      S.pos.set(0, gh, -1480); S.heading = Math.PI;
      S.flapsIdx = jet ? 1 : 0; S.flapsPos = 1; break;
    case 'gate':
      S.pos.set(560, gh, -420); S.heading = -Math.PI / 2; // nose west, toward taxiway
      S.parkingBrake = true; break;
    case 'final': {
      S.pos.set(0, 492, 10960); S.heading = 0;
      S.flapsIdx = spec.flaps.length - 2; S.flapsPos = 1;
      setAir(spec.vApproach + 6, 1.5, jet ? 0.42 : 0.45);
      S.vel.y = -spec.vApproach * KT * Math.sin(3 * D2R);
      S.trim = 0.35; break;
    }
    case 'cruise':
      S.pos.set(-9000, jet ? 2440 : 1500, 6500); S.heading = 55 * D2R;
      S.gearPos = 0; S.gearTarget = jet ? 0 : 1;
      setAir(jet ? 250 : 105, jet ? 2.6 : 2, jet ? 0.6 : 0.78);
      S.ap.hdgTarget = 55; S.ap.altTarget = jet ? 8000 : 5000;
      S.ap.spdTarget = jet ? 250 : 105;
      break;
    case 'north': {
      const dir = new THREE.Vector3(Math.sin(NORTH_FIELD.heading * D2R), 0, -Math.cos(NORTH_FIELD.heading * D2R));
      S.pos.set(NORTH_FIELD.x - dir.x * 620, 320 + gh, NORTH_FIELD.z - dir.z * 620);
      S.heading = NORTH_FIELD.heading * D2R;
      S.flapsIdx = jet ? 1 : 1; S.flapsPos = 1; break;
    }
    default: // rwy36
      S.pos.set(0, gh, 1480); S.heading = 0;
      S.flapsIdx = jet ? 1 : 0; S.flapsPos = 1;
  }
  S.onGround = S.vel.lengthSq() === 0;
  updateDerived(0);
}

function autopilot(dt) {
  const ap = S.ap;
  if (!ap.on || S.onGround) return;
  if (ap.hdg) {
    const bankTarget = clamp(angDiff(ap.hdgTarget, headingDeg()) * 1.1, -25, 25);
    S.input.roll = clamp((bankTarget - S.bank * R2D) / 16, -1, 1);
  }
  if (ap.alt) {
    const desiredVs = clamp((ap.altTarget - S.altFt) * 5.5, -1700, 1700);
    const targetPitch = clamp(2.4 + desiredVs / 380, -5, 12);
    S.input.pitch = clamp((targetPitch - S.pitch * R2D) / 7, -0.75, 0.75);
    if (S.iasKt < S.spec.vStall * 1.25) S.input.pitch = Math.min(S.input.pitch, -0.15);
  }
  if (ap.spd) {
    S.throttle = clamp(S.throttle + clamp((ap.spdTarget - S.iasKt) / 55, -1, 1) * dt * 0.22, 0, 1);
  }
}

export function stepPhysics(dt) {
  if (S.crashed) { S.vel.multiplyScalar(Math.max(0, 1 - dt * 1.4)); S.pos.addScaledVector(S.vel, dt); return; }
  const spec = S.spec, jet = spec.kind === 'jet';
  S.elapsed += dt;
  autopilot(dt);

  // Spool / prop
  const n1Target = S.fuelKg > 0 ? (jet ? 0.2 + 0.8 * S.throttle : S.throttle) : 0;
  const spoolRate = n1Target > S.n1 ? 0.5 : 0.85;
  S.n1 += clamp(n1Target - S.n1, -spoolRate * dt, spoolRate * dt);
  S.fuelKg = Math.max(0, S.fuelKg - spec.burn * (0.18 + S.throttle * 1.15) * dt);
  // Flap / gear / spoiler transit
  const flapTarget = 1;
  S.flapsPos += clamp(flapTarget - S.flapsPos, -dt * 0.5, dt * 0.5);
  if (jet) S.gearPos += clamp(S.gearTarget - S.gearPos, -dt * 0.22, dt * 0.22);
  S.spoilerPos += clamp((S.spoilers ? 1 : 0) - S.spoilerPos, -dt * 1.6, dt * 1.6);

  // Atmosphere + air data
  const altM = Math.max(S.pos.y, 0);
  const rho = 1.225 * Math.exp(-altM / 8500);
  const wind = windVector();
  gustT += dt;
  const turb = WEATHER[S.weather].turb;
  if (!S.onGround && turb > 0.02) {
    wind.x += Math.sin(gustT * 1.7) * turb * 3.2;
    wind.y += Math.sin(gustT * 2.9 + 1) * turb * 1.7;
    wind.z += Math.cos(gustT * 1.3) * turb * 3.2;
  }
  _air.copy(S.vel).sub(wind);
  const tas = _air.length();
  aircraftQuaternion();
  _fwd.set(0, 0, -1).applyQuaternion(_q);
  _up.set(0, 1, 0).applyQuaternion(_q);
  _right.set(1, 0, 0).applyQuaternion(_q);
  const u = _air.dot(_fwd);
  const aoa = tas > 4 ? Math.atan2(-_air.dot(_up), Math.max(u, 1)) : 0;
  const beta = tas > 4 ? Math.atan2(_air.dot(_right), Math.max(u, 1)) : 0;
  S.aoaDeg = aoa * R2D;

  // ── Rotational dynamics ──
  const eff = clamp(tas / (jet ? 62 : 26), 0.12, 1.15); // control effectiveness
  const maxPitchRate = (jet ? 8.5 : 17) * D2R;
  let desiredPitchRate = S.input.pitch * maxPitchRate * eff;
  if (!S.onGround && tas > 8) {
    // Static pitch stability: aerodynamic moment toward trimmed AoA.
    // Gentle in normal flight, decisive nose-drop in a stall.
    const trimAoA = 3.2 + S.trim * 5.5;
    const aoaForMoment = clamp(S.aoaDeg, -20, 45);
    desiredPitchRate += clamp((trimAoA - aoaForMoment) * 0.34, -7.5, 4) * D2R * clamp(eff + 0.25, 0.3, 1.15);
  }
  if (S.stall) desiredPitchRate -= 5.5 * D2R; // nose-drop
  S.pitchRate = lerp(S.pitchRate, desiredPitchRate, 1 - Math.exp(-dt * 3.2));
  const maxBankRate = (jet ? 26 : 48) * D2R;
  let desiredBankRate = S.input.roll * maxBankRate * eff;
  if (Math.abs(S.input.roll) < 0.03 && !S.onGround)
    desiredBankRate += clamp(-S.bank * R2D * 0.05, -4, 4) * D2R;
  S.bankRate = lerp(S.bankRate, desiredBankRate, 1 - Math.exp(-dt * 3.6));

  const groundY = Math.max(terrainHeight(S.pos.x, S.pos.z), -2.5);
  const radioAlt = S.pos.y - spec.gearHeight - groundY;
  const speedKt = tas / KT;

  if (S.onGround) {
    // steering: rudder pedals + aileron tiller at taxi speed
    const fwdSpeed = S.vel.dot(_fwd);
    const steer = S.input.rudder + S.input.roll * 0.45;
    const maxTurn = clamp(30 / (1 + Math.abs(fwdSpeed) * 0.22), 2.5, 30) * D2R;
    if (Math.abs(fwdSpeed) > 0.4) S.heading += steer * maxTurn * dt * Math.sign(fwdSpeed);
    // rotation authority grows toward Vr; tail-strike limit
    const rotFrac = clamp(speedKt / spec.vRotate, 0, 1);
    const maxGroundPitch = lerp(1.5, jet ? 13 : 16, Math.pow(rotFrac, 1.6)) * D2R;
    S.pitch = clamp(S.pitch + S.pitchRate * dt, -1.5 * D2R, maxGroundPitch);
    if (S.input.pitch <= 0.03) S.pitch = Math.max(0, S.pitch - dt * 4 * D2R * (speedKt < spec.vRotate * 0.8 ? 1 : 0.25));
    S.bank = lerp(S.bank, 0, 1 - Math.exp(-dt * 5));
    if (!vrCalled && speedKt >= spec.vRotate && S.throttle > 0.5) {
      vrCalled = true; say('V1 · ROTATE', 2.2); events.onCallout('rotate');
    }
  } else {
    S.pitch = clamp(S.pitch + S.pitchRate * dt, -45 * D2R, 38 * D2R);
    S.bank = clamp(S.bank + S.bankRate * dt, -(jet ? 72 : 88) * D2R, (jet ? 72 : 88) * D2R);
    const turnRate = 9.81 * Math.tan(clamp(S.bank, -1.15, 1.15)) / Math.max(tas, 26);
    S.heading += (turnRate + S.input.rudder * 2.6 * D2R * eff) * dt;
  }
  S.heading = ((S.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  // ── Aerodynamic forces ──
  const flapDeg = spec.flaps[S.flapsIdx] * S.flapsPos;
  const flapCL = [0, 0.34, 0.55, 0.8, 1.02][S.flapsIdx] * S.flapsPos || 0;
  const clMax = lerp(spec.clMax[0], spec.clMax[S.flapsIdx], S.flapsPos);
  const critAoA = (jet ? 15.5 : 16.5) + S.flapsIdx * 0.6;
  const aoaEff = clamp(S.aoaDeg, -18, 42);
  let cl = 0.088 * (aoaEff + 1.6) + flapCL;
  S.stall = !S.onGround && S.aoaDeg > critAoA && tas > 12;
  if (aoaEff > critAoA) cl = Math.max(clMax - (aoaEff - critAoA) * 0.085, 0.35);
  cl = clamp(cl, -0.95, clMax);
  if (aoaEff > 30) cl *= Math.max(0, 1 - (aoaEff - 30) / 22); // deep stall / backflow
  cl *= 1 - S.spoilerPos * 0.42;
  const groundEffect = 1 + 0.13 * Math.exp(-Math.max(radioAlt, 0) / (spec.span * 0.7));
  const q = 0.5 * rho * tas * tas;
  const lift = q * spec.wingArea * cl * groundEffect;
  let cd = spec.cd0 + spec.inducedK * cl * cl + flapDeg * 0.00115
    + S.gearPos * (jet ? 0.017 : 0.012) + S.spoilerPos * 0.052;
  if (S.stall) cd += 0.05;
  if (aoaEff > 18) cd += clamp((aoaEff - 18) * 0.022, 0, 0.85); // flat-plate drag
  const drag = q * spec.wingArea * cd;

  _force.set(0, -9.81 * spec.mass, 0);
  if (tas > 1) {
    _tmp.copy(_up).addScaledVector(_air, -_up.dot(_air) / (tas * tas)).normalize(); // lift dir
    _force.addScaledVector(_tmp, lift);
    _force.addScaledVector(_air, -drag / tas);
    _force.addScaledVector(_right, -q * spec.wingArea * 0.55 * Math.sin(beta)); // side force
  }
  // Thrust (with altitude lapse for jets, speed lapse for the prop)
  let thrust = 0;
  if (S.fuelKg > 0) {
    if (jet) thrust = spec.thrust * Math.pow(rho / 1.225, 0.72)
      * clamp((S.n1 - 0.16) / 0.84, 0, 1) ** 1.12;
    else thrust = spec.thrust * clamp(S.n1, 0, 1) * clamp(1 - tas / 82, 0.12, 1);
  }
  _force.addScaledVector(_fwd, thrust);

  const prevVy = S.vel.y;
  S.vel.addScaledVector(_force, dt / spec.mass);
  S.gForce = lerp(S.gForce, S.onGround ? 1 : clamp(lift / (spec.mass * 9.81), 0, 3.2), dt * 5);

  // ── Ground interaction ──
  const newGroundY = Math.max(terrainHeight(S.pos.x, S.pos.z), -2.5);
  const floorY = newGroundY + spec.gearHeight;
  const liftExceedsWeight = lift > spec.mass * 9.81 * 1.01;
  if (S.pos.y + S.vel.y * dt <= floorY && !liftExceedsWeight) {
    const impactVy = S.vel.y;
    if (!S.onGround && wasAirborne) touchdown(impactVy, newGroundY);
    S.pos.y = floorY;
    if (S.vel.y < 0) S.vel.y = 0;
    if (!S.crashed) {
      S.onGround = true; wasAirborne = false;
      // rolling resistance + brakes + lateral grip (horizontal frame —
      // using the pitched body axes here would bleed speed every step)
      const fwdH = _tmp.set(Math.sin(S.heading), 0, -Math.cos(S.heading)).clone();
      const rightH = new THREE.Vector3(Math.cos(S.heading), 0, Math.sin(S.heading));
      const fwdSpeed = S.vel.dot(fwdH);
      let decel = 0.22 + (S.brakes ? (jet ? 3.4 : 2.6) : 0)
        + (S.parkingBrake ? 6 : 0) + (S.spoilerPos > 0.5 ? 0.5 : 0)
        + (S.damaged ? 2.2 : 0);
      if (S.parkingBrake && Math.abs(fwdSpeed) < 2.2 && S.throttle < 0.55) {
        S.vel.set(0, 0, 0);
      } else {
        const newFwd = fwdSpeed - Math.sign(fwdSpeed) * Math.min(Math.abs(fwdSpeed), decel * dt);
        const lat = S.vel.dot(rightH) * Math.max(0, 1 - dt * 7);
        S.vel.copy(fwdH).multiplyScalar(newFwd).addScaledVector(rightH, lat);
        S.vel.y = 0;
      }
    }
  } else {
    if (S.onGround && liftExceedsWeight && S.vel.y > -0.2) {
      S.onGround = false; wasAirborne = true;
      if (S.vel.y < 0.4) S.vel.y = 0.4;
    }
    if (!S.onGround) wasAirborne = true;
  }
  S.pos.addScaledVector(S.vel, dt);
  if (S.onGround) S.pos.y = Math.max(terrainHeight(S.pos.x, S.pos.z), -2.5) + spec.gearHeight;
  if (S.pos.y < floorY - 0.01 && !S.crashed) S.pos.y = floorY;
  void prevVy;

  updateDerived(dt, { tas, rho, radioAlt, wind });
  updateWarnings(radioAlt);
}

function touchdown(vy, groundY) {
  const spec = S.spec, jet = spec.kind === 'jet';
  S.touchdownVs = vy / FT * 60;
  const bankDeg = Math.abs(S.bank * R2D), pitchDeg = S.pitch * R2D;
  const overWater = groundY <= -2.4;
  let reason = '';
  if (overWater) reason = 'Ditched in the water';
  else if (vy < (jet ? -8.5 : -6.5)) reason = 'Hard impact — airframe destroyed';
  else if (bankDeg > 24) reason = 'Wingtip strike on touchdown';
  else if (pitchDeg < -6) reason = 'Nose-gear-first impact';
  if (reason) return crash(reason);
  if (S.gearPos < 0.5 && jet) {
    S.damaged = true; S.spoilers = true;
    say('⚠ GEAR-UP LANDING — belly scrape!', 5);
    events.onTouchdown(vy * 1.8);
    return;
  }
  const quality = vy > -0.7 ? 'Butter-smooth touchdown 🧈' :
    vy > -1.8 ? 'Smooth touchdown' : vy > -3.2 ? 'Firm touchdown' : 'Hard landing!';
  say(`${quality} · ${Math.round(S.touchdownVs)} fpm`, 4);
  if (jet && S.spoilerPos < 0.5 && S.throttle < 0.25) S.spoilers = true; // auto ground spoilers
  events.onTouchdown(vy);
}

export function crash(reason) {
  if (S.crashed) return;
  S.crashed = true; S.crashReason = reason; S.mode = 'crashed';
  S.ap.on = false;
  events.onCrash(reason);
}

function updateDerived(dt, ctx = {}) {
  const spec = S.spec;
  const wind = ctx.wind || windVector();
  const tas = ctx.tas ?? S.vel.clone().sub(wind).length();
  const rho = ctx.rho ?? 1.225 * Math.exp(-Math.max(S.pos.y, 0) / 8500);
  S.tasKt = tas / KT;
  S.iasKt = S.tasKt * Math.sqrt(rho / 1.225);
  S.gsKt = Math.hypot(S.vel.x, S.vel.z) / KT;
  S.altFt = S.pos.y / FT;
  const groundY = Math.max(terrainHeight(S.pos.x, S.pos.z), -2.5);
  S.radioAltFt = Math.max(0, (S.pos.y - spec.gearHeight - groundY) / FT);
  S.vsFpm = S.vel.y / FT * 60;
  S.mach = tas / (295 + 45 * Math.exp(-S.pos.y / 6000));
  const wx = WEATHER[S.weather];
  S.windKt = wx.windKt; S.windFromDeg = wx.windDir;
  S.overspeed = S.iasKt > spec.vmo;
  void dt;
}

function updateWarnings(radioAltM) {
  const spec = S.spec, jet = spec.kind === 'jet';
  let w = '';
  if (S.stall) w = 'STALL';
  else if (S.overspeed) w = 'OVERSPEED';
  else if (jet && S.gearPos > 0.1 && S.iasKt > 270) w = 'GEAR OVERSPEED';
  else if (S.flapsIdx > 0 && S.iasKt > (jet ? 230 : 110)) w = 'FLAP OVERSPEED';
  S.warning = w;
  let gpws = '';
  if (!S.onGround && !S.crashed) {
    if (S.radioAltFt < 600 && S.vsFpm < -(900 + S.radioAltFt * 2.4)) gpws = 'SINK RATE';
    else if (jet && S.radioAltFt < 320 && S.gearPos < 0.5 && S.vsFpm < -250) gpws = 'TOO LOW — GEAR';
    else if (S.radioAltFt < 180 && S.flapsIdx === 0 && jet && S.vsFpm < -250 && radioAltM > 0) gpws = 'TOO LOW — FLAPS';
    else if (S.radioAltFt < 900 && S.vsFpm < -4500) gpws = 'PULL UP';
  }
  S.gpws = gpws;
}
