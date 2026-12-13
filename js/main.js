import * as THREE from 'three';
import { S, say, headingDeg } from './state.js';
import { AIRCRAFT, WEATHER, STARTS, clamp, lerp, D2R, R2D, fmtHdg } from './config.js';
import { buildWorld, updateWorld, applyEnvironment, terrainHeight } from './world.js';
import { buildAircraft, updateAircraftModel } from './aircraft.js';
import { stepPhysics, resetToStart, aircraftQuaternion, forwardVector, events } from './physics.js';
import { drawPFD, drawND } from './instruments.js';
import { initAudio, updateAudio, setMuted, click, callout, touchdownSound, crashSound, beep } from './audio.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
window.addEventListener('error', e => { $('debug-out').textContent += `ERROR: ${e.message}\n`; });
window.addEventListener('unhandledrejection', e => { $('debug-out').textContent += `REJECTION: ${e.reason}\n`; });

// ── Renderer / scene ─────────────────────────────────────────────────────
// desynchronized:false keeps presentation vsync'd (no partial-frame
// scanout tearing); stencil unused. Pixel ratio capped for perf but
// re-applied when the display scaling / monitor changes.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance',
  desynchronized: false, stencil: false });
const PIXEL_RATIO_CAP = 1.5;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.domElement.className = 'webgl';
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
// near/far tightened from 0.1/160000 (depth precision -> z-fighting on
// ground decals); near is adjusted per camera mode in updateCamera.
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.35, 110000);
camera.position.set(700, 160, 900);
function applySize() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, PIXEL_RATIO_CAP));
  renderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
applySize();
addEventListener('resize', applySize);
addEventListener('orientationchange', applySize);
// devicePixelRatio changes (dragging between monitors / OS scaling)
// do not always fire resize: watch the resolution media query.
(function watchDpr() {
  const mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  mq.addEventListener('change', () => { applySize(); watchDpr(); }, { once: true });
})();

buildWorld(scene);

