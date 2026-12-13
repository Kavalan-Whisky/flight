import { S, headingDeg } from './state.js';
import { clamp, R2D, fmtHdg, WAYPOINTS, angDiff } from './config.js';

// Glass-cockpit PFD + ND drawn on 2D canvases (MSFS airliner style).
export function drawPFD(ctx, w, h) {
  const cx = w / 2, cy = h * 0.46;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0a0d11'; ctx.fillRect(0, 0, w, h);
  const pitchDeg = S.pitch * R2D, bankDeg = S.bank * R2D;
  const pxPerDeg = h / 62;

  // ── Attitude ball ──
  ctx.save();
  ctx.beginPath(); ctx.rect(w * 0.21, h * 0.07, w * 0.58, h * 0.72); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-S.bank);
  ctx.translate(0, pitchDeg * pxPerDeg);
  const grad = ctx.createLinearGradient(0, -h, 0, 0);
  grad.addColorStop(0, '#0d4f9e'); grad.addColorStop(1, '#2f8fe8');
  ctx.fillStyle = grad; ctx.fillRect(-w, -h * 1.6, w * 2, h * 1.6);
  const gnd = ctx.createLinearGradient(0, 0, 0, h);
  gnd.addColorStop(0, '#8a5a28'); gnd.addColorStop(1, '#4f3010');
  ctx.fillStyle = gnd; ctx.fillRect(-w, 0, w * 2, h * 1.6);
  ctx.fillStyle = '#fff'; ctx.fillRect(-w, -1.5, w * 2, 3);
  ctx.font = `600 ${h * 0.035}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let p = -30; p <= 30; p += 5) {
    if (p === 0) continue;
    const y = -p * pxPerDeg, len = p % 10 === 0 ? w * 0.11 : w * 0.055;
    ctx.fillRect(-len, y - 1, len * 2, 2);
    if (p % 10 === 0) { ctx.fillText(Math.abs(p), -len - w * 0.045, y); ctx.fillText(Math.abs(p), len + w * 0.045, y); }
  }
  ctx.restore();
  // roll scale
  ctx.save(); ctx.translate(cx, cy);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const r1 = h * 0.335, r2 = r1 + (a % 30 === 0 ? h * 0.028 : h * 0.016);
    const th = (a - 90) * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(Math.cos(th) * r1, Math.sin(th) * r1);
    ctx.lineTo(Math.cos(th) * r2, Math.sin(th) * r2); ctx.stroke();
  }
  ctx.rotate(-S.bank);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.335); ctx.lineTo(-h * 0.02, -h * 0.3); ctx.lineTo(h * 0.02, -h * 0.3);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // fixed aircraft symbol + flight director
  ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.17, cy); ctx.lineTo(cx - w * 0.06, cy); ctx.lineTo(cx - w * 0.06, cy + h * 0.035);
  ctx.moveTo(cx + w * 0.17, cy); ctx.lineTo(cx + w * 0.06, cy); ctx.lineTo(cx + w * 0.06, cy + h * 0.035);
  ctx.stroke();
  ctx.fillStyle = '#ffe600'; ctx.fillRect(cx - 3, cy - 3, 6, 6);
  if (S.ap.on) {
    ctx.strokeStyle = '#ff4fd8'; ctx.lineWidth = 3;
    const fdPitch = clamp((S.ap.alt ? clamp((S.ap.altTarget - S.altFt) * 5.5, -1700, 1700) - S.vsFpm : 0) / 60, -30, 30);
    const fdBank = S.ap.hdg ? clamp(angDiff(S.ap.hdgTarget, headingDeg()) * 1.1, -25, 25) - bankDeg : 0;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.13, cy - fdPitch + fdBank * 0.8);
    ctx.lineTo(cx + w * 0.13, cy - fdPitch - fdBank * 0.8);
    ctx.moveTo(cx + fdBank * 1.4, cy - h * 0.13); ctx.lineTo(cx + fdBank * 1.4, cy + h * 0.13);
    ctx.stroke();
  }
  // FMA strip
  ctx.fillStyle = 'rgba(5,10,16,0.85)'; ctx.fillRect(w * 0.21, 0, w * 0.58, h * 0.062);
  ctx.fillStyle = '#39d353'; ctx.font = `700 ${h * 0.04}px Arial`; ctx.textAlign = 'center';
  const fma = S.ap.on
    ? `${S.ap.spd ? 'SPD' : 'MAN'}   ${S.ap.hdg ? 'HDG ' + fmtHdg(S.ap.hdgTarget) : 'ROLL'}   ${S.ap.alt ? 'ALT ' + S.ap.altTarget : 'V/S'}`
    : (S.onGround ? 'GROUND' : 'MANUAL FLIGHT');
  ctx.fillText(fma, cx, h * 0.045);

  tape(ctx, w * 0.015, h * 0.07, w * 0.175, h * 0.72, S.iasKt, 5, 20, v => Math.round(v),
    { vmo: S.spec.vmo, stall: S.spec.vStall * (1 - S.flapsIdx * 0.09), label: 'KT' });
  tape(ctx, w * 0.81, h * 0.07, w * 0.175, h * 0.72, S.altFt, 20, 100, v => Math.round(v),
    { label: 'FT', target: S.ap.alt ? S.ap.altTarget : null });
  drawAoA(ctx, w, h);
  // VS readout
  ctx.fillStyle = '#0a0d11'; ctx.fillRect(w * 0.81, h * 0.8, w * 0.175, h * 0.07);
  ctx.strokeStyle = '#5a646e'; ctx.strokeRect(w * 0.81, h * 0.8, w * 0.175, h * 0.07);
  ctx.fillStyle = Math.abs(S.vsFpm) > 2500 && S.radioAltFt < 1500 ? '#ff5040' : '#7ee787';
  ctx.font = `700 ${h * 0.042}px Arial`; ctx.textAlign = 'center';
  ctx.fillText(`${S.vsFpm >= 0 ? '+' : ''}${Math.round(S.vsFpm / 50) * 50}`, w * 0.897, h * 0.845);
  ctx.fillStyle = '#9fb3c8'; ctx.font = `600 ${h * 0.03}px Arial`;
  ctx.fillText(`M ${S.mach.toFixed(2)}`, w * 0.1, h * 0.845);
  ctx.fillText(`RA ${Math.round(S.radioAltFt)}`, w * 0.1, h * 0.895);
  // heading strip
  const hy = h * 0.885, hh = h * 0.1;
  ctx.save();
  ctx.beginPath(); ctx.rect(w * 0.21, hy, w * 0.58, hh); ctx.clip();
  ctx.fillStyle = '#10151c'; ctx.fillRect(w * 0.21, hy, w * 0.58, hh);
  const hdg = headingDeg(), pxPerDegH = w * 0.58 / 70;
  ctx.fillStyle = '#fff'; ctx.font = `700 ${h * 0.04}px Arial`; ctx.textAlign = 'center';
  for (let d = -40; d <= 40; d += 5) {
    const val = Math.round((hdg + d) / 5) * 5;
    const x = cx + (val - hdg) * pxPerDegH + angDiff(val, hdg) * 0; // val-hdg small near wrap handled below
    const xx = cx + angDiff(val, hdg) * pxPerDegH;
    void x;
    ctx.fillRect(xx - 1, hy + hh * 0.62, 2, hh * 0.3);
    if (val % 30 === 0) ctx.fillText(fmtHdg(val).slice(0, 2), xx, hy + hh * 0.38);
  }
  if (S.ap.hdg) {
    const bx = cx + clamp(angDiff(S.ap.hdgTarget, hdg), -35, 35) * pxPerDegH;
    ctx.fillStyle = '#ff4fd8';
    ctx.beginPath(); ctx.moveTo(bx, hy + 2); ctx.lineTo(bx - 7, hy + hh * 0.34); ctx.lineTo(bx + 7, hy + hh * 0.34);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#0a0d11'; ctx.fillRect(cx - w * 0.055, hy - h * 0.012, w * 0.11, h * 0.055);
  ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 2; ctx.strokeRect(cx - w * 0.055, hy - h * 0.012, w * 0.11, h * 0.055);
  ctx.fillStyle = '#fff'; ctx.font = `700 ${h * 0.045}px Arial`; ctx.textAlign = 'center';
  ctx.fillText(fmtHdg(hdg), cx, hy + h * 0.033);
  // warnings inside PFD
  if (S.warning || S.gpws) {
    ctx.fillStyle = 'rgba(160,10,10,0.88)';
    ctx.fillRect(cx - w * 0.2, h * 0.13, w * 0.4, h * 0.075);
    ctx.fillStyle = '#fff'; ctx.font = `800 ${h * 0.048}px Arial`;
    ctx.fillText(S.warning || S.gpws, cx, h * 0.185);
  }
}

// ── AoA indicator (攻角指示器) ─────────────────────────────────────────────
// Vertical gauge on the left edge of the attitude ball, MSFS/A320 style.
// Bands are tied to the flight model's critical AoA for the current
// aircraft + flap setting: green = normal, amber = approaching stall,
// red = at/past critical AoA. Display value is smoothed so turbulence
// doesn't make the needle buzz.
const aoaDisp = { v: null, t: 0 };
function drawAoA(ctx, w, h) {
  const now = performance.now() / 1000;
  const dt = Math.min(0.1, Math.max(0, now - aoaDisp.t));
  aoaDisp.t = now;
  if (aoaDisp.v === null || Math.abs(S.aoaDeg - aoaDisp.v) > 25) aoaDisp.v = S.aoaDeg;
  else aoaDisp.v += (S.aoaDeg - aoaDisp.v) * (1 - Math.exp(-dt * 9));
  const aoa = aoaDisp.v;

  const crit = (S.spec.kind === 'jet' ? 15.5 : 16.5) + S.flapsIdx * 0.6;
  const LO = -5, HI = 20;                       // gauge scale, degrees
  const x = w * 0.206, gw = w * 0.032;          // gauge column
  const yT = h * 0.16, yB = h * 0.72;           // top/bottom of scale
  const yOf = v => yB - (clamp(v, LO, HI) - LO) / (HI - LO) * (yB - yT);

  // backing
  ctx.fillStyle = 'rgba(5,10,16,0.82)';
  ctx.fillRect(x - w * 0.008, yT - h * 0.055, gw + w * 0.045, (yB - yT) + h * 0.13);
  ctx.strokeStyle = 'rgba(120,150,180,0.45)'; ctx.lineWidth = 1;
  ctx.strokeRect(x - w * 0.008, yT - h * 0.055, gw + w * 0.045, (yB - yT) + h * 0.13);

  // colour bands (drawn bottom-up: green, amber, red)
  const band = (v0, v1, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, yOf(v1), gw, Math.max(0, yOf(v0) - yOf(v1)));
  };
  band(LO, crit - 4, '#1d9e4b');
  band(crit - 4, crit, '#ffb000');
  band(crit, HI, '#e02020');

  // ticks + labels every 5°
  ctx.font = `600 ${h * 0.03}px Arial`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (let v = 0; v <= 20; v += 5) {
    const yy = yOf(v);
    ctx.fillStyle = '#fff'; ctx.fillRect(x, yy - 1, gw, 2);
    ctx.fillStyle = '#cfe0ee'; ctx.fillText(String(v), x + gw + w * 0.008, yy);
  }
  // critical-AoA marker line
  ctx.fillStyle = '#fff'; ctx.fillRect(x - w * 0.006, yOf(crit) - 1.5, gw + w * 0.012, 3);

  // needle: white triangle + line at current AoA, red when stalled
  const ny = yOf(aoa);
  ctx.fillStyle = S.stall ? '#ff4030' : '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.002, ny);
  ctx.lineTo(x - w * 0.032, ny - h * 0.022);
  ctx.lineTo(x - w * 0.032, ny + h * 0.022);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(x, ny - 1.5, gw, 3);

  // label + digital readout
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb3c8'; ctx.font = `700 ${h * 0.032}px Arial`;
  ctx.fillText('AOA', x + gw + w * 0.008, yT - h * 0.03);
  ctx.fillStyle = S.stall ? '#ff5040' : aoa > crit - 4 ? '#ffb000' : '#7ee787';
  ctx.font = `800 ${h * 0.038}px Arial`;
  ctx.fillText(`${aoa.toFixed(1)}°`, x + gw + w * 0.008, yB + h * 0.04);
}

function tape(ctx, x, y, w, h, value, minor, major, fmt, opts = {}) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = 'rgba(8,12,18,0.88)'; ctx.fillRect(x, y, w, h);
  const pxPerUnit = h / (major * 6.4);
  const cy = y + h / 2;
  ctx.font = `600 ${h * 0.045}px Arial`; ctx.textBaseline = 'middle';
  const start = Math.floor((value - major * 3.4) / minor) * minor;
  for (let v = start; v < value + major * 3.4; v += minor) {
    if (v < 0 && opts.label === 'KT') continue;
    const yy = cy - (v - value) * pxPerUnit;
    const isMajor = Math.round(v / major) * major === v;
    ctx.fillStyle = '#dfe7ee';
    ctx.fillRect(x + w * (isMajor ? 0.68 : 0.8), yy - 1, w * (isMajor ? 0.3 : 0.18), 2);
    if (isMajor) { ctx.textAlign = 'right'; ctx.fillText(fmt(v), x + w * 0.62, yy); }
  }
  if (opts.vmo) { // red/black barber pole above Vmo
    const yy = cy - (opts.vmo - value) * pxPerUnit;
    ctx.fillStyle = '#e02020'; ctx.fillRect(x + w * 0.9, y, w * 0.1, Math.max(0, yy - y));
  }
  if (opts.stall) {
    const yy = cy - (opts.stall - value) * pxPerUnit;
    ctx.fillStyle = '#e02020'; ctx.fillRect(x + w * 0.9, yy, w * 0.1, Math.max(0, y + h - yy));
    const yAmb = cy - (opts.stall * 1.18 - value) * pxPerUnit;
    ctx.fillStyle = '#ffb000'; ctx.fillRect(x + w * 0.9, yAmb, w * 0.1, Math.max(0, yy - yAmb));
  }
  if (opts.target != null) {
    const yy = clamp(cy - (opts.target - value) * pxPerUnit, y + 6, y + h - 6);
    ctx.fillStyle = '#ff4fd8';
    ctx.beginPath(); ctx.moveTo(x + w, yy); ctx.lineTo(x + w * 0.78, yy - 7); ctx.lineTo(x + w * 0.78, yy + 7);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // current value box
  ctx.fillStyle = '#05080c';
  ctx.fillRect(x - 2, cy - h * 0.052, w + 4, h * 0.104);
  ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 2;
  ctx.strokeRect(x - 2, cy - h * 0.052, w + 4, h * 0.104);
  ctx.fillStyle = '#fff'; ctx.font = `800 ${h * 0.068}px Arial`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(Math.round(value), x + w / 2, cy + 1);
  ctx.fillStyle = '#9fb3c8'; ctx.font = `600 ${h * 0.038}px Arial`;
  ctx.fillText(opts.label || '', x + w / 2, y - h * 0.005 + 2);
}

// ND display state, smoothed so the map/rose glide instead of twitching
// with every physics step and frame-pacing hiccup.
const ndDisp = { hdg: null, x: 0, z: 0, t: 0 };
function ndSmoothed() {
  const now = performance.now() / 1000;
  const dt = Math.min(0.1, Math.max(0, now - ndDisp.t));
  ndDisp.t = now;
  const hdg = headingDeg();
  const jump = Math.hypot(S.pos.x - ndDisp.x, S.pos.z - ndDisp.z);
  if (ndDisp.hdg === null || jump > 3000 || Math.abs(angDiff(hdg, ndDisp.hdg)) > 90) {
    ndDisp.hdg = hdg; ndDisp.x = S.pos.x; ndDisp.z = S.pos.z;
  } else {
    const a = 1 - Math.exp(-dt * 7);           // ~0.14 s time constant
    ndDisp.hdg = ((ndDisp.hdg + angDiff(hdg, ndDisp.hdg) * a) % 360 + 360) % 360;
    ndDisp.x += (S.pos.x - ndDisp.x) * a;
    ndDisp.z += (S.pos.z - ndDisp.z) * a;
  }
  return ndDisp;
}

export function drawND(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#070b10'; ctx.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.58, R = Math.min(w, h) * 0.44;
  const disp = ndSmoothed();
  const hdg = disp.hdg;
  const rangeM = 16000, pxPerM = R / rangeM;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
  ctx.fillStyle = '#0b141d'; ctx.fillRect(0, 0, w, h);
  // range rings
  ctx.strokeStyle = 'rgba(90,140,180,0.4)'; ctx.lineWidth = 1;
  for (const f of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, 7); ctx.stroke(); }
  // coastline hint (west) + city blob (east), rotated by heading
  const plot = (wx, wz) => {
    const dx = wx - disp.x, dz = wz - disp.z;
    const th = -hdg * Math.PI / 180;
    const rx = dx * Math.cos(th) - dz * Math.sin(th);
    const rz = dx * Math.sin(th) + dz * Math.cos(th);
    return [cx + rx * pxPerM, cy + rz * pxPerM];
  };
  ctx.fillStyle = 'rgba(24,80,120,0.65)';
  ctx.beginPath();
  const [sx1, sy1] = plot(-6800, -30000), [sx2, sy2] = plot(-6800, 30000);
  const [sx3, sy3] = plot(-40000, 30000), [sx4, sy4] = plot(-40000, -30000);
  ctx.moveTo(sx1, sy1); ctx.lineTo(sx2, sy2); ctx.lineTo(sx3, sy3); ctx.lineTo(sx4, sy4);
  ctx.closePath(); ctx.fill();
  const [cityX, cityY] = plot(6200, 0);
  ctx.fillStyle = 'rgba(200,170,90,0.35)';
  ctx.beginPath(); ctx.arc(cityX, cityY, 3200 * pxPerM, 0, 7); ctx.fill();
  // runway symbol
  const [rx1, ry1] = plot(0, -1700), [rx2, ry2] = plot(0, 1700);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(rx1, ry1); ctx.lineTo(rx2, ry2); ctx.stroke();
  const [nx1, ny1] = plot(12500 - Math.sin(0.7) * 750, -14500 + Math.cos(0.7) * 750);
  const [nx2, ny2] = plot(12500 + Math.sin(0.7) * 750, -14500 - Math.cos(0.7) * 750);
  ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(nx1, ny1); ctx.lineTo(nx2, ny2); ctx.stroke();
  // waypoints
  ctx.font = `700 ${h * 0.042}px Arial`; ctx.textAlign = 'left';
  for (const wp of WAYPOINTS) {
    const [x, y] = plot(wp.x, wp.z);
    if (Math.hypot(x - cx, y - cy) > R) continue;
    ctx.strokeStyle = '#39d8e8'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#bfe9f2'; ctx.fillText(wp.name, x + 10, y + 4);
  }
  ctx.restore();
  // compass rose (rotates with heading)
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-hdg * Math.PI / 180);
  ctx.fillStyle = '#fff'; ctx.font = `700 ${h * 0.045}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 10) {
    const th = (d - 90) * Math.PI / 180;
    const r1 = R * 0.94, r2 = R * (d % 30 === 0 ? 0.86 : 0.9);
    ctx.strokeStyle = '#cfe0ee'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(th) * r1, Math.sin(th) * r1);
    ctx.lineTo(Math.cos(th) * r2, Math.sin(th) * r2); ctx.stroke();
    if (d % 30 === 0) {
      const label = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10);
      ctx.fillStyle = d === 0 ? '#39d353' : '#fff';
      // Counter-rotate so labels stay upright at any heading (real NDs
      // never show upside-down compass numbers).
      ctx.save();
      ctx.translate(Math.cos(th) * R * 0.76, Math.sin(th) * R * 0.76);
      ctx.rotate(hdg * Math.PI / 180);
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
  // heading bug
  if (S.ap.hdg) {
    const th = (angDiff(S.ap.hdgTarget, hdg) - 90) * Math.PI / 180;
    ctx.fillStyle = '#ff4fd8';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(th) * R * 0.97, cy + Math.sin(th) * R * 0.97, 6, 0, 7); ctx.fill();
  }
  // aircraft symbol
  ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - h * 0.075); ctx.lineTo(cx, cy + h * 0.055);
  ctx.moveTo(cx - w * 0.11, cy + h * 0.01); ctx.lineTo(cx + w * 0.11, cy + h * 0.01);
  ctx.moveTo(cx - w * 0.05, cy + h * 0.06); ctx.lineTo(cx + w * 0.05, cy + h * 0.06);
  ctx.stroke();
  // lubber line + data
  ctx.fillStyle = '#ffe600'; ctx.fillRect(cx - 1.5, cy - R - 4, 3, 14);
  ctx.fillStyle = '#7ee787'; ctx.font = `700 ${h * 0.045}px Arial`; ctx.textAlign = 'left';
  ctx.fillText(`GS ${Math.round(S.gsKt)}`, 10, 24);
  ctx.fillStyle = '#9fb3c8';
  ctx.fillText(`WIND ${fmtHdg(S.windFromDeg)}/${S.windKt}`, 10, 24 + h * 0.06);
  ctx.textAlign = 'right';
  ctx.fillText('16 NM', w - 10, 24);
}
