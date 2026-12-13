import * as THREE from 'three';
import { S } from './state.js';
import { clamp, lerp, D2R, WEATHER, RUNWAY, NORTH_FIELD } from './config.js';

// ── Deterministic value-noise terrain ────────────────────────────────────
function hash(ix, iz) {
  let n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), sx),
              lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), sx), sz);
}
function fbm(x, z, oct = 4) {
  let a = 0.5, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < oct; i++) { sum += a * vnoise(x * f, z * f); norm += a; a *= 0.5; f *= 2.1; }
  return sum / norm; // 0..1
}
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function terrainHeight(x, z) {
  // Rolling hills + mountains that grow with distance from the airport
  const d = Math.hypot(x, z);
  let h = 14 + fbm(x * 0.00009 + 7, z * 0.00009 + 3) * 260
             + fbm(x * 0.00045, z * 0.00045) * 55;
  h += smooth(9000, 30000, d) * Math.pow(fbm(x * 0.00005 + 20, z * 0.00005), 1.6) * 2100;
  h += smooth(6000, 16000, -z) * fbm(x * 0.00007 + 40, z * 0.00007) * 700; // northern range
  // Coast: sea to the west, lake to the south-west
  h = lerp(-26, h, smooth(-9500, -5200, x + fbm(z * 0.0002, 3) * 2600));
  const lakeD = Math.hypot(x + 3500, z - 9000);
  h = lerp(-14, h, smooth(900, 2600, lakeD));
  // City plateau (east)
  const cityD = Math.hypot((x - 6200) / 3400, z / 3600);
  h = lerp(22, h, smooth(0.75, 1.25, cityD));
  // North Field plateau
  const nfD = Math.hypot(x - NORTH_FIELD.x, z - NORTH_FIELD.z);
  h = lerp(320, h, smooth(1100, 2600, nfD));
  // Airport plateau — perfectly flat where it matters
  const apD = Math.hypot(x / 1500, z / 3300);
  h = lerp(0, h, smooth(0.72, 1.35, apD));
  return h;
}