// ── Aircraft (player + parked + AI traffic) ──────────────────────────────
let player = null;
function setAircraft(id) {
  S.aircraftId = id; S.spec = AIRCRAFT[id];
  if (player) {
    scene.remove(player.group);
    player.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
  player = buildAircraft(S.spec);
  scene.add(player.group);
  buildEngineRows();
}
function parked(id, x, z, headingDegVal) {
  const m = buildAircraft(AIRCRAFT[id]);
  m.group.position.set(x, AIRCRAFT[id].gearHeight, z);
  m.group.rotation.y = -headingDegVal * D2R;
  scene.add(m.group);
  return m;
}
parked('a320', 560, -160, 90);
parked('b737', 560, 100, 90);
parked('c172', 500, 850, 200);
const aiPlane = parked('c172', 0, 0, 0); // circling traffic, repositioned per-frame

// ── Menu construction ────────────────────────────────────────────────────
const planeIcons = { a320: '✈️', b737: '🛩️', c172: '🛫' };
function buildMenu() {
  $('plane-list').innerHTML = Object.values(AIRCRAFT).map(a => `
    <button class="plane-card ${a.id === S.aircraftId ? 'sel' : ''}" data-plane="${a.id}">
      <span class="thumb">${planeIcons[a.id]}</span>
      <span><span class="pmaker">${a.maker}</span>
      <div class="pname">${a.name}</div>
      <div class="pdesc">${a.desc}</div>
      <div class="pstats"><span>👥 ${a.seats}</span><span>🌍 ${a.range}</span>
      <span>⬆ ${a.maxAlt}</span><span>💨 ${a.cruiseKt} kt</span></div></span>
    </button>`).join('');
  document.querySelectorAll('[data-plane]').forEach(b => b.onclick = () => {
    initAudio(); click(); setAircraft(b.dataset.plane);
    resetToStart('gate', false); S.mode = 'menu'; buildMenu(); updateFlightPlan();
  });
  $('start-list').innerHTML = STARTS.map(s => `
    <button class="start-btn ${s.id === S.startId ? 'sel' : ''}" data-start="${s.id}">
      <div class="sname">${s.icon} ${s.name}</div><div class="ssub">${s.sub}</div>
    </button>`).join('');
  document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => {
    initAudio(); click(); S.startId = b.dataset.start; buildMenu(); updateFlightPlan(); drawWorldMap();
  });
  $('wx-grid').innerHTML = Object.entries(WEATHER).map(([k, w]) => `
    <button class="wx-btn ${k === S.weather ? 'sel' : ''}" data-wx="${k}">
      <span class="wic">${w.icon}</span>${w.name}</button>`).join('');
  document.querySelectorAll('[data-wx]').forEach(b => b.onclick = () => {
    initAudio(); click(); setWeather(b.dataset.wx); buildMenu(); updateFlightPlan();
  });
  $('env-wx').innerHTML = Object.entries(WEATHER).map(([k, w]) =>
    `<button data-envwx="${k}" class="${k === S.weather ? 'sel' : ''}">${w.icon} ${w.name.split(' ')[0]}</button>`).join('');
  document.querySelectorAll('[data-envwx]').forEach(b => b.onclick = () => { setWeather(b.dataset.envwx); buildMenu(); });
}
function setWeather(k) { S.weather = k; applyEnvironment(); }
function fmtClock(h) {
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function setTimeOfDay(h) {
  S.timeOfDay = ((h % 24) + 24) % 24;
  $('tod-slider').value = S.timeOfDay; $('env-tod').value = S.timeOfDay;
  $('tod-clock').textContent = fmtClock(S.timeOfDay);
  $('env-clock').textContent = fmtClock(S.timeOfDay);
  applyEnvironment();
}
function updateFlightPlan() {
  const a = S.spec, start = STARTS.find(s => s.id === S.startId), wx = WEATHER[S.weather];
  $('flight-plan').innerHTML =
    `<div class="fp-dim">FLIGHT PLAN</div>
     <b>${a.name}</b> · ${a.airline}<br>
     Departure: <b>${start.name}</b><br>
     <span class="fp-dim">${start.sub}</span><br>
     Conditions: <b>${wx.icon} ${wx.name}</b> · wind ${fmtHdg(wx.windDir)}°/${wx.windKt} kt · ${fmtClock(S.timeOfDay)} local<br>
     <span class="fp-dim">Rotate at ${a.vRotate} kt · approach ${a.vApproach} kt · Vmo ${a.vmo} kt</span>`;
}

// Stylised world map
let mapMarkers = [];
function drawWorldMap() {
  const c = $('worldmap'), g = c.getContext('2d'), w = c.width, h = c.height;
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#123a24'); grad.addColorStop(0.55, '#1d5233'); grad.addColorStop(1, '#2a6b3e');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  // sea (west) + lake
  g.fillStyle = '#14507e';
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.3, 0);
  g.bezierCurveTo(w * 0.2, h * 0.3, w * 0.34, h * 0.55, w * 0.24, h);
  g.lineTo(0, h); g.closePath(); g.fill();
  g.beginPath(); g.ellipse(w * 0.38, h * 0.82, 52, 30, 0.4, 0, 7); g.fill();
  g.fillStyle = 'rgba(190,225,250,0.75)'; g.font = 'italic 15px Georgia';
  g.fillText('Kavalan Strait', w * 0.05, h * 0.46);
  // mountains north
  g.fillStyle = 'rgba(220,228,235,0.85)';
  for (let i = 0; i < 16; i++) {
    const x = w * 0.42 + i * w * 0.038, y = h * 0.1 + Math.sin(i * 2.3) * 16, s = 17 + (i % 4) * 6;
    g.beginPath(); g.moveTo(x - s, y + s); g.lineTo(x, y - s); g.lineTo(x + s, y + s); g.closePath(); g.fill();
  }
  // city
  g.fillStyle = 'rgba(232,196,110,0.8)';
  for (let i = 0; i < 60; i++) {
    const x = w * 0.66 + (Math.sin(i * 37.7) * 0.5 + 0.5) * w * 0.13;
    const y = h * 0.42 + (Math.cos(i * 53.1) * 0.5 + 0.5) * h * 0.24;
    g.fillRect(x, y, 4, 4);
  }
  g.fillStyle = '#ffe9b0'; g.font = '600 14px Arial'; g.fillText('Kavalan City', w * 0.685, h * 0.4);
  // roads
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(w * 0.52, h * 0.55); g.lineTo(w * 0.7, h * 0.52); g.stroke();
  g.beginPath(); g.moveTo(w * 0.52, h * 0.55); g.quadraticCurveTo(w * 0.72, h * 0.3, w * 0.82, h * 0.2); g.stroke();
  // markers
  mapMarkers = [
    { id: 'rwy36', x: w * 0.52, y: h * 0.55, label: 'RKAV · Kavalan Intl', sub: 'RWY 36/18 · 3,400 m' },
    { id: 'north', x: w * 0.82, y: h * 0.2, label: 'North Field', sub: 'RWY 04/22 · 1,500 m' },
    { id: 'final', x: w * 0.52, y: h * 0.85, label: 'Final RWY 36', sub: '5 NM approach' },
    { id: 'cruise', x: w * 0.2, y: h * 0.72, label: 'In the Air', sub: 'Coastal cruise' },
  ];
  // runway glyph at RKAV
  g.save(); g.translate(w * 0.52, h * 0.55);
  g.fillStyle = '#2c3136'; g.fillRect(-5, -52, 10, 104);
  g.fillStyle = '#fff'; for (let y = -46; y < 50; y += 14) g.fillRect(-1, y, 2, 8);
  g.restore();
  for (const m of mapMarkers) {
    const sel = m.id === S.startId || (m.id === 'rwy36' && ['rwy18', 'gate'].includes(S.startId));
    g.fillStyle = sel ? '#19b5e6' : 'rgba(10,25,40,0.85)';
    g.strokeStyle = sel ? '#fff' : 'rgba(160,210,245,0.8)'; g.lineWidth = 2;
    g.beginPath(); g.arc(m.x, m.y, sel ? 11 : 8, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '700 15px Arial'; g.textAlign = 'left';
    g.fillText('✈ ' + m.label, m.x + 16, m.y - 2);
    g.fillStyle = 'rgba(205,230,248,0.85)'; g.font = '12px Arial';
    g.fillText(m.sub, m.x + 16, m.y + 15);
  }
  g.textAlign = 'left';
}
$('worldmap').addEventListener('click', e => {
  const r = e.target.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * e.target.width;
  const y = (e.clientY - r.top) / r.height * e.target.height;
  let best = null, bd = 1e9;
  for (const m of mapMarkers) { const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; best = m; } }
  if (best && bd < 90) { initAudio(); click(); S.startId = best.id; buildMenu(); updateFlightPlan(); drawWorldMap(); }
});

