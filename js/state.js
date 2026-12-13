import * as THREE from 'three';
import { AIRCRAFT } from './config.js';

// Single mutable simulation state, shared by every module.
export const S = {
  mode: 'menu',                 // menu | flying | paused | crashed
  aircraftId: 'a320',
  spec: AIRCRAFT.a320,
  startId: 'rwy36',
  timeOfDay: 10.2,              // hours, local
  weather: 'scattered',
  simRate: 1,
  elapsed: 0,

  pos: new THREE.Vector3(0, 4, 1500),
  vel: new THREE.Vector3(),
  heading: 0, pitch: 0, bank: 0,          // radians; bank + = right wing down
  pitchRate: 0, bankRate: 0,
  throttle: 0, n1: 0.2, propRpm: 0,
  flapsIdx: 0, flapsPos: 0,               // flapsPos animated 0..1 of selected
  gearPos: 1, gearTarget: 1,              // 1 = down
  spoilers: false, spoilerPos: 0,
  brakes: false, parkingBrake: false,
  trim: 0,                                // -1..1 elevator trim
  lights: true,
  fuelKg: 12000,
  onGround: true, crashed: false, crashReason: '',
  stall: false, overspeed: false, gpws: '', warning: '',
  iasKt: 0, tasKt: 0, gsKt: 0, altFt: 0, radioAltFt: 0, vsFpm: 0,
  aoaDeg: 0, gForce: 1, mach: 0, windKt: 0, windFromDeg: 0,
  input: { pitch: 0, roll: 0, rudder: 0 },
  mouseYoke: false,
  cameraMode: 1,                          // 0 cockpit 1 chase 2 orbit 3 wing 4 tower 5 flyby
  lookYaw: 0, lookPitch: 0, camDist: 1,
  orbitYaw: 0.6, orbitPitch: 0.28,
  ap: { on: false, hdg: false, hdgTarget: 360, alt: false, altTarget: 5000,
        spd: false, spdTarget: 250 },
  muted: false,
  touchdownVs: null,
  message: '', messageUntil: 0,
};

export function say(msg, secs = 3.5) {
  S.message = msg; S.messageUntil = performance.now() / 1000 + secs;
}
export function headingDeg() {
  return ((S.heading * 180 / Math.PI) % 360 + 360) % 360;
}
