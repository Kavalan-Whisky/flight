import * as THREE from 'three';
import { clamp, lerp, D2R } from './config.js';
import { S } from './state.js';

// Parametric airliner / GA model built from primitives.
// Local frame: nose = -z, right wing = +x, up = +y. Origin at fuselage centre.
function liverySideTexture(spec) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const g = c.getContext('2d'), liv = spec.livery;
  g.clearRect(0, 0, 1024, 128);
  g.fillStyle = liv.primary;
  g.font = '700 44px Arial, sans-serif'; g.textBaseline = 'middle';
  g.fillText(spec.airline, 60, 34);
  g.fillStyle = liv.accent; g.fillRect(0, 92, 1024, 10);
  g.fillStyle = liv.primary; g.fillRect(0, 104, 1024, 5);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.anisotropy = 16;
  return t;
}
function panelTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#15181c'; g.fillRect(0, 0, 1024, 256);
  const screen = (x, y, w, h, draw) => {
    g.fillStyle = '#05080c'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#3a4149'; g.lineWidth = 3; g.strokeRect(x, y, w, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); draw(x, y, w, h); g.restore();
  };
  const pfd = (x, y, w, h) => {
    g.fillStyle = '#1a6fc4'; g.fillRect(x, y, w, h / 2);
    g.fillStyle = '#7a4a21'; g.fillRect(x, y + h / 2, w, h / 2);
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
    g.strokeStyle = '#ffe600'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(x + w * 0.28, y + h / 2); g.lineTo(x + w * 0.44, y + h / 2);
    g.lineTo(x + w * 0.44, y + h * 0.58); g.moveTo(x + w * 0.72, y + h / 2);
    g.lineTo(x + w * 0.56, y + h / 2); g.lineTo(x + w * 0.56, y + h * 0.58); g.stroke();
  };
  const nd = (x, y, w, h) => {
    g.strokeStyle = '#2e7d4f'; g.lineWidth = 2;
    for (const r of [0.28, 0.55, 0.85]) { g.beginPath(); g.arc(x + w / 2, y + h * 0.92, w * r, Math.PI, 2 * Math.PI); g.stroke(); }
    g.strokeStyle = '#d24bd2'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x + w / 2, y + h * 0.92); g.lineTo(x + w * 0.62, y + h * 0.3); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 20px Arial'; g.fillText('RKAV', x + w * 0.6, y + h * 0.28);
  };
  const ecam = (x, y, w, h) => {
    g.fillStyle = '#39d353'; g.font = 'bold 30px Arial';
    g.fillText('N1  62.4', x + 24, y + 52); g.fillText('EGT  540', x + 24, y + 98);
    g.fillText('FF  1250', x + 24, y + 144);
    g.strokeStyle = '#39d353'; g.lineWidth = 4;
    g.beginPath(); g.arc(x + w - 70, y + 70, 44, Math.PI * 0.8, Math.PI * 2.1); g.stroke();
  };
  screen(30, 26, 200, 204, pfd); screen(252, 26, 200, 204, nd);
  screen(474, 26, 200, 204, ecam); screen(696, 26, 200, 204, nd);
  screen(918 - 200 + 200, 26, 0, 0, () => {});
  g.fillStyle = '#22262c'; g.fillRect(470, 0, 84, 22);
  g.fillStyle = '#ffb000'; g.font = 'bold 15px Arial'; g.textAlign = 'center';
  g.fillText('A/THR  HDG  ALT', 512, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function wingShape(span, rootChord, tipChord, sweepDeg) {
  // Shape in XZ-ish plane (shape x = spanwise, shape y = chordwise aft)
  const sweepOffset = Math.tan(sweepDeg * D2R) * span / 2;
  const s = new THREE.Shape();
  s.moveTo(0, -rootChord / 2);
  s.lineTo(span / 2, -tipChord / 2 + sweepOffset);
  s.lineTo(span / 2, tipChord / 2 + sweepOffset);
  s.lineTo(0, rootChord / 2);
  s.closePath();
  return s;
}
function extrudedWing(span, rootChord, tipChord, sweepDeg, thickness, mat) {
  const geo = new THREE.ExtrudeGeometry(wingShape(span, rootChord, tipChord, sweepDeg),
    { depth: thickness, bevelEnabled: true, bevelThickness: thickness * 0.35, bevelSize: 0.06, bevelSegments: 1 });
  geo.rotateX(Math.PI / 2); // shape plane → XZ, extrusion → -y.. centre it:
  geo.translate(0, thickness / 2, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  const group = new THREE.Group();
  const right = mesh;
  const left = mesh.clone(); left.scale.x = -1;
  group.add(right, left);
  return group;
}

export function buildAircraft(spec) {
  const liv = spec.livery;
  const bodyMat = new THREE.MeshStandardMaterial({ color: liv.body, roughness: 0.32, metalness: 0.18 });
  const primMat = new THREE.MeshStandardMaterial({ color: liv.primary, roughness: 0.4, metalness: 0.15 });
  const accentMat = new THREE.MeshStandardMaterial({ color: liv.accent, roughness: 0.4, metalness: 0.15 });
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xd4d9de, roughness: 0.45, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.6, metalness: 0.3 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0d2233, roughness: 0.08, metalness: 0.7 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.95 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.7 });

  const g = new THREE.Group();
  const parts = { flaps: [], ailerons: [], spoilers: [], gear: [], fans: [], prop: null,
    beaconMats: [], strobeMats: [], landingLight: null, elevator: null, rudder: null, panel: null };
  const L = spec.length, R = spec.radius, jet = spec.kind === 'jet';

  // ── Fuselage: lathe profile nose → tail cone ──
  {
    const pts = [];
    const profile = jet
      ? [[0.02, -0.50], [0.42, -0.485], [0.78, -0.45], [0.97, -0.39], [1, -0.30],
         [1, 0.26], [0.96, 0.36], [0.78, 0.44], [0.45, 0.495], [0.10, 0.52]]
      : [[0.30, -0.50], [0.72, -0.44], [0.95, -0.34], [1, -0.18], [0.94, 0.10],
         [0.72, 0.30], [0.42, 0.45], [0.14, 0.52]];
    for (const [r, t] of profile) pts.push(new THREE.Vector2(Math.max(r * R, 0.01), t * L));
    const geo = new THREE.LatheGeometry(pts, 28);
    geo.rotateX(-Math.PI / 2); // lathe axis y → z (nose -z)
    const fus = new THREE.Mesh(geo, bodyMat);
    fus.castShadow = true;
    if (!jet) fus.scale.y = 1.12;
    g.add(fus);
    // belly fairing
    if (jet) {
      const belly = new THREE.Mesh(new THREE.SphereGeometry(R * 0.92, 20, 12),
        new THREE.MeshStandardMaterial({ color: liv.belly, roughness: 0.5 }));
      belly.scale.set(1, 0.55, 3.4); belly.position.set(0, -R * 0.72, spec.wingZ + 1);
      g.add(belly);
    }
  }
  // Cockpit windows
  {
    const win = new THREE.Mesh(new THREE.SphereGeometry(R * 1.005, 24, 12, -0.85, 1.7, 0.9, 0.62), glassMat);
    win.scale.set(1, 0.92, 1.5);
    win.position.set(0, R * 0.16, -L * 0.415);
    win.rotation.y = Math.PI;
    g.add(win);
    if (!jet) { // GA cabin glasshouse
      const cab = new THREE.Mesh(new THREE.SphereGeometry(R * 1.02, 20, 12), glassMat);
      cab.scale.set(0.94, 0.78, 1.9); cab.position.set(0, R * 0.52, -L * 0.16);
      g.add(cab);
    }
  }
  // Passenger windows + livery titles (both sides)
  if (jet) {
    const winGeo = new THREE.PlaneGeometry(0.34, 0.26);
    const count = 46;
    const wins = new THREE.InstancedMesh(winGeo, glassMat, count * 2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    let idx = 0;
    for (const side of [1, -1]) for (let i = 0; i < count; i++) {
      const z = -L * 0.34 + i * (L * 0.68 / count);
      if (Math.abs(z - spec.wingZ) < 2.2) { /* overwing exits gap */ }
      const y = R * 0.34;
      const x = side * Math.sqrt(Math.max(R * R - y * y, 0.01)) * 1.002;
      e.set(0, side * Math.PI / 2, 0); q.setFromEuler(e); v.set(x, y, z);
      m4.compose(v, q, one); wins.setMatrixAt(idx++, m4);
    }
    g.add(wins);
    const tex = liverySideTexture(spec);
    for (const side of [1, -1]) {
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.62, R * 0.95),
        new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4,
          polygonOffset: true, polygonOffsetFactor: -1 }));
      decal.position.set(side * R * 0.995, -R * 0.05, -L * 0.04);
      decal.rotation.y = side * Math.PI / 2;
      if (side < 0) decal.scale.x = -1;
      g.add(decal);
    }
    // doors
    for (const side of [1, -1]) for (const z of [-L * 0.36, -L * 0.1, L * 0.14, L * 0.34]) {
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.95),
        new THREE.MeshStandardMaterial({ color: 0xe2e6ea, roughness: 0.5 }));
      door.position.set(side * R * 0.99, -R * 0.02, z);
      door.rotation.y = side * Math.PI / 2;
      g.add(door);
    }
  } else {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(R * 2.02, R * 0.3, L * 0.62), primMat);
    stripe.position.set(0, -R * 0.25, L * 0.08); g.add(stripe);
  }

  // ── Wing + control surfaces ──
  const rootChord = jet ? 6.4 : 1.65, tipChord = jet ? 1.7 : 1.35;
  const wing = extrudedWing(spec.span, rootChord, tipChord, spec.sweep, jet ? 0.42 : 0.14, wingMat);
  wing.position.set(0, spec.wingY, spec.wingZ);
  wing.rotation.z = 0; // dihedral applied per half below via group children
  wing.children[0].rotation.z = spec.dihedral * D2R;
  wing.children[1].rotation.z = -spec.dihedral * D2R;
  g.add(wing);
  const sweepOff = Math.tan(spec.sweep * D2R);
  for (const side of [1, -1]) {
    // winglet
    if (jet) {
      const wl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 1.5), primMat);
      wl.position.set(side * (spec.span / 2 - 0.1), spec.wingY + Math.sin(spec.dihedral * D2R) * spec.span / 2 + 1.1,
        spec.wingZ + sweepOff * spec.span / 2 + 0.2);
      wl.rotation.z = side * -0.32; wl.castShadow = true; g.add(wl);
    }
    const surf = (x0, x1, chord, mat) => {
      const pivot = new THREE.Group();
      const zAt = x => spec.wingZ + sweepOff * x + (rootChord + (tipChord - rootChord) * (x / (spec.span / 2))) / 2 - chord / 2 + 0.06;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, jet ? 0.16 : 0.07, chord), mat);
      mesh.position.x = side * (x1 - x0) / 2; mesh.castShadow = true;
      pivot.add(mesh);
      pivot.position.set(side * x0, spec.wingY + Math.sin(spec.dihedral * D2R) * ((x0 + x1) / 2), zAt((x0 + x1) / 2));
      pivot.rotation.y = side * -spec.sweep * D2R * 0.55;
      g.add(pivot);
      return pivot;
    };
    const hs = spec.span / 2;
    parts.flaps.push({ pivot: surf(R * 0.9, hs * 0.62, jet ? 1.5 : 0.42, wingMat), side });
    parts.ailerons.push({ pivot: surf(hs * 0.66, hs * 0.96, jet ? 1.05 : 0.4, wingMat), side });
    if (jet) for (let i = 0; i < 4; i++) {
      const x = hs * (0.3 + i * 0.13);
      const pivot = new THREE.Group();
      const panel = new THREE.Mesh(new THREE.BoxGeometry(hs * 0.11, 0.07, 1.15), wingMat);
      panel.position.z = 0.58; pivot.add(panel);
      pivot.position.set(side * x, spec.wingY + Math.sin(spec.dihedral * D2R) * x + 0.24,
        spec.wingZ + sweepOff * x + 0.9);
      g.add(pivot);
      parts.spoilers.push({ pivot, side });
    }
    // flap-track fairings
    if (jet) for (let i = 0; i < 3; i++) {
      const x = hs * (0.32 + i * 0.2);
      const fair = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 1.7, 3, 8), wingMat);
      fair.rotation.x = Math.PI / 2;
      fair.position.set(side * x, spec.wingY + Math.sin(spec.dihedral * D2R) * x - 0.42,
        spec.wingZ + sweepOff * x + 2.2);
      g.add(fair);
    }
  }
  if (!jet) for (const side of [1, -1]) { // C172 wing struts
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6), wingMat);
    strut.position.set(side * 1.55, -0.15, -0.35);
    strut.rotation.z = side * 1.08; g.add(strut);
  }

  // ── Tail ──
  {
    const tailZ = L * 0.44;
    const hstab = extrudedWing(spec.span * 0.34, jet ? 3.4 : 0.95, jet ? 1.1 : 0.7, jet ? 30 : 4, jet ? 0.26 : 0.09, wingMat);
    hstab.position.set(0, jet ? R * 0.55 : R * 0.25, tailZ);
    g.add(hstab);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(spec.span * 0.3, 0.1, jet ? 0.95 : 0.34), wingMat);
    const elevPivot = new THREE.Group(); elev.position.z = (jet ? 0.95 : 0.34) / 2;
    elevPivot.add(elev); elevPivot.position.set(0, jet ? R * 0.55 : R * 0.25, tailZ + (jet ? 1.55 : 0.42));
    g.add(elevPivot); parts.elevator = elevPivot;
    // vertical fin (extruded shape in ZY plane)
    const finH = spec.height - spec.gearHeight - R * 0.4;
    const shape = new THREE.Shape();
    shape.moveTo(-(jet ? 4.6 : 1.15), 0);
    shape.lineTo(jet ? 0.6 : 0.15, finH);
    shape.lineTo(jet ? 2.5 : 0.75, finH);
    shape.lineTo(jet ? 3.4 : 0.95, 0);
    shape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(shape, { depth: jet ? 0.34 : 0.1, bevelEnabled: false });
    finGeo.rotateY(Math.PI / 2); // shape x → -z? adjust below
    const fin = new THREE.Mesh(finGeo, primMat);
    fin.position.set(jet ? 0.17 : 0.05, R * 0.45, tailZ + (jet ? 1.2 : 0.35));
    fin.castShadow = true; g.add(fin);
    const rudPivot = new THREE.Group();
    const rud = new THREE.Mesh(new THREE.BoxGeometry(jet ? 0.2 : 0.07, finH * 0.82, jet ? 1.5 : 0.5), primMat);
    rud.position.set(0, finH * 0.45, (jet ? 1.5 : 0.5) / 2);
    rudPivot.add(rud);
    rudPivot.position.set(0, R * 0.5, tailZ + (jet ? 2.6 : 0.72));
    g.add(rudPivot); parts.rudder = rudPivot;
    // APU exhaust
    const apu = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.8, 10), darkMat);
    apu.rotation.x = Math.PI / 2; apu.position.set(0, R * 0.18, L * 0.51); g.add(apu);
  }

  // ── Engines ──
  if (jet) {
    for (const side of [1, -1]) {
      const ex = side * spec.span * 0.185;
      const ey = spec.wingY + Math.sin(spec.dihedral * D2R) * Math.abs(ex) - 1.55;
      const ez = spec.wingZ + sweepOff * Math.abs(ex) - 2.5;
      const nac = new THREE.Group(); nac.position.set(ex, ey, ez);
      const cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.08, 4.6, 24, 1, true), bodyMat);
      cowl.rotation.x = Math.PI / 2; cowl.castShadow = true; nac.add(cowl);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.16, 10, 24), hubMat);
      lip.position.z = -2.3; nac.add(lip);
      const intake = new THREE.Mesh(new THREE.CircleGeometry(1.2, 24), darkMat);
      intake.position.z = -2.18; intake.rotation.y = Math.PI; nac.add(intake);
      const fan = new THREE.Group(); fan.position.z = -2.24;
      for (let i = 0; i < 14; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.02, 0.04), hubMat);
        blade.position.y = 0.56;
        const holder = new THREE.Group(); holder.rotation.z = i / 14 * Math.PI * 2;
        blade.rotation.y = 0.7; holder.add(blade); fan.add(holder);
      }
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 14), hubMat);
      spinner.rotation.x = -Math.PI / 2; fan.add(spinner);
      nac.add(fan); parts.fans.push(fan);
      const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 1.6, 14), darkMat);
      plug.rotation.x = Math.PI / 2; plug.position.z = 2.6; nac.add(plug);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.7, 3.4), wingMat);
      pylon.position.set(0, 1.55, 0.5); pylon.rotation.x = 0.1; nac.add(pylon);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.295, 1.295, 0.5, 24, 1, true), primMat);
      stripe.rotation.x = Math.PI / 2; stripe.position.z = 1.7; nac.add(stripe);
      g.add(nac);
    }
  } else {
    const prop = new THREE.Group(); prop.position.set(0, 0.05, -L * 0.515);
    for (let i = 0; i < 2; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.02, 0.045), darkMat);
      blade.position.y = 0.56;
      const holder = new THREE.Group(); holder.rotation.z = i * Math.PI; holder.add(blade);
      prop.add(holder);
    }
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 12), accentMat);
    spinner.rotation.x = -Math.PI / 2; prop.add(spinner);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.1, 28),
      new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
    prop.add(disc); parts.propDisc = disc;
    g.add(prop); parts.prop = prop;
    for (const side of [1, -1]) { // exhausts
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6), darkMat);
      ex.rotation.x = Math.PI / 2.4; ex.position.set(side * 0.4, -R * 0.8, -L * 0.4); g.add(ex);
    }
  }

  // ── Landing gear ──
  const gearLeg = (x, z, len, wheels, wheelR) => {
    const pivot = new THREE.Group(); pivot.position.set(x, jet ? -R * 0.55 : -R * 0.7, z);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(jet ? 0.14 : 0.055, jet ? 0.11 : 0.045, len, 8), hubMat);
    strut.position.y = -len / 2; strut.castShadow = true; pivot.add(strut);
    for (let i = 0; i < wheels; i++) {
      const wz = wheels > 1 ? (i - (wheels - 1) / 2) * wheelR * 2.25 : 0;
      for (const wx of (jet && wheels > 1 ? [-wheelR * 0.62, wheelR * 0.62] : [0])) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelR * 0.62, 18), tyreMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, -len, wz); wheel.castShadow = true; pivot.add(wheel);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.45, wheelR * 0.45, wheelR * 0.66, 12), hubMat);
        hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position); pivot.add(hub);
      }
    }
    g.add(pivot);
    parts.gear.push(pivot);
    return pivot;
  };
  if (jet) {
    gearLeg(0, -L * 0.36, spec.gearHeight - R * 0.55 - 0.42, 1, 0.42);          // nose
    gearLeg(-2.9, spec.wingZ + 2.3, spec.gearHeight - R * 0.55 - 0.58, 2, 0.58); // mains
    gearLeg(2.9, spec.wingZ + 2.3, spec.gearHeight - R * 0.55 - 0.58, 2, 0.58);
  } else {
    gearLeg(0, -L * 0.36, spec.gearHeight - R * 0.7 - 0.26, 1, 0.26);
    gearLeg(-1.05, -L * 0.02, spec.gearHeight - R * 0.7 - 0.3, 1, 0.3);
    gearLeg(1.05, -L * 0.02, spec.gearHeight - R * 0.7 - 0.3, 1, 0.3);
  }

  // ── Lights ──
  const glow = (color, x, y, z, r = 0.16) => {
    const mat = new THREE.MeshBasicMaterial({ color });
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
    m.position.set(x, y, z); g.add(m); return mat;
  };
  const tipY = spec.wingY + Math.sin(spec.dihedral * D2R) * spec.span / 2;
  const tipZ = spec.wingZ + sweepOff * spec.span / 2 + 0.4;
  glow(0xff2222, -spec.span / 2, tipY, tipZ);       // port red
  glow(0x22ff55, spec.span / 2, tipY, tipZ);        // starboard green
  parts.strobeMats.push(glow(0xffffff, -spec.span / 2, tipY, tipZ + 0.7, 0.13));
  parts.strobeMats.push(glow(0xffffff, spec.span / 2, tipY, tipZ + 0.7, 0.13));
  parts.strobeMats.push(glow(0xffffff, 0, R * 0.2, L * 0.52, 0.13));
  parts.beaconMats.push(glow(0xff3020, 0, R * 1.02, spec.wingZ, 0.15));
  parts.beaconMats.push(glow(0xff3020, 0, -R * 1.05, spec.wingZ + 1, 0.15));
  if (jet) {
    const ll = new THREE.SpotLight(0xfff3d0, 0, 420, 0.32, 0.45, 1.2);
    ll.position.set(0, -R * 0.4, -L * 0.3);
    ll.target.position.set(0, -14, -L * 0.3 - 160);
    g.add(ll, ll.target); parts.landingLight = ll;
    glow(0xfff3d0, -2.2, spec.wingY - 0.2, spec.wingZ - 2.6, 0.2);
    glow(0xfff3d0, 2.2, spec.wingY - 0.2, spec.wingZ - 2.6, 0.2);
  }

  // ── Cockpit interior (visible from cockpit camera) ──
  {
    const panel = new THREE.Group();
    const dashTex = panelTexture();
    const dash = new THREE.Mesh(new THREE.BoxGeometry(jet ? 3.1 : 1.1, jet ? 0.78 : 0.42, 0.3),
      new THREE.MeshStandardMaterial({ map: dashTex, emissive: 0xffffff,
        emissiveMap: dashTex, emissiveIntensity: 0.45, roughness: 0.7 }));
    dash.rotation.x = -0.18; panel.add(dash);
    const glareshield = new THREE.Mesh(new THREE.BoxGeometry(jet ? 3.4 : 1.2, 0.1, 0.85),
      new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.95 }));
    glareshield.position.set(0, jet ? 0.58 : 0.3, -0.28); glareshield.rotation.x = 0.1;
    panel.add(glareshield);
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(jet ? 0.62 : 0.3, 0.75, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.9 }));
    pedestal.position.set(0, jet ? -0.95 : -0.5, 0.55); panel.add(pedestal);
    for (const side of [1, -1]) { // yokes / sidesticks
      const yoke = new THREE.Mesh(new THREE.TorusGeometry(jet ? 0.21 : 0.13, 0.035, 8, 18, Math.PI), darkMat);
      yoke.position.set(side * (jet ? 0.85 : 0.3), jet ? -0.42 : -0.24, 0.42);
      yoke.rotation.z = Math.PI; panel.add(yoke);
      parts['yoke' + (side > 0 ? 'R' : 'L')] = yoke;
    }
    panel.position.set(0, jet ? -R * 0.14 : R * 0.2, jet ? -L * 0.405 : -L * 0.29);
    panel.visible = false;
    g.add(panel); parts.panel = panel;
  }

  // antennas & details
  for (const [z, h] of [[-L * 0.18, 0.42], [0, 0.5], [L * 0.2, 0.4]]) {
    const ant = new THREE.Mesh(new THREE.ConeGeometry(0.09, h, 6), bodyMat);
    ant.position.set(0, R + h / 2 - 0.06, z); ant.rotation.x = 0.35; g.add(ant);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = o.castShadow ?? true; });
  return { group: g, parts, spec };
}