// ── Flight start / end ───────────────────────────────────────────────────
const TIPS = [
  'Tip: rotate gently at Vr — yank the nose up and the tail (or the stall warning) will object.',
  'Tip: press Z for the autopilot, then set HDG, ALT and SPD in the FCU panel.',
  'Tip: on final, aim for the touchdown-zone bars and keep the PAPI at two white, two red.',
  'Tip: Shift+B sets the parking brake. You will need it released before taxiing.',
  'Tip: press C to cycle cockpit, chase, orbit, wing, tower and flyby cameras.',
  'Tip: flaps and gear add drag — configure early on approach and let the speed settle.',
];
function startFlight() {
  initAudio(); click();
  $('menu').classList.add('hidden');
  $('pause-overlay').classList.add('hidden');
  $('crash-overlay').classList.add('hidden');
  const load = $('loading'); load.classList.remove('hidden');
  $('load-sub').textContent = `${S.spec.name} · ${STARTS.find(s => s.id === S.startId).name} · ${WEATHER[S.weather].name}`;
  $('load-tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  let p = 0;
  const iv = setInterval(() => {
    p = Math.min(100, p + 9 + Math.random() * 15);
    $('load-bar').style.width = p + '%';
    if (p >= 100) {
      clearInterval(iv);
      setTimeout(() => {
        load.classList.add('hidden');
        beginFlight();
      }, 160);
    }
  }, 90);
}
function beginFlight() {
  resetToStart(S.startId);
  snapRenderState();
  camPosSmooth.copy(S.pos).add(new THREE.Vector3(
    -Math.sin(S.heading) * S.spec.length * 1.25,
    S.spec.length * 0.34,
    Math.cos(S.heading) * S.spec.length * 1.25));
  S.mode = 'flying';
  S.cameraMode = S.startId === 'gate' ? 1 : 1;
  S.lookYaw = 0; S.lookPitch = 0;
  $('hud').classList.remove('hidden');
  showCamLabel();
  const a = S.spec;
  if (S.startId === 'gate') say('Parked at Gate A3 — release parking brake (Shift+B) and taxi west', 5);
  else if (S.startId.startsWith('rwy') || S.startId === 'north')
    say(`Cleared for takeoff — full throttle (Shift), rotate at ${a.vRotate} kt`, 5);
  else if (S.startId === 'final') say(`Established on final RWY 36 — land at ${a.vApproach} kt`, 5);
  else say('Airborne over the coast — press Z for autopilot', 5);
  syncApPanel();
}
function toMenu() {
  S.mode = 'menu';
  $('hud').classList.add('hidden');
  $('pause-overlay').classList.add('hidden');
  $('crash-overlay').classList.add('hidden');
  $('menu').classList.remove('hidden');
  resetToStart('gate', false); S.mode = 'menu';
  snapRenderState();
  buildMenu(); updateFlightPlan(); drawWorldMap();
}
function pauseFlight(on) {
  if (on && S.mode === 'flying') {
    S.mode = 'paused';
    $('pause-sub').textContent = `${S.spec.name} · ${Math.round(S.iasKt)} kt · ${Math.round(S.altFt).toLocaleString()} ft · heading ${fmtHdg(headingDeg())}°`;
    $('pause-overlay').classList.remove('hidden');
  } else if (!on && S.mode === 'paused') {
    S.mode = 'flying';
    $('pause-overlay').classList.add('hidden');
  }
}
events.onTouchdown = vy => touchdownSound(vy);
events.onCallout = () => callout();
events.onCrash = reason => {
  crashSound();
  $('crash-sub').textContent = `${reason}. The ${S.spec.name} came to rest at ${Math.round(S.gsKt)} kt ground speed.`;
  setTimeout(() => { if (S.mode === 'crashed') $('crash-overlay').classList.remove('hidden'); }, 1400);
};
$('fly-btn').onclick = startFlight;
$('btn-resume').onclick = () => { click(); pauseFlight(false); };
$('btn-restart').onclick = () => { click(); $('pause-overlay').classList.add('hidden'); beginFlight(); };
$('btn-menu').onclick = () => { click(); toMenu(); };
$('btn-crash-restart').onclick = () => { click(); $('crash-overlay').classList.add('hidden'); beginFlight(); };
$('btn-crash-menu').onclick = () => { click(); toMenu(); };
$('btn-help2').onclick = () => { click(); $('help-overlay').classList.remove('hidden'); };
$('btn-help-close').onclick = () => { click(); $('help-overlay').classList.add('hidden'); };
$('tod-slider').addEventListener('input', e => setTimeOfDay(parseFloat(e.target.value)));
$('env-tod').addEventListener('input', e => setTimeOfDay(parseFloat(e.target.value)));
document.querySelectorAll('[data-tod]').forEach(b => b.onclick = () => { initAudio(); click(); setTimeOfDay(parseFloat(b.dataset.tod)); });

// ── Toolbar / panels ─────────────────────────────────────────────────────
const CAM_NAMES = ['COCKPIT', 'CHASE', 'EXTERNAL ORBIT', 'WING VIEW', 'TOWER VIEW', 'FLYBY'];
function showCamLabel() {
  const el = $('cam-label');
  el.textContent = CAM_NAMES[S.cameraMode] + ' CAMERA';
  el.style.opacity = 1;
  clearTimeout(showCamLabel._t);
  showCamLabel._t = setTimeout(() => el.style.opacity = 0, 1600);
}
function setCamera(m) {
  S.cameraMode = ((m % 6) + 6) % 6;
  S.lookYaw = 0; S.lookPitch = 0;
  if (S.cameraMode === 5) flybyAnchor = null;
  showCamLabel();
}
$('tb-pause').onclick = () => pauseFlight(S.mode === 'flying');
$('tb-cam').onclick = () => { click(); setCamera(S.cameraMode + 1); };
$('tb-ap').onclick = e => { click(); $('ap-panel').classList.toggle('hidden'); $('env-panel').classList.add('hidden'); e.currentTarget.classList.toggle('on'); };
$('tb-env').onclick = e => { click(); $('env-panel').classList.toggle('hidden'); $('ap-panel').classList.add('hidden'); e.currentTarget.classList.toggle('on'); };
$('tb-yoke').onclick = e => toggleMouseYoke(e.currentTarget);
$('tb-sound').onclick = e => { initAudio(); setMuted(!S.muted); e.currentTarget.textContent = S.muted ? '🔇' : '🔊'; };
$('tb-help').onclick = () => $('help-overlay').classList.remove('hidden');
function toggleMouseYoke(btn) {
  S.mouseYoke = !S.mouseYoke;
  $('yoke-cross').style.display = S.mouseYoke ? 'block' : 'none';
  if (btn) btn.classList.toggle('on', S.mouseYoke);
  say(S.mouseYoke ? 'Mouse yoke ON — move mouse to steer (Y to release)' : 'Mouse yoke OFF', 2.5);
}
function syncApPanel() {
  $('ap-master').classList.toggle('on', S.ap.on);
  $('ap-hdg-btn').classList.toggle('on', S.ap.hdg);
  $('ap-alt-btn').classList.toggle('on', S.ap.alt);
  $('ap-spd-btn').classList.toggle('on', S.ap.spd);
  $('ap-hdg-val').textContent = fmtHdg(S.ap.hdgTarget);
  $('ap-alt-val').textContent = S.ap.altTarget;
  $('ap-spd-val').textContent = S.ap.spdTarget;
}
function toggleApMaster() {
  S.ap.on = !S.ap.on;
  if (S.ap.on) {
    if (!S.ap.hdg && !S.ap.alt && !S.ap.spd) { S.ap.hdg = S.ap.alt = S.ap.spd = true; }
    S.ap.hdgTarget = Math.round(headingDeg()) || 360;
    S.ap.altTarget = Math.max(1000, Math.round(S.altFt / 100) * 100);
    S.ap.spdTarget = clamp(Math.round(S.iasKt / 5) * 5, 90, 320);
    say('Autopilot engaged', 2.2); beep(880, 0.1, 0.06);
  } else { say('Autopilot disconnected', 2.2); beep(587, 0.14, 0.06); }
  syncApPanel();
}
$('ap-master').onclick = () => { initAudio(); toggleApMaster(); };
$('ap-hdg-btn').onclick = () => { S.ap.hdg = !S.ap.hdg; if (S.ap.hdg) S.ap.on = true; syncApPanel(); click(); };
$('ap-alt-btn').onclick = () => { S.ap.alt = !S.ap.alt; if (S.ap.alt) S.ap.on = true; syncApPanel(); click(); };
$('ap-spd-btn').onclick = () => { S.ap.spd = !S.ap.spd; if (S.ap.spd) S.ap.on = true; syncApPanel(); click(); };
document.querySelectorAll('.knob button').forEach(b => b.onclick = () => {
  const d = parseInt(b.dataset.d);
  if (b.dataset.k === 'hdg') S.ap.hdgTarget = ((S.ap.hdgTarget + d - 1 + 360) % 360) + 1;
  if (b.dataset.k === 'alt') S.ap.altTarget = clamp(S.ap.altTarget + d, 500, 41000);
  if (b.dataset.k === 'spd') S.ap.spdTarget = clamp(S.ap.spdTarget + d, 80, 340);
  click(); syncApPanel();
});

// ── Input ────────────────────────────────────────────────────────────────
const keys = new Set();
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  initAudio();
  if (S.mode === 'menu') { if (k === 'enter') startFlight(); return; }
  switch (k) {
    case 'escape':
      if (!$('help-overlay').classList.contains('hidden')) $('help-overlay').classList.add('hidden');
      else if (!$('ap-panel').classList.contains('hidden') || !$('env-panel').classList.contains('hidden')) {
        $('ap-panel').classList.add('hidden'); $('env-panel').classList.add('hidden');
      } else pauseFlight(S.mode === 'flying');
      break;
    case 'p': pauseFlight(S.mode === 'flying'); break;
    case 'h': $('help-overlay').classList.toggle('hidden'); break;
    case 'c': setCamera(S.cameraMode + (e.shiftKey ? -1 : 1)); break;
    case 'z': toggleApMaster(); break;
    case 'y': toggleMouseYoke($('tb-yoke')); break;
    case 'm': setMuted(!S.muted); $('tb-sound').textContent = S.muted ? '🔇' : '🔊'; break;
    case 'l': S.lights = !S.lights; say(S.lights ? 'Lights ON' : 'Lights OFF', 1.6); break;
    case 't':
      S.simRate = S.simRate === 1 ? 2 : S.simRate === 2 ? 4 : 1;
      say(`Sim rate ${S.simRate}×`, 1.6); break;
    case 'r': if (S.mode === 'flying' || S.mode === 'crashed') { $('crash-overlay').classList.add('hidden'); beginFlight(); } break;
    case 'g':
      if (S.spec.kind === 'prop') say('Cessna 172 has fixed landing gear', 2.2);
      else if (S.onGround && S.gearTarget === 1) say('Gear lever locked — weight on wheels', 2.2);
      else {
        S.gearTarget = S.gearTarget > 0.5 ? 0 : 1;
        say(S.gearTarget ? 'Gear DOWN' : 'Gear UP', 1.8); click();
      }
      break;
    case 'f': {
      const max = S.spec.flaps.length - 1;
      S.flapsIdx = clamp(S.flapsIdx + (e.shiftKey ? -1 : 1), 0, max);
      S.flapsPos = 0.25;
      say(`Flaps ${S.spec.flaps[S.flapsIdx]}°`, 1.6); click();
      break;
    }
    case 'b':
      if (e.shiftKey) {
        S.parkingBrake = !S.parkingBrake;
        say(S.parkingBrake ? 'Parking brake SET' : 'Parking brake RELEASED', 2); click();
      } else S.brakes = true;
      break;
    case '/': S.spoilers = !S.spoilers; say(S.spoilers ? 'Spoilers DEPLOYED' : 'Spoilers retracted', 1.6); break;
    case '1': S.throttle = 0; break;
    case '2': S.throttle = 0.5; break;
    case '3': S.throttle = 0.85; break;
    case '4': S.throttle = 1; say('TOGA thrust', 1.6); break;
  }
});
addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === 'b') S.brakes = false;
});
let mouseYokeVec = { pitch: 0, roll: 0 };
let dragging = false, lastMX = 0, lastMY = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  initAudio(); dragging = true; lastMX = e.clientX; lastMY = e.clientY;
});
addEventListener('pointerup', () => dragging = false);
addEventListener('pointermove', e => {
  if (S.mouseYoke && S.mode === 'flying') {
    const dx = (e.clientX / innerWidth - 0.5) * 2, dy = (e.clientY / innerHeight - 0.5) * 2;
    const dead = v => Math.abs(v) < 0.06 ? 0 : v;
    mouseYokeVec = { pitch: clamp(dead(dy) * 1.7, -1, 1), roll: clamp(dead(dx) * 1.7, -1, 1) };
    const cross = $('yoke-cross');
    cross.style.left = e.clientX + 'px'; cross.style.top = e.clientY + 'px';
  }
  if (!dragging || S.mode === 'menu') return;
  const dx = e.clientX - lastMX, dy = e.clientY - lastMY;
  lastMX = e.clientX; lastMY = e.clientY;
  if (S.cameraMode === 2) {
    S.orbitYaw -= dx * 0.006;
    S.orbitPitch = clamp(S.orbitPitch + dy * 0.005, -0.15, 1.25);
  } else {
    S.lookYaw = clamp(S.lookYaw - dx * 0.005, -2.6, 2.6);
    S.lookPitch = clamp(S.lookPitch - dy * 0.004, -1.1, 1.1);
  }
});
addEventListener('wheel', e => {
  if (S.mode === 'menu') return;
  S.camDist = clamp(S.camDist * (e.deltaY > 0 ? 1.12 : 0.89), 0.4, 3);
}, { passive: true });
renderer.domElement.addEventListener('dblclick', () => { S.lookYaw = 0; S.lookPitch = 0; });