// ── Canvas texture helpers ───────────────────────────────────────────────
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; // grazing-angle runway/terrain shimmer
  return t;
}
// numNorth/numSouth: designators at the local -Z / +Z ends. Canvas top maps
// to the -Z end; numbers must read correctly to a pilot approaching that
// threshold (top of the digits pointing down the runway, away from them).
function runwayTexture(numNorth, numSouth) {
  return canvasTex(256, 2048, (g, w, h) => {
    g.fillStyle = '#33373b'; g.fillRect(0, 0, w, h);
    // asphalt noise + rubber deposits
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `rgba(${20 + Math.random() * 40},${22 + Math.random() * 40},${24 + Math.random() * 40},0.25)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = 'rgba(10,10,10,0.35)';
    g.fillRect(w * 0.36, h * 0.08, w * 0.1, h * 0.16); g.fillRect(w * 0.54, h * 0.08, w * 0.1, h * 0.16);
    g.fillRect(w * 0.36, h * 0.76, w * 0.1, h * 0.16); g.fillRect(w * 0.54, h * 0.76, w * 0.1, h * 0.16);
    g.fillStyle = '#e8e8e4';
    g.fillRect(6, 0, 5, h); g.fillRect(w - 11, 0, 5, h);                 // edge lines
    for (let y = 60; y < h - 60; y += 120) g.fillRect(w / 2 - 4, y, 8, 64); // centreline
    const threshold = (y0, flip, num) => {
      for (let i = 0; i < 8; i++) g.fillRect(18 + i * 28, flip ? y0 - 90 : y0, 15, 90); // piano keys
      g.save();
      g.translate(w / 2, flip ? y0 - 190 : y0 + 190);
      if (!flip) g.rotate(Math.PI);
      g.font = 'bold 92px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(num, 0, 0); g.restore();
      // touchdown-zone bars
      for (const dy of [330, 470, 610]) {
        const y = flip ? y0 - dy : y0 + dy;
        g.fillRect(w * 0.24, y, w * 0.13, 46); g.fillRect(w * 0.63, y, w * 0.13, 46);
      }
    };
    threshold(26, false, numNorth); threshold(h - 26, true, numSouth);
  });
}
const buildingTexture = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#8d9299'; g.fillRect(0, 0, w, h);
  for (let y = 8; y < h - 8; y += 16) for (let x = 8; x < w - 8; x += 14) {
    const lit = Math.random() < 0.24;
    g.fillStyle = lit ? '#ffd98a' : (Math.random() < 0.5 ? '#2c3e50' : '#43586c');
    g.fillRect(x, y, 9, 10);
  }
});
const terminalTexture = () => canvasTex(512, 128, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#cfd6dc'); grad.addColorStop(0.55, '#5d7d94'); grad.addColorStop(1, '#33505f');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
  for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x, h); g.stroke(); }
  g.fillStyle = '#0b3d91'; g.fillRect(0, 0, w, 20);
  g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'center';
  g.fillText('K A V A L A N   I N T E R N A T I O N A L', w / 2, 15);
});
const cloudTexture = () => canvasTex(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 42; i++) {
    const x = w / 2 + (Math.random() - 0.5) * w * 0.62;
    const y = h / 2 + (Math.random() - 0.5) * h * 0.46;
    const r = 26 + Math.random() * 58;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.5)');
    grad.addColorStop(0.55, 'rgba(232,238,246,0.26)');
    grad.addColorStop(0.85, 'rgba(168,182,200,0.12)');
    grad.addColorStop(1, 'rgba(240,245,250,0)');
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
});

// ── World build ──────────────────────────────────────────────────────────
export const world = {
  sun: null, hemi: null, sky: null, stars: null, clouds: [], rain: null,
  water: null, papi: [], edgeLightMat: null, approachMat: null,
  windsock: null, beacon: null, scene: null,
};
const MAT = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  concrete: new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  grass: new THREE.MeshStandardMaterial({ color: 0x4d7a38, roughness: 1 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.8 }),
  yellow: new THREE.MeshBasicMaterial({ color: 0xf7c948, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
};
function flat(w, l, mat, x, z, y = 0.06, rotY = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
  m.rotation.x = -Math.PI / 2; m.rotation.z = rotY;
  m.position.set(x, y, z); m.receiveShadow = true;
  return m;
}
function box(w, h, d, mat, x, y, z, rotY = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.y = rotY;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function buildWorld(scene) {
  world.scene = scene;
  scene.fog = new THREE.FogExp2(0xbcd6e8, 0.000022);

  // Lights
  world.sun = new THREE.DirectionalLight(0xffffff, 2.6);
  world.sun.castShadow = true;
  world.sun.shadow.mapSize.set(2048, 2048);
  const sc = world.sun.shadow.camera;
  sc.left = -260; sc.right = 260; sc.top = 260; sc.bottom = -260; sc.far = 4000;
  world.sun.shadow.bias = -0.0002;
  world.sun.shadow.normalBias = 0.6; // acne/shimmer on grazing surfaces
  scene.add(world.sun, world.sun.target);
  world.hemi = new THREE.HemisphereLight(0xbdd8f2, 0x4a5d3a, 0.85);
  scene.add(world.hemi);

  // Sky dome (gradient + sun disc shader)
  world.sky = new THREE.Mesh(
    new THREE.SphereGeometry(85000, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x2a6fc4) },
        horizon: { value: new THREE.Color(0xcfe4f2) },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunCol: { value: new THREE.Color(0xfff2d8) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `varying vec3 vDir; uniform vec3 top, horizon, sunDir, sunCol;
        void main(){ float h = clamp(vDir.y, -0.08, 1.0);
          vec3 col = mix(horizon, top, pow(max(h,0.0), 0.55));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          col += sunCol * (pow(s, 900.0) * 1.6 + pow(s, 18.0) * 0.22);
          // hash dither: kills gradient banding in the sky at dusk/night
          float dith = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233))) * 43758.5453);
          col += (dith - 0.5) / 255.0;
          gl_FragColor = vec4(col, 1.0); }`,
    }));
  world.sky.renderOrder = -10; // drawn first, depthTest off
  world.sky.frustumCulled = false;
  scene.add(world.sky);

  // Stars
  {
    const n = 1400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.95);
      const r = 80000;
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    world.stars = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffffff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    scene.add(world.stars);
  }

  // Terrain with vertex colours
  {
    const SIZE = 76000, SEG = 230;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const cSand = new THREE.Color(0xd9c48f), cGrass = new THREE.Color(0x55803c),
          cField = new THREE.Color(0x86a04c), cWheat = new THREE.Color(0xc2a75a),
          cForest = new THREE.Color(0x2f5c33), cRock = new THREE.Color(0x7a756c),
          cSnow = new THREE.Color(0xf4f7fa), cSea = new THREE.Color(0x8a7f5c), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = terrainHeight(x, z);
      p.setY(i, h);
      const slope = Math.abs(terrainHeight(x + 90, z) - h) + Math.abs(terrainHeight(x, z + 90) - h);
      if (h < -2) tmp.copy(cSea);
      else if (h < 3.5) tmp.copy(cSand);
      else if (h > 1250) tmp.copy(cSnow);
      else if (slope > 55 || h > 780) tmp.copy(cRock);
      else if (h > 260) tmp.copy(cForest);
      else {
        const field = fbm(x * 0.0006 + 9, z * 0.0006, 2);
        tmp.copy(field > 0.62 ? cWheat : field > 0.45 ? cField : cGrass);
        if (fbm(x * 0.0016, z * 0.0016, 2) > 0.66) tmp.lerp(cForest, 0.7);
      }
      const jitter = 0.94 + hash(i, 7) * 0.12;
      colors.set([tmp.r * jitter, tmp.g * jitter, tmp.b * jitter], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, metalness: 0 }));
    terrain.receiveShadow = true;
    scene.add(terrain);
  }

  // Water
  {
    const tex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#1b5f7a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) {
        g.fillStyle = `rgba(190,230,245,${0.04 + Math.random() * 0.13})`;
        g.fillRect(Math.random() * w, Math.random() * h, 8 + Math.random() * 26, 1.6);
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(160, 160);
    world.water = new THREE.Mesh(new THREE.PlaneGeometry(150000, 150000),
      new THREE.MeshStandardMaterial({ map: tex, color: 0x9fd4e8, roughness: 0.22,
        metalness: 0.55, transparent: true, opacity: 0.93, depthWrite: false }));
    world.water.rotation.x = -Math.PI / 2; world.water.position.y = -2.5;
    world.water.renderOrder = 2; // transparent pass: stars < water < clouds < rain
    scene.add(world.water);
  }

  buildAirport(scene);
  buildNorthField(scene);
  buildCity(scene);
  buildTrees(scene);
  buildClouds(scene);
  buildRain(scene);
  applyEnvironment();
}

function buildAirport(scene) {
  const g = new THREE.Group(); scene.add(g);
  // Grass infield + runway + shoulders
  g.add(flat(760, 3900, MAT.grass, 0, 0, 0.02));
  const rwy = flat(RUNWAY.width, RUNWAY.length,
    new THREE.MeshStandardMaterial({ map: runwayTexture('18', '36'), roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0, 0, 0.09);
  g.add(rwy);
  g.add(flat(150, 150, MAT.asphalt, 0, -RUNWAY.length / 2 - 40, 0.05)); // blast pads
  g.add(flat(150, 150, MAT.asphalt, 0, RUNWAY.length / 2 + 40, 0.05));
  // Parallel taxiway + connectors with yellow centrelines
  g.add(flat(28, 3300, MAT.asphalt, 190, 0, 0.05));
  g.add(flat(1.2, 3300, MAT.yellow, 190, 0, 0.1));
  for (const z of [-1500, -750, 0, 750, 1500]) {
    g.add(flat(190, 26, MAT.asphalt, 95, z, 0.05));
    g.add(flat(190, 1.2, MAT.yellow, 95, z, 0.1));
  }
  // Apron + terminal
  g.add(flat(560, 1500, MAT.concrete, 520, -100, 0.05));
  const termMat = new THREE.MeshStandardMaterial({ map: terminalTexture(), roughness: 0.4, metalness: 0.25 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x46525c, roughness: 0.8 });
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(90, 26, 720),
    [termMat, termMat, roofMat, roofMat, termMat, termMat]);
  terminal.position.set(700, 13, -100); terminal.castShadow = terminal.receiveShadow = true;
  g.add(terminal);
  g.add(box(120, 10, 760, roofMat, 700, 30, -100));
  // Jet bridges + gate markings
  for (let i = 0; i < 6; i++) {
    const z = -420 + i * 130;
    g.add(box(46, 4.5, 5, MAT.white, 632, 6.5, z));
    g.add(box(1, 0.1, 60, MAT.yellow, 560, 0.12, z));
  }
  // Control tower
  const tower = new THREE.Group();
  tower.add(box(14, 52, 14, MAT.concrete, 0, 26, 0));
  const cab = box(20, 8, 20, new THREE.MeshStandardMaterial({
    color: 0x18384a, roughness: 0.15, metalness: 0.5 }), 0, 56, 0);
  tower.add(cab, box(23, 2, 23, MAT.dark, 0, 61, 0));
  tower.position.set(430, 0, 620); g.add(tower);
  world.beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x33ff88 }));
  world.beacon.position.set(430, 64, 620); g.add(world.beacon);
  // Hangars, fuel farm, car park, low buildings
  for (let i = 0; i < 3; i++) {
    const hangar = box(70, 20, 60, new THREE.MeshStandardMaterial({ color: 0xb9c2c9, roughness: 0.7 }),
      560, 10, 780 + i * 130);
    g.add(hangar);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(36, 36, 62, 14, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x7d8a94, roughness: 0.7, side: THREE.DoubleSide }));
    roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2;
    roof.position.set(560, 20, 780 + i * 130); roof.castShadow = true; g.add(roof);
  }
  for (let i = 0; i < 4; i++) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 12, 18), MAT.white);
    tank.position.set(-330 + (i % 2) * 30, 6, 900 + Math.floor(i / 2) * 32);
    tank.castShadow = true; g.add(tank);
  }
  g.add(flat(300, 220, MAT.asphalt, 950, 350, 0.04));
  const carGeo = new THREE.BoxGeometry(4.4, 1.5, 1.9);
  const cars = new THREE.InstancedMesh(carGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 }), 90);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < 90; i++) {
    m4.makeTranslation(830 + (i % 15) * 16, 0.8, 270 + Math.floor(i / 15) * 26);
    cars.setMatrixAt(i, m4);
    cars.setColorAt(i, col.setHSL(Math.random(), 0.45, 0.35 + Math.random() * 0.4));
  }
  g.add(cars);
  // Fire station / cargo sheds west side
  g.add(box(60, 12, 90, new THREE.MeshStandardMaterial({ color: 0xa84a3c, roughness: 0.8 }), -300, 6, -700));
  g.add(box(90, 14, 60, new THREE.MeshStandardMaterial({ color: 0x8fa3b0, roughness: 0.8 }), -320, 7, -450));

  // Runway edge + threshold lights (instanced)
  world.edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xfff6c9 });
  const lightGeo = new THREE.SphereGeometry(0.55, 8, 6);
  const positions = [];
  for (let z = -1700; z <= 1700; z += 100) { positions.push([-34, z], [34, z]); }
  const edge = new THREE.InstancedMesh(lightGeo, world.edgeLightMat, positions.length);
  positions.forEach(([x, z], i) => { m4.makeTranslation(x, 0.8, z); edge.setMatrixAt(i, m4); });
  g.add(edge);
  // Approach light bars (both ends) + sequenced flashers
  world.approachMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bars = [];
  for (const sgn of [1, -1]) for (let i = 1; i <= 10; i++) bars.push([0, sgn * (1720 + i * 60), 1 + i * 0.35]);
  const appr = new THREE.InstancedMesh(new THREE.BoxGeometry(7, 0.5, 0.5), world.approachMat, bars.length);
  bars.forEach(([x, z, y], i) => { m4.makeTranslation(x, y, z); appr.setMatrixAt(i, m4); });
  g.add(appr);
  // PAPI units beside both touchdown zones
  for (const sgn of [1, -1]) for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const unit = box(1.6, 1.1, 0.8, mat, -52 - i * 5, 1, sgn * 1320);
    unit.castShadow = false; g.add(unit);
    world.papi.push({ mat, sgn, i });
  }
  // Windsock
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 9, 6), MAT.white);
  pole.position.set(120, 4.5, 1450); g.add(pole);
  world.windsock = new THREE.Mesh(new THREE.ConeGeometry(1.1, 5.5, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf2762e, side: THREE.DoubleSide }));
  world.windsock.position.set(120, 8.6, 1450); g.add(world.windsock);
  // Perimeter road + fence posts hint
  g.add(flat(8, 3800, MAT.asphalt, -420, 0, 0.03));
  g.add(flat(8, 3800, MAT.asphalt, 1080, 0, 0.03));
}

function buildNorthField(scene) {
  const g = new THREE.Group();
  g.position.set(NORTH_FIELD.x, 320, NORTH_FIELD.z);
  g.rotation.y = -NORTH_FIELD.heading * D2R;
  g.add(flat(240, 1900, MAT.grass, 0, 0, 0.02));
  g.add(flat(NORTH_FIELD.width, NORTH_FIELD.length,
    new THREE.MeshStandardMaterial({ map: runwayTexture('22', '04'), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0, 0, 0.09));
  g.add(flat(160, 320, MAT.concrete, 130, 200, 0.05));
  g.add(box(46, 11, 34, new THREE.MeshStandardMaterial({ color: 0xc7b299, roughness: 0.85 }), 170, 5.5, 260));
  g.add(box(30, 8, 22, new THREE.MeshStandardMaterial({ color: 0x9db3a8, roughness: 0.85 }), 165, 4, 150));
  const lightGeo = new THREE.SphereGeometry(0.5, 8, 6);
  const m4 = new THREE.Matrix4(); const pts = [];
  for (let z = -750; z <= 750; z += 125) pts.push([-19, z], [19, z]);
  const edge = new THREE.InstancedMesh(lightGeo, world.edgeLightMat, pts.length);
  pts.forEach(([x, z], i) => { m4.makeTranslation(x, 0.7, z); edge.setMatrixAt(i, m4); });
  g.add(edge);
  scene.add(g);
}

function buildCity(scene) {
  const tex = buildingTexture();
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  const N = 850;
  const city = new THREE.InstancedMesh(geo, mat, N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
        v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  let placed = 0, guard = 0;
  while (placed < N && guard++ < N * 30) {
    const x = 6200 + (hash(guard, 1) - 0.5) * 5600;
    const z = (hash(guard, 2) - 0.5) * 6000;
    if (Math.abs(x - 6200) < 500 && Math.abs(z) < 500 && hash(guard, 3) < 0.5) continue; // park
    const centre = 1 - Math.min(1, Math.hypot(x - 6200, z) / 3200);
    const hgt = 14 + Math.pow(hash(guard, 4), 2.2) * (60 + centre * 190);
    const wdt = 26 + hash(guard, 5) * 42;
    e.set(0, (hash(guard, 6) - 0.5) * 0.24, 0); q.setFromEuler(e);
    v.set(x, terrainHeight(x, z) - 1, z); sc.set(wdt, hgt, wdt * (0.7 + hash(guard, 7) * 0.7));
    m4.compose(v, q, sc); city.setMatrixAt(placed, m4);
    city.setColorAt(placed, col.setHSL(0.58 + hash(guard, 8) * 0.08, 0.12, 0.62 + hash(guard, 9) * 0.3));
    placed++;
  }
  city.count = placed; city.castShadow = false; city.receiveShadow = true;
  scene.add(city);
  // Coastal road + bridge-ish causeway toward the airport
  const road = flat(14, 5200, MAT.asphalt, 2700, 0, 0, 0);
  road.position.y = terrainHeight(2700, 0) + 0.4; road.rotation.z = 0.0;
  scene.add(flat(5600, 14, MAT.asphalt, 3300, 1500, terrainHeight(3300, 1500) + 0.4));
}

function buildTrees(scene) {
  const geo = new THREE.ConeGeometry(3.4, 13, 7); geo.translate(0, 6.5, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x2e5d31, roughness: 1 });
  const N = 3200;
  const trees = new THREE.InstancedMesh(geo, mat, N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(),
        sc = new THREE.Vector3(), col = new THREE.Color();
  let placed = 0, guard = 0;
  while (placed < N && guard++ < N * 40) {
    const x = (hash(guard, 11) - 0.5) * 46000, z = (hash(guard, 12) - 0.5) * 46000;
    const h = terrainHeight(x, z);
    if (h < 4 || h > 720) continue;
    if (Math.hypot(x / 1500, z / 3300) < 1.15) continue;                    // airport
    if (Math.hypot(x - 6200, z) < 3300) continue;                            // city
    if (Math.hypot(x - NORTH_FIELD.x, z - NORTH_FIELD.z) < 1300) continue;
    if (fbm(x * 0.0008, z * 0.0008, 2) < 0.42) continue;                     // forest patches
    const s = 0.8 + hash(guard, 13) * 1.5;
    v.set(x, h - 0.4, z); sc.set(s, s * (0.9 + hash(guard, 14) * 0.7), s);
    m4.compose(v, q, sc); trees.setMatrixAt(placed, m4);
    trees.setColorAt(placed, col.setHSL(0.32 + hash(guard, 15) * 0.06, 0.5, 0.2 + hash(guard, 16) * 0.14));
    placed++;
  }
  trees.count = placed;
  scene.add(trees);
}

function buildClouds(scene) {
  const tex = cloudTexture();
  const mats = [0.16, 0.34, 0.55, 0.8].map(o => new THREE.SpriteMaterial({
    map: tex, transparent: true, opacity: o, depthWrite: false, fog: false }));
  for (let i = 0; i < 300; i++) {
    const sp = new THREE.Sprite(mats[i % mats.length]);
    const layer = i % 3;
    sp.position.set((Math.random() - 0.5) * 56000,
      950 + layer * 750 + Math.random() * 500, (Math.random() - 0.5) * 56000);
    const s = 1500 + Math.random() * 3200;
    sp.scale.set(s, s * 0.46, 1);
    sp.renderOrder = 20;
    sp.userData = { baseY: sp.position.y, layer };
    world.clouds.push(sp); scene.add(sp);
  }
}

function buildRain(scene) {
  const N = 2600, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * 160, Math.random() * 90, (Math.random() - 0.5) * 160], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  world.rain = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xaac8dd, size: 0.55, transparent: true, opacity: 0.55, depthWrite: false }));
  world.rain.visible = false; world.rain.frustumCulled = false; world.rain.renderOrder = 21;
  scene.add(world.rain);
}

// ── Environment: sun, sky, fog from time-of-day + weather ────────────────
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
export function sunDirection(hours) {
  const t = (hours - 6) / 12;                       // 06:00 sunrise → 18:00 sunset
  const az = lerp(-Math.PI * 0.72, Math.PI * 0.72, clamp(t, -0.25, 1.25));
  const el = Math.sin(clamp(t, -0.3, 1.3) * Math.PI) * 1.05 - 0.06;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * 0.55).normalize();
}
export function applyEnvironment() {
  const wx = WEATHER[S.weather];
  const sunDir = sunDirection(S.timeOfDay);
  const dayF = clamp(sunDir.y * 3.2 + 0.25, 0, 1);          // 0 night → 1 day
  const duskF = clamp(1 - Math.abs(sunDir.y) * 4.5, 0, 1);  // golden hour
  const overcast = wx.cloud;

  world.sun.position.copy(S.pos).addScaledVector(sunDir, 2200);
  world.sun.target.position.copy(S.pos);
  world.sun.intensity = (0.12 + dayF * 2.7) * (1 - overcast * 0.45);
  world.sun.color.setHSL(0.1 - duskF * 0.045, 0.25 + duskF * 0.65, 0.72 - duskF * 0.14);
  world.sun.castShadow = dayF > 0.04;
  world.hemi.intensity = 0.14 + dayF * 0.75;
  world.hemi.color.setHSL(0.58, 0.45, 0.25 + dayF * 0.45);
  world.hemi.groundColor.setHSL(0.26, 0.3, 0.08 + dayF * 0.2);

  const u = world.sky.material.uniforms;
  u.sunDir.value.copy(sunDir);
  u.top.value.setHSL(0.585, 0.72 - overcast * 0.35, 0.05 + dayF * 0.34);
  u.top.value.lerp(_c1.set(0x27355e), duskF * 0.55);
  // RGB lerp toward sunset orange (HSL hue interpolation would pass through green)
  u.horizon.value.setHSL(0.55, 0.35, 0.06 + dayF * 0.62);
  u.horizon.value.lerp(_c1.set(0xff8c42), duskF * 0.78);
  if (overcast > 0.6) { u.top.value.lerp(_c1.set(0x5c6a74), 0.55); u.horizon.value.lerp(_c1.set(0x9aa7ae), 0.6); }
  u.sunCol.value.setHSL(0.09, 0.85, 0.55 + dayF * 0.2);
  world.sky.position.copy(S.pos);
  world.stars.position.copy(S.pos);
  world.stars.material.opacity = clamp(0.9 - dayF * 1.6, 0, 0.9) * (1 - overcast);

  world.scene.fog.color.copy(u.horizon.value).lerp(_c2.set(0xffffff), 0.12);
  world.scene.fog.density = wx.fog * (1 + (1 - dayF) * 0.35);
  world.scene.background = world.scene.fog.color;

  const night = dayF < 0.35;
  world.edgeLightMat.color.set(night ? 0xffe9a3 : 0xd8d2b8);
  world.approachMat.color.set(night ? 0xffffff : 0xcccccc);
  const visClouds = Math.round(world.clouds.length * wx.cloud);
  world.clouds.forEach((c, i) => {
    c.visible = i < visClouds;
    c.position.y = wx.cloudBase + c.userData.layer * 650 + (c.userData.baseY % 300);
    c.material.color.setScalar(0.16 + dayF * 0.84).lerp(_c1.set(0xffc9a0), duskF * 0.35);
  });
  world.rain.visible = !!wx.rain;
  if (world.water) world.water.material.color.setHSL(0.54, 0.5, 0.1 + dayF * 0.42);
  return { dayF, night };
}

// ── Per-frame world animation ────────────────────────────────────────────
const _sv1 = new THREE.Vector3(), _sv2 = new THREE.Vector3(), _sv3 = new THREE.Vector3();
export function updateWorld(dt, t, focus = S.pos) {
  const wx = WEATHER[S.weather];
  const wind = windVector();
  for (const c of world.clouds) {
    if (!c.visible) continue;
    c.position.x += wind.x * dt * 0.55; c.position.z += wind.z * dt * 0.55;
    // wrap clouds in a box around the aircraft
    for (const ax of ['x', 'z']) {
      const d = c.position[ax] - focus[ax];
      if (d > 30000) c.position[ax] -= 60000; else if (d < -30000) c.position[ax] += 60000;
    }
  }
  if (world.water) world.water.material.map.offset.set(t * 0.004, t * 0.0026);
  if (world.beacon) world.beacon.material.color.setHex(Math.sin(t * 2.4) > 0 ? 0x33ff88 : 0x0a3d22);
  if (world.windsock) {
    world.windsock.rotation.z = Math.PI / 2 - clamp(wx.windKt / 40, 0.08, 1) * 0.85;
    world.windsock.rotation.y = Math.atan2(-wind.x, -wind.z) + Math.PI;
  }
  // PAPI: white/red by glidepath angle to each touchdown point
  for (const p of world.papi) {
    const tdz = new THREE.Vector3(0, 0, p.sgn * 1320);
    const dist = Math.hypot(S.pos.x - tdz.x, S.pos.z - tdz.z);
    const angle = Math.atan2(Math.max(S.pos.y, 0), Math.max(dist, 1)) / D2R;
    const whites = angle > 3.5 ? 4 : angle > 3.15 ? 3 : angle > 2.85 ? 2 : angle > 2.5 ? 1 : 0;
    p.mat.color.setHex(p.i < whites ? 0xffffff : 0xff2a1e);
  }
  if (world.rain.visible) {
    world.rain.position.set(focus.x, focus.y - 20, focus.z);
    const p = world.rain.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) - dt * 55;
      if (y < 0) y = 90;
      p.setY(i, y);
    }
    p.needsUpdate = true;
  }
  // Keep shadow frustum + sky centred on the (interpolated) aircraft.
  // The shadow centre is snapped to the shadow-map texel grid in light
  // space; an unsnapped frustum sliding continuously makes shadow
  // edges crawl/shimmer every frame.
  const sunDir = sunDirection(S.timeOfDay);
  const texel = 520 / 2048;
  const right = _sv1.set(0, 1, 0).cross(sunDir).normalize();
  const up2 = _sv2.copy(sunDir).cross(right).normalize();
  const snapped = _sv3.set(0, 0, 0)
    .addScaledVector(right, Math.round(focus.dot(right) / texel) * texel)
    .addScaledVector(up2, Math.round(focus.dot(up2) / texel) * texel)
    .addScaledVector(sunDir, focus.dot(sunDir));
  world.sun.position.copy(snapped).addScaledVector(sunDir, 2200);
  world.sun.target.position.copy(snapped);
  world.sky.position.copy(focus);
  world.stars.position.copy(focus);
}

export function windVector() {
  const wx = WEATHER[S.weather];
  const from = wx.windDir * D2R, spd = wx.windKt * 0.514444;
  // wind blows FROM windDir, so vector points opposite
  return new THREE.Vector3(-Math.sin(from) * spd, 0, Math.cos(from) * spd);
}