// Animate control surfaces, gear, fans, lights from state.
export function updateAircraftModel(model, dt, t) {
  const p = model.parts, jet = model.spec.kind === 'jet';
  const flapDeg = model.spec.flaps[S.flapsIdx] * S.flapsPos;
  for (const f of p.flaps) f.pivot.rotation.x = flapDeg * D2R * 0.92;
  for (const a of p.ailerons) a.pivot.rotation.x = -S.input.roll * 0.38 * a.side;
  for (const s of p.spoilers) s.pivot.rotation.x = -S.spoilerPos * 0.95;
  if (p.elevator) p.elevator.rotation.x = -S.input.pitch * 0.42 - S.trim * 0.18;
  if (p.rudder) p.rudder.rotation.y = S.input.rudder * 0.42;
  // gear: mains fold inward, nose folds aft; GA gear is fixed
  p.gear.forEach((leg, i) => {
    if (!jet) return;
    const k = 1 - S.gearPos;
    if (i === 0) leg.rotation.x = -k * 1.45;
    else leg.rotation.z = (i === 1 ? 1 : -1) * k * 1.42;
    leg.visible = S.gearPos > 0.02;
  });
  for (const fan of p.fans) fan.rotation.z -= dt * (2 + S.n1 * 46);
  if (p.prop) {
    p.prop.rotation.z -= dt * (S.n1 > 0.05 ? 6 + S.n1 * 85 : 0);
    if (p.propDisc) p.propDisc.material.opacity = clamp(S.n1 * 0.22, 0, 0.2);
  }
  const strobe = (t % 1.15) < 0.06 || ((t + 0.14) % 1.15) < 0.06;
  for (const m of p.strobeMats) m.color.setHex(S.lights && strobe ? 0xffffff : 0x555a5e);
  const beacon = 0.5 + 0.5 * Math.sin(t * 5.2);
  for (const m of p.beaconMats) m.color.setRGB(S.lights ? 0.35 + beacon * 0.65 : 0.25, 0.06, 0.05);
  if (p.landingLight) p.landingLight.intensity = S.lights && S.gearPos > 0.5 ? 2600 : 0;
  for (const key of ['yokeL', 'yokeR']) if (p[key]) {
    p[key].rotation.z = Math.PI - S.input.roll * 0.55;
    p[key].position.z = 0.42 - S.input.pitch * 0.09;
  }
  // gentle wing flex with g-load
  const flex = clamp((S.gForce - 1) * 0.012, -0.03, 0.05);
  model.group.children.forEach(() => {});
  model.flex = lerp(model.flex || 0, flex, dt * 3);
}