function pollInput(dt) {
  const has = (...ks) => ks.some(k => keys.has(k));
  let pitch = (has('arrowdown', 's') ? 1 : 0) - (has('arrowup', 'w') ? 1 : 0);
  let roll = (has('arrowright', 'd') ? 1 : 0) - (has('arrowleft', 'a') ? 1 : 0);
  const rudder = (has('e') ? 1 : 0) - (has('q') ? 1 : 0);
  if (S.mouseYoke && pitch === 0 && roll === 0) { pitch = mouseYokeVec.pitch; roll = mouseYokeVec.roll; }
  const smoothIn = (cur, target) => lerp(cur, target, 1 - Math.exp(-dt * 7));
  S.input.pitch = smoothIn(S.input.pitch, pitch);
  S.input.roll = smoothIn(S.input.roll, roll);
  S.input.rudder = smoothIn(S.input.rudder, rudder);
  if (has('shift')) S.throttle = clamp(S.throttle + dt * 0.5, 0, 1);
  if (has('control')) S.throttle = clamp(S.throttle - dt * 0.5, 0, 1);
  if (has('+', '=')) S.throttle = clamp(S.throttle + dt * 0.5, 0, 1);
  if (has('-', '_')) S.throttle = clamp(S.throttle - dt * 0.5, 0, 1);
  if (has('end')) S.trim = clamp(S.trim + dt * 0.55, -1, 1);
  if (has('home')) S.trim = clamp(S.trim - dt * 0.55, -1, 1);
  S.brakes = keys.has('b') && !keys.has('shift');
}

