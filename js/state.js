import * as THREE from 'three';

// Physics constants
export const G = 9.80665;
export const RHO_SL = 1.225;
export const MS_TO_KT = 1.9438445;
export const M_TO_FT = 3.28084;
export const KT_TO_MS = 1 / MS_TO_KT;
export const SOUND_SPEED_MS = 295;

// Body-frame axis constants
export const NOSE_LOCAL  = new THREE.Vector3(0, 0, -1);
export const UP_LOCAL    = new THREE.Vector3(0, 1, 0);
export const RIGHT_LOCAL = new THREE.Vector3(1, 0, 0);
export const ROLL_AXIS   = new THREE.Vector3(0, 0, 1);

export const AIRCRAFT = {
    '737': {
        name: 'B737-800',
        massKg: 79000, thrustN: 2 * 117000,
        wingAreaM2: 124.6, vCruiseKt: 453, vMaxKt: 320, vStallKt: 108,
        wingspanM: 35.8, lengthM: 39.5, heightM: 12.5, engines: 2,
        fuelCapKg: 20800, fuelBurnKgs: 0.95,
        liveryColor: 0xf5f5f5, stripeColor: 0x1a4d8f,
        livery: { airline: 'UNITED', primary: '#1a3a72', accent: '#a5b8d4', body: '#f5f5f5' },
    },
    '747': {
        name: 'B747-400',
        massKg: 396890, thrustN: 4 * 252000,
        wingAreaM2: 541.2, vCruiseKt: 490, vMaxKt: 320, vStallKt: 140,
        wingspanM: 64.4, lengthM: 70.7, heightM: 19.4, engines: 4,
        fuelCapKg: 174000, fuelBurnKgs: 0.85,
        liveryColor: 0xffffff, stripeColor: 0xc81d2a, hasUpperDeck: true,
        livery: { airline: 'KLM', primary: '#71aed3', accent: '#1e4a78', body: '#ffffff' },
    },
    '777': {
        name: 'B777-300ER',
        massKg: 351530, thrustN: 2 * 513000,
        wingAreaM2: 436.8, vCruiseKt: 490, vMaxKt: 320, vStallKt: 130,
        wingspanM: 64.8, lengthM: 73.9, heightM: 18.5, engines: 2,
        fuelCapKg: 145540, fuelBurnKgs: 2.2,
        liveryColor: 0xeeeeee, stripeColor: 0x2a5d3e,
        livery: { airline: 'EMIRATES', primary: '#d71920', accent: '#c8a45a', body: '#ffffff' },
    },
    '787': {
        name: 'B787-9',
        massKg: 254000, thrustN: 2 * 320000,
        wingAreaM2: 360.5, vCruiseKt: 488, vMaxKt: 320, vStallKt: 125,
        wingspanM: 60.1, lengthM: 62.8, heightM: 17.0, engines: 2,
        fuelCapKg: 126200, fuelBurnKgs: 1.4,
        liveryColor: 0xe8eef4, stripeColor: 0x2d6cb4,
        livery: { airline: 'ANA', primary: '#003b8e', accent: '#c8a45a', body: '#f5f5f5' },
    },
};

export const FLAPS = [
    { notch: 0, deg: 0,  clMax: 1.4, dragK: 0.000 },
    { notch: 1, deg: 5,  clMax: 1.7, dragK: 0.006 },
    { notch: 2, deg: 15, clMax: 2.0, dragK: 0.018 },
    { notch: 3, deg: 25, clMax: 2.3, dragK: 0.040 },
    { notch: 4, deg: 40, clMax: 2.6, dragK: 0.080 },
];

export const STATE = {
    type: '737',
    spec: AIRCRAFT['737'],
    throttle: 0,
    n1: 0.21,
    flapsNotch: 0,
    gearDown: true,
    brakes: false,
    spoilersDeployed: false,
    crashed: false,
    cameraMode: 0,
    velocity: new THREE.Vector3(0, 0, 0),
    aoaDeg: 0,
    verticalSpeedFpm: 0,
    machNumber: 0,
    iasKt: 0,
    windSteady: new THREE.Vector3(-4, 0, -2),
    windGust:   new THREE.Vector3(0, 0, 0),
    gustPhase:  Math.random() * 1000,
    elevDeflect: 0,
    aileronDeflect: 0,
    rudderDeflect: 0,
    audioOn: false,
    timeOfDay: 0.42,
    timeScale: 0,
    weather: 'scattered',
    lookYaw: 0,
    lookPitch: 0,
    fuelKg: 0,
    fuelStartKg: 0,
    engineN1: [1, 1, 1, 1],
    engineFail: [false, false, false, false],
    ap: {
        masterOn: false,
        hdgHold: false, hdgTarget: 0,
        altHold: false, altTarget: 3000,
        iasHold: false, iasTarget: 250,
        autoThr: false,
        apprArmed: false, locCaptured: false, gsCaptured: false,
        lnav: false, nextWp: 0,
    },
    damage: 0,
};

export const FMS = {
    waypoints: [
        { name: 'SID01', x:  3000, z:  2000, alt: 3000 },
        { name: 'TURN1', x:  6000, z:  -500, alt: 7000 },
        { name: 'CRZ01', x:  9000, z: -6000, alt: 12000 },
        { name: 'STAR1', x:  4000, z: -9000, alt: 6000 },
        { name: 'IAF36', x:     0, z: -7000, alt: 3000 },
    ],
};

export const ILS = {
    tdzPos: new THREE.Vector3(0, 0, -150),
    runwayHeadingDeg: 0,
    glideAngleDeg: 3.0,
};

// Keyboard input state — mutated by input.js, read by physics.js
export const input = { w: 0, s: 0, a: 0, d: 0, q: 0, e: 0, shift: 0, ctrl: 0, b: 0 };

// Procedural livery texture for fuselage
export function makeLiveryTexture(spec) {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 256;
    const g = c.getContext('2d');
    const liv = spec.livery;
    g.fillStyle = liv.body;    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = liv.accent;  g.fillRect(0, 200, c.width, 56);
    g.fillStyle = liv.primary; g.fillRect(0, 100, c.width, 14);
    g.fillStyle = liv.accent;  g.fillRect(0, 118, c.width, 4);
    g.fillStyle = liv.primary;
    g.font = 'bold 90px Helvetica, Arial, sans-serif';
    g.textBaseline = 'middle';
    g.fillText(liv.airline, c.width * 0.18, 60);
    g.fillText(liv.airline, c.width * 0.68, 60);
    g.font = 'bold 36px Helvetica, Arial, sans-serif';
    g.fillText('N' + spec.name.replace(/[^0-9]/g, '').slice(0, 4) + 'BA', c.width * 0.92, 175);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
}
