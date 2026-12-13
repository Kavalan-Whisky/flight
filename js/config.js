// ── Static configuration: aircraft, weather, starts ──────────────────────
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const D2R = Math.PI / 180, R2D = 180 / Math.PI;
export const KT = 0.514444;            // 1 knot in m/s
export const FT = 0.3048;              // 1 foot in m
export function angDiff(a, b) {        // smallest signed a-b, degrees
  let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d;
}
export const fmtHdg = h => String(Math.round(((h % 360) + 360) % 360) || 360).padStart(3, '0');

export const AIRCRAFT = {
  a320: {
    id: 'a320', name: 'Airbus A320neo', maker: 'AIRBUS', airline: 'KAVALAN AIR',
    desc: 'Twin-engine narrow-body airliner · fly-by-wire feel, glass cockpit',
    kind: 'jet', engines: 2, mass: 64000, wingArea: 122.6, thrust: 2 * 120000,
    length: 37.6, span: 35.8, height: 11.8, radius: 1.98, gearHeight: 3.9,
    wingY: -0.9, wingZ: 1.5, sweep: 25, dihedral: 5,
    vStall: 118, vRotate: 140, vApproach: 138, vmo: 350, cruiseKt: 450,
    flaps: [0, 10, 15, 25, 35], clMax: [1.55, 1.95, 2.2, 2.5, 2.75],
    cd0: 0.021, inducedK: 0.045, fuelKg: 19000, burn: 0.72,
    seats: '180 pax', range: '6,300 km', maxAlt: '39,100 ft',
    livery: { body: '#f4f6f8', primary: '#0b3d91', accent: '#19b5c9', belly: '#d7dde3' },
  },
  b737: {
    id: 'b737', name: 'Boeing 737-800', maker: 'BOEING', airline: 'KAVALAN AIR',
    desc: 'Twin-engine narrow-body airliner · conventional controls, winglets',
    kind: 'jet', engines: 2, mass: 70500, wingArea: 124.6, thrust: 2 * 117000,
    length: 39.5, span: 35.8, height: 12.5, radius: 1.88, gearHeight: 3.6,
    wingY: -1.0, wingZ: 1.8, sweep: 25, dihedral: 6,
    vStall: 122, vRotate: 145, vApproach: 142, vmo: 340, cruiseKt: 453,
    flaps: [0, 5, 15, 25, 40], clMax: [1.5, 1.85, 2.15, 2.45, 2.7],
    cd0: 0.022, inducedK: 0.046, fuelKg: 20800, burn: 0.78,
    seats: '189 pax', range: '5,765 km', maxAlt: '41,000 ft',
    livery: { body: '#f7f7f5', primary: '#c8102e', accent: '#10243e', belly: '#d9dde0' },
  },
  c172: {
    id: 'c172', name: 'Cessna 172 Skyhawk', maker: 'CESSNA', airline: 'SKYHAWK',
    desc: 'Single-engine piston trainer · high wing, forgiving handling',
    kind: 'prop', engines: 1, mass: 1110, wingArea: 16.2, thrust: 5200,
    length: 8.3, span: 11.0, height: 2.7, radius: 0.62, gearHeight: 1.35,
    wingY: 0.55, wingZ: -0.4, sweep: 0, dihedral: 3,
    vStall: 48, vRotate: 55, vApproach: 65, vmo: 163, cruiseKt: 122,
    flaps: [0, 10, 20, 30], clMax: [1.55, 1.9, 2.15, 2.35],
    cd0: 0.032, inducedK: 0.055, fuelKg: 160, burn: 0.011,
    seats: '4 pax', range: '1,185 km', maxAlt: '14,000 ft',
    livery: { body: '#fbfbf8', primary: '#14663c', accent: '#e8b33a', belly: '#e3e6e2' },
  },
};

export const WEATHER = {
  clear:     { name: 'Clear Skies',   icon: '☀', cloud: 0.06, fog: 0.000012, windDir: 320, windKt: 6,  rain: 0, turb: 0.05, cloudBase: 2600 },
  scattered: { name: 'Scattered',     icon: '⛅', cloud: 0.35, fog: 0.000022, windDir: 300, windKt: 10, rain: 0, turb: 0.15, cloudBase: 1800 },
  broken:    { name: 'Broken',        icon: '☁', cloud: 0.65, fog: 0.000038, windDir: 280, windKt: 14, rain: 0, turb: 0.3,  cloudBase: 1200 },
  overcast:  { name: 'Overcast',      icon: '🌥', cloud: 0.95, fog: 0.00006,  windDir: 260, windKt: 16, rain: 0, turb: 0.35, cloudBase: 800 },
  rain:      { name: 'Rain',          icon: '🌧', cloud: 0.9,  fog: 0.00011,  windDir: 240, windKt: 20, rain: 1, turb: 0.55, cloudBase: 650 },
  storm:     { name: 'Thunderstorm',  icon: '⛈', cloud: 1.0,  fog: 0.00016,  windDir: 220, windKt: 28, rain: 1, turb: 1.0,  cloudBase: 500 },
};

// World layout (metres; +x east, +z south, north = -z, heading 360 = -z)
export const RUNWAY = { length: 3400, width: 60, x: 0, z: 0, elev: 0 };
export const NORTH_FIELD = { x: 12500, z: -14500, heading: 40, length: 1500, width: 30 };

export const STARTS = [
  { id: 'rwy36',  name: 'Runway 36',       sub: 'Kavalan Intl · ready for takeoff', icon: '🛫' },
  { id: 'rwy18',  name: 'Runway 18',       sub: 'Kavalan Intl · opposite direction', icon: '🛫' },
  { id: 'gate',   name: 'Gate A3 · Apron', sub: 'Parked at terminal · taxi out', icon: '🏢' },
  { id: 'final',  name: 'Final Approach',  sub: '5 NM final, RWY 36 · configured', icon: '🛬' },
  { id: 'cruise', name: 'In the Air',      sub: 'Cruise over the coast · autopilot ready', icon: '✈' },
  { id: 'north',  name: 'North Field 04',  sub: 'Small airfield in the hills', icon: '🌲' },
];

export const WAYPOINTS = [
  { name: 'RKAV', x: 0, z: 0 },
  { name: 'COAST', x: -6500, z: -2500 },
  { name: 'CITY', x: 6200, z: 400 },
  { name: 'LAKE', x: -3500, z: 9000 },
  { name: 'RNFD', x: NORTH_FIELD.x, z: NORTH_FIELD.z },
  { name: 'PEAK', x: 9000, z: -9000 },
];