// ── Cameras ──────────────────────────────────────────────────────────────
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const camPosSmooth = new THREE.Vector3(700, 160, 900);
let flybyAnchor = null, menuAngle = 0;
function updateCamera(dt, t) {
  const spec = S.spec, L = spec.length;
  player.group.position.copy(R.pos);
  player.group.quaternion.copy(R.quat);
  player.parts.panel.visible = S.cameraMode === 0 && S.mode !== 'menu';

  if (S.mode === 'menu') {
    menuAngle += dt * 0.045;
    const cx = 430, cz = -80;
    camera.position.set(cx + Math.cos(menuAngle) * 980, 300 + Math.sin(t * 0.07) * 50, cz + Math.sin(menuAngle) * 980);
    camera.lookAt(160, 10, -120);
    camera.fov = lerp(camera.fov, 55, dt * 2); camera.updateProjectionMatrix();
    return;
  }
  const q = R.quat;
  const fwd = _v3.set(Math.sin(R.heading) * Math.cos(R.pitch), Math.sin(R.pitch),
    -Math.cos(R.heading) * Math.cos(R.pitch));
  let targetFov = 62, nearTarget = 2;
  switch (S.cameraMode) {
    case 0: { // cockpit, left seat
      const eye = new THREE.Vector3(spec.kind === 'jet' ? -0.82 : 0, spec.radius * 0.58, -L * 0.355);
      camera.position.copy(R.pos).add(eye.applyQuaternion(q));
      nearTarget = 0.2;
      const look = new THREE.Vector3(Math.sin(S.lookYaw), Math.tan(S.lookPitch) - 0.045, -Math.cos(S.lookYaw))
        .normalize().applyQuaternion(q);
      camera.lookAt(_v1.copy(camera.position).add(look));
      targetFov = 68;
      break;
    }
    case 1: { // chase
      const dist = L * 1.25 * S.camDist;
      const back = new THREE.Vector3(Math.sin(R.heading + S.lookYaw), 0, -Math.cos(R.heading + S.lookYaw));
      _v1.copy(R.pos).addScaledVector(back, -dist);
      _v1.y = R.pos.y + L * 0.34 * S.camDist + S.lookPitch * -dist * 0.7;
      _v1.y = Math.max(_v1.y, terrainHeight(_v1.x, _v1.z) + 2.2);
      if (camPosSmooth.distanceTo(_v1) > dist * 2.6) camPosSmooth.copy(_v1);
      else camPosSmooth.lerp(_v1, 1 - Math.exp(-dt * 4.2));
      camera.position.copy(camPosSmooth);
      camera.lookAt(_v2.copy(R.pos).addScaledVector(fwd, L * 0.7).add(_v1.set(0, L * 0.06, 0)));
      break;
    }
    case 2: { // orbit
      const dist = L * 1.5 * S.camDist;
      const yaw = R.heading + Math.PI + S.orbitYaw;
      camera.position.set(
        R.pos.x + Math.sin(yaw) * Math.cos(S.orbitPitch) * dist,
        Math.max(R.pos.y + Math.sin(S.orbitPitch) * dist, terrainHeight(R.pos.x, R.pos.z) + 2),
        R.pos.z - Math.cos(yaw) * Math.cos(S.orbitPitch) * dist);
      camera.lookAt(R.pos);
      break;
    }
    case 3: { // wing view
      const eye = new THREE.Vector3(spec.span * 0.16, spec.radius * 0.95, spec.wingZ + 2.4);
      camera.position.copy(R.pos).add(eye.applyQuaternion(q));
      nearTarget = 0.5;
      const look = new THREE.Vector3(0.85, -0.16, -0.5).normalize().applyQuaternion(q);
      camera.lookAt(_v1.copy(camera.position).add(look));
      targetFov = 66;
      break;
    }
    case 4: { // tower
      camera.position.set(430, 64, 620);
      camera.lookAt(R.pos);
      const d = camera.position.distanceTo(R.pos);
      targetFov = clamp(2400 / Math.max(d, 60), 9, 55);
      break;
    }
    case 5: { // flyby
      if (!flybyAnchor || S.pos.distanceTo(flybyAnchor) < 60 ||
          _v1.copy(S.pos).sub(flybyAnchor).dot(fwd) > 260) {
        flybyAnchor = R.pos.clone().addScaledVector(fwd, 950);
        flybyAnchor.x += Math.cos(R.heading) * 130;
        flybyAnchor.z += Math.sin(R.heading) * 130;
        flybyAnchor.y = Math.max(R.pos.y + 12, terrainHeight(flybyAnchor.x, flybyAnchor.z) + 16);
      }
      camera.position.copy(flybyAnchor);
      camera.lookAt(R.pos);
      targetFov = 46;
      break;
    }
  }
  targetFov += clamp((S.iasKt - 220) / 60, 0, 5);
  let projDirty = false;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 3));
    projDirty = true;
  }
  if (Math.abs(camera.near - nearTarget) > 0.01) { camera.near = nearTarget; projDirty = true; }
  if (projDirty) camera.updateProjectionMatrix();
}

// ── HUD ──────────────────────────────────────────────────────────────────
function buildEngineRows() {
  for (const k in hudCache) delete hudCache[k]; // rows are rebuilt below
  const jet = S.spec.kind === 'jet';
  $('eng-title').textContent = jet ? 'ENGINES · N1 %' : 'ENGINE · RPM';
  $('n1-rows').innerHTML = Array.from({ length: S.spec.engines }, (_, i) => `
    <div class="n1-row"><span class="n1-lab">${jet ? 'ENG ' + (i + 1) : 'PROP'}</span>
    <div class="n1-bar"><div class="n1-fill" id="n1-fill-${i}"></div></div>
    <span class="n1-val" id="n1-val-${i}">—</span></div>`).join('');
}
const pfdCtx = $('pfd').getContext('2d'), ndCtx = $('nd').getContext('2d');
let hudLastDom = 0, instrDpr = 0;
const hudCache = {};
function hudText(id, val) {
  if (hudCache[id] === val) return;
  hudCache[id] = val; $(id).textContent = val;
}
function hudStyle(id, prop, val) {
  const k = id + ':' + prop;
  if (hudCache[k] === val) return;
  hudCache[k] = val; $(id).style[prop] = val;
}
function updateHUD() {
  const nowMs = performance.now();
  // Instruments every frame (throttling made the ND twitch), backed at
  // device-pixel resolution so they stay sharp on scaled displays.
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (dpr !== instrDpr) {
    instrDpr = dpr;
    for (const [id, sz] of [['pfd', 352], ['nd', 300]]) {
      const c = $(id); c.width = Math.round(sz * dpr); c.height = Math.round(sz * dpr);
    }
  }
  pfdCtx.setTransform(dpr, 0, 0, dpr, 0, 0); drawPFD(pfdCtx, 352, 352);
  ndCtx.setTransform(dpr, 0, 0, dpr, 0, 0); drawND(ndCtx, 300, 300);
  if (nowMs - hudLastDom < 110) return;
  hudLastDom = nowMs;
  const jet = S.spec.kind === 'jet';
  for (let i = 0; i < S.spec.engines; i++) {
    hudStyle('n1-fill-' + i, 'width', clamp(S.n1 * 100, 0, 100).toFixed(1) + '%');
    hudText('n1-val-' + i, jet ? (S.n1 * 100).toFixed(1) : String(Math.round(S.n1 * 2400)));
  }
  hudStyle('throttle-fill', 'width', (S.throttle * 100).toFixed(1) + '%');
  hudText('throttle-val', S.throttle < 0.02 ? 'IDLE' :
    S.throttle > 0.97 ? 'TOGA' : Math.round(S.throttle * 100) + '%');
  hudText('sys-flaps', S.flapsIdx === 0 ? 'UP' : S.spec.flaps[S.flapsIdx] + '°');
  hudText('sys-gear', !jet ? 'FIXED' :
    S.gearPos > 0.95 ? 'DOWN' : S.gearPos < 0.05 ? 'UP' : 'TRANSIT');
  hudText('sys-trim', (S.trim >= 0 ? '+' : '') + (S.trim * 10).toFixed(1));
  hudText('sys-fuel', Math.round(S.fuelKg).toLocaleString() + ' kg');
  hudText('sys-aoa', S.aoaDeg.toFixed(1) + '°');
  hudText('sys-g', S.gForce.toFixed(2));
  const ind = (id, cls, txt) => {
    if (hudCache[id + ':cls'] !== cls) { hudCache[id + ':cls'] = cls; $(id).className = cls; }
    if (txt != null) hudText(id, txt);
  };
  ind('ind-gear', 'ind' + (S.gearPos > 0.95 ? ' on' : S.gearPos > 0.05 ? ' warn' : ''));
  ind('ind-brake', 'ind' + ((S.brakes || S.parkingBrake) ? ' warn' : ''),
    S.parkingBrake ? 'PARK BRK' : 'BRAKE');
  ind('ind-spoil', 'ind' + (S.spoilerPos > 0.5 ? ' warn' : ''));
  ind('ind-ap', 'ind' + (S.ap.on ? ' on' : ''));
  const showMsg = performance.now() / 1000 < S.messageUntil;
  hudText('message', showMsg ? S.message : '');
  hudStyle('message', 'opacity', showMsg ? '1' : '0');
  const warn = S.stall ? 'STALL' : S.gpws || S.warning;
  hudStyle('big-warning', 'display', warn && S.mode === 'flying' ? 'block' : 'none');
  hudText('big-warning', warn || '');
  hudText('simrate', S.simRate > 1 ? `SIM ${S.simRate}×` : '');
}

// ── Main loop ────────────────────────────────────────────────────────────
// Physics runs at a fixed 60 Hz; rendering interpolates between the last
// two physics states. Without this, motion advances in 16.7 ms steps
// regardless of display refresh (120/144 Hz panels repeat frames
// unevenly, 50/75 Hz beat against it) — the classic judder users
// describe as screen tearing.
const FIXED = 1 / 60;
let lastT = performance.now(), accum = 0, fpsCount = 0, fpsT = performance.now();
let prevState = null, renderAlpha = 1;
const R = { pos: S.pos.clone(), heading: S.heading, pitch: S.pitch, bank: S.bank,
            quat: new THREE.Quaternion() };
function captureState() {
  return { pos: S.pos.clone(), heading: S.heading, pitch: S.pitch, bank: S.bank };
}
function snapRenderState() { prevState = captureState(); renderAlpha = 1; }
const _euler = new THREE.Euler();
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function computeRenderState() {
  if (!prevState || S.mode !== 'flying' || renderAlpha >= 1) {
    R.pos.copy(S.pos); R.heading = S.heading; R.pitch = S.pitch; R.bank = S.bank;
  } else {
    R.pos.lerpVectors(prevState.pos, S.pos, renderAlpha);
    R.heading = angleLerp(prevState.heading, S.heading, renderAlpha);
    R.pitch = lerp(prevState.pitch, S.pitch, renderAlpha);
    R.bank = lerp(prevState.bank, S.bank, renderAlpha);
  }
  _euler.set(R.pitch, -R.heading, -R.bank, 'YXZ');
  R.quat.setFromEuler(_euler);
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  const t = now / 1000;
  if (S.mode === 'flying') {
    pollInput(dt);
    accum += dt * S.simRate;
    let steps = 0;
    while (accum >= FIXED && steps < 16) {
      prevState = captureState();
      stepPhysics(FIXED);
      accum -= FIXED; steps++;
    }
    if (steps === 16) accum = 0;
    renderAlpha = clamp(accum / FIXED, 0, 1);
  } else if (S.mode === 'crashed') {
    prevState = captureState();
    stepPhysics(dt);
    renderAlpha = 1;
  } else {
    renderAlpha = 1;
  }
  computeRenderState();
  // AI traffic circling the field
  {
    const a = t * 0.045, Rr = 5200;
    aiPlane.group.position.set(Math.cos(a) * Rr, 640 + Math.sin(t * 0.11) * 40, Math.sin(a) * Rr);
    aiPlane.group.rotation.set(0, -a - Math.PI, 0.32, 'YXZ');
  }
  updateWorld(dt, t, R.pos);
  updateCamera(dt, t);
  updateAircraftModel(player, dt, t);
  if (S.mode !== 'menu') updateHUD();
  updateAudio();
  renderer.render(scene, camera);
  fpsCount++;
  if (now - fpsT > 600) {
    hudText('fps', Math.round(fpsCount * 1000 / (now - fpsT)) + ' FPS');
    fpsCount = 0; fpsT = now;
  }
}

// ── Boot ─────────────────────────────────────────────────────────────────
if (params.get('aircraft') && AIRCRAFT[params.get('aircraft')]) S.aircraftId = params.get('aircraft');
if (params.get('weather') && WEATHER[params.get('weather')]) S.weather = params.get('weather');
if (params.get('tod')) S.timeOfDay = parseFloat(params.get('tod'));
if (params.get('start') && STARTS.some(s => s.id === params.get('start'))) S.startId = params.get('start');
setAircraft(S.aircraftId);
buildMenu();
setTimeOfDay(S.timeOfDay);
updateFlightPlan();
drawWorldMap();
resetToStart('gate', false); S.mode = 'menu';
syncApPanel();
requestAnimationFrame(loop);

// ── Debug / autotest hook ────────────────────────────────────────────────
function snapshot() {
  return {
    mode: S.mode, aircraft: S.aircraftId, start: S.startId,
    iasKt: +S.iasKt.toFixed(1), gsKt: +S.gsKt.toFixed(1),
    altFt: Math.round(S.altFt), radioAltFt: Math.round(S.radioAltFt),
    vsFpm: Math.round(S.vsFpm), heading: Math.round(headingDeg()),
    pitchDeg: +(S.pitch * R2D).toFixed(1), bankDeg: +(S.bank * R2D).toFixed(1),
    aoaDeg: +S.aoaDeg.toFixed(1), onGround: S.onGround, crashed: S.crashed,
    stall: S.stall, throttle: +S.throttle.toFixed(2), n1: +S.n1.toFixed(2),
    gearPos: +S.gearPos.toFixed(2), flapsIdx: S.flapsIdx,
    pos: S.pos.toArray().map(v => Math.round(v)),
    touchdownVs: S.touchdownVs == null ? null : Math.round(S.touchdownVs),
    renderAlpha: +renderAlpha.toFixed(3),
    renderPos: R.pos.toArray().map(v => +v.toFixed(2)),
  };
}
window.__sim = {
  S, snapshot, setCamera, setTimeOfDay, setWeather,
  renderState: () => ({ alpha: renderAlpha, pos: R.pos.toArray(),
    heading: R.heading, pitch: R.pitch, bank: R.bank }),
  start(startId = S.startId, aircraftId) {
    if (aircraftId && aircraftId !== S.aircraftId) setAircraft(aircraftId);
    S.startId = startId;
    $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
    beginFlight();
    return snapshot();
  },
  step(seconds, script) {
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) { if (script) script(i / 60, S); stepPhysics(FIXED); }
    return snapshot();
  },
};
if (params.get('autostart') || params.get('autotest')) {
  const test = params.get('autotest');
  window.__sim.start(params.get('autostart') || S.startId);
  if (params.get('camera')) setCamera(parseInt(params.get('camera')));
  if (test === 'takeoff') {
    S.throttle = 1;
    const out = window.__sim.step(80, (t, s) => {
      if (s.iasKt > s.spec.vRotate - 4 && s.radioAltFt < 400)
        s.input.pitch = clamp((11 - s.pitch * R2D) / 9, -0.4, 0.85);
      else if (s.radioAltFt >= 400) s.input.pitch = clamp((6 - s.pitch * R2D) / 9, -0.5, 0.6);
      if (s.radioAltFt > 60 && s.gearTarget === 1 && s.spec.kind === 'jet') s.gearTarget = 0;
      if (s.iasKt > 185 && s.flapsIdx > 0) s.flapsIdx = 0;
      s.input.roll = clamp(-s.bank * R2D / 14, -0.6, 0.6);
    });
    $('debug-out').textContent = 'AUTOTEST_TAKEOFF ' + JSON.stringify(out);
  } else if (test === 'landing') {
    const out = window.__sim.step(150, (t, s) => {
      // simple autoland: track glidepath to touchdown z=1320, centreline x=0
      const dist = Math.max(s.pos.z - 1320, 1);
      const targetAltM = Math.tan(3 * D2R) * dist;
      const altErr = targetAltM - s.pos.y;
      s.input.pitch = clamp(altErr / 90 - s.vsFpm / 2600, -0.55, 0.7);
      if (s.radioAltFt < 45) { s.input.pitch = clamp((4.5 - s.pitch * R2D) / 8, -0.2, 0.6); s.throttle = Math.max(0, s.throttle - 0.012); }
      else s.throttle = clamp(s.throttle + (s.spec.vApproach - s.iasKt) / 900, 0.05, 0.85);
      s.input.roll = clamp((-s.pos.x * 0.012) - s.bank * R2D / 12, -0.7, 0.7);
      if (s.onGround) { s.brakes = true; s.throttle = 0; s.input.pitch = 0; }
    });
    $('debug-out').textContent = 'AUTOTEST_LANDING ' + JSON.stringify(out);
  } else {
    $('debug-out').textContent = 'AUTOSTART ' + JSON.stringify(snapshot());
  }
  document.title = 'SIM_READY';
}
