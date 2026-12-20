// Head-up display: airspeed and altitude tapes, heading tape, pitch ladder with
// roll pointer, island minimap, fuel/throttle bars and the warnings a pilot
// scans for. Drawn in screen space over the 3D scene, scaled to the canvas.

import { WORLD } from './config.js';
import { clamp } from './noise.js';
import { terrain } from './terrain.js';
import { stallSpeed } from './flight.js';

const INK = 'rgba(235,248,255,0.95)';
const DIM = 'rgba(170,205,225,0.75)';
const PANEL = 'rgba(8,18,30,0.42)';
const GOLD = '#ffb02e';

let minimapBase = null;
function buildMinimap() {
  const S = 176;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const x = (i / S - 0.5) * WORLD.size;
      const z = (j / S - 0.5) * WORLD.size;
      const h = terrain.heightAt(x, z);
      const o = (j * S + i) * 4;
      if (h < 0.6) { img.data[o] = 34; img.data[o + 1] = 92; img.data[o + 2] = 128; }
      else if (h > 200) { img.data[o] = 235; img.data[o + 1] = 238; img.data[o + 2] = 240; }
      else if (h > 110) { img.data[o] = 122; img.data[o + 1] = 116; img.data[o + 2] = 96; }
      else { img.data[o] = 84; img.data[o + 1] = 138; img.data[o + 2] = 76; }
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,205,230,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawHud(ctx, cam, view) {
  const { flight, mission, rings, nextRing, score, elapsed, message, time } = view;
  const W = cam.width, H = cam.height;
  const u = H / 800;
  const kt = flight.speed * 1.944;
  const ft = flight.pos[1] * 3.281;
  const headingDeg = ((flight.heading * 180) / Math.PI % 360 + 360) % 360;

  ctx.save();
  ctx.font = `600 ${15 * u}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';

  drawHeadingTape(ctx, W, u, headingDeg);
  drawSpeedTape(ctx, H, u, kt, flight);
  drawAltitudeTape(ctx, W, H, u, ft, flight);
  drawPitchLadder(ctx, cam, u, flight);
  drawMissionCard(ctx, u, mission, rings, score, elapsed);
  drawSystemsCard(ctx, W, u, flight);
  drawMinimap(ctx, H, u, flight, rings);
  drawTargetArrow(ctx, cam, u, flight, nextRing);
  drawWarnings(ctx, W, H, u, flight, message, time, view.cameraMode);
  ctx.restore();
}

function drawHeadingTape(ctx, W, u, headingDeg) {
  const w = 420 * u, x = W / 2 - w / 2, y = 16 * u;
  panel(ctx, x, y, w, 44 * u);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y, w - 8, 44 * u);
  ctx.clip();
  ctx.textAlign = 'center';
  const pxPerDeg = (w / 90);
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
    const offset = ((deg - headingDeg + 540) % 360) - 180;
    const tx = W / 2 + offset * pxPerDeg;
    if (tx < x || tx > x + w) continue;
    const major = deg % 30 === 0;
    ctx.strokeStyle = DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + 30 * u);
    ctx.lineTo(tx, y + (major ? 18 : 24) * u);
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10);
      ctx.fillStyle = deg === 0 ? GOLD : INK;
      ctx.fillText(label, tx, y + 11 * u);
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7 * u, y + 44 * u);
  ctx.lineTo(W / 2 + 7 * u, y + 44 * u);
  ctx.lineTo(W / 2, y + 34 * u);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2, y + 56 * u);
}

function tape(ctx, x, y, w, h, value, step, pxPerUnit, format, bands) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y + 4, w, h - 8);
  ctx.clip();
  const cy = y + h / 2;
  if (bands) {
    for (const band of bands) {
      const y1 = cy - (band.to - value) * pxPerUnit;
      const y2 = cy - (band.from - value) * pxPerUnit;
      ctx.fillStyle = band.color;
      ctx.fillRect(x + w - 7, Math.min(y1, y2), 5, Math.abs(y2 - y1));
    }
  }
  ctx.textAlign = 'right';
  const first = Math.floor((value - h / 2 / pxPerUnit) / step) * step;
  for (let v = first; v < value + h / 2 / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const ty = cy - (v - value) * pxPerUnit;
    ctx.strokeStyle = DIM;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w - 16, ty);
    ctx.lineTo(x + w - 6, ty);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.fillText(format(v), x + w - 20, ty);
  }
  ctx.restore();
  // Current-value box.
  ctx.fillStyle = 'rgba(6,14,24,0.88)';
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(x + 2, cy - 17, w - 4, 34, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = `700 ${19}px system-ui, sans-serif`;
  ctx.fillText(format(Math.round(value)), x + w / 2, cy + 1);
}

function drawSpeedTape(ctx, H, u, kt, flight) {
  const stallKt = stallSpeed(flight) * 1.944;
  ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
  tape(ctx, 18 * u, H / 2 - 150 * u, 86 * u, 300 * u, kt, 10, 2.6 * u,
    (v) => String(v),
    [
      { from: 0, to: stallKt, color: 'rgba(255,70,60,0.85)' },
      { from: stallKt, to: 150, color: 'rgba(90,220,140,0.7)' },
      { from: 205, to: 260, color: 'rgba(255,176,46,0.8)' },
    ]);
  ctx.fillStyle = DIM;
  ctx.textAlign = 'center';
  ctx.fillText('KT', 61 * u, H / 2 + 172 * u);
}

function drawAltitudeTape(ctx, W, H, u, ft, flight) {
  ctx.font = `600 ${14 * u}px system-ui, sans-serif`;
  tape(ctx, W - 112 * u, H / 2 - 150 * u, 94 * u, 300 * u, ft, 100, 0.34 * u,
    (v) => String(v), null);
  ctx.fillStyle = DIM;
  ctx.textAlign = 'center';
  ctx.fillText('FT', W - 65 * u, H / 2 + 172 * u);
  // Vertical-speed chevron beside the tape.
  const vs = flight.vspeed;
  if (Math.abs(vs) > 0.7) {
    const cy = H / 2 - clamp(vs * 6, -70, 70) * u;
    ctx.fillStyle = vs > 0 ? '#7fe6a8' : '#ffb02e';
    ctx.beginPath();
    const dir = vs > 0 ? -1 : 1;
    ctx.moveTo(W - 126 * u, cy + dir * 9 * u);
    ctx.lineTo(W - 116 * u, cy - dir * 6 * u);
    ctx.lineTo(W - 136 * u, cy - dir * 6 * u);
    ctx.closePath();
    ctx.fill();
  }
}

function drawPitchLadder(ctx, cam, u, flight) {
  const cx = cam.width / 2, cy = cam.height / 2;
  const pxPerDeg = cam.focal * Math.PI / 180;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.roll);
  ctx.strokeStyle = 'rgba(220,242,255,0.8)';
  ctx.fillStyle = 'rgba(220,242,255,0.9)';
  ctx.lineWidth = 1.6;
  ctx.textAlign = 'center';
  ctx.font = `600 ${12 * u}px system-ui, sans-serif`;
  const pitchDeg = flight.pitch * 180 / Math.PI;
  for (let d = -30; d <= 30; d += 10) {
    if (d === 0) continue;
    const y = (pitchDeg - d) * pxPerDeg;
    if (Math.abs(y) > 190 * u) continue;
    const half = (d % 20 === 0 ? 62 : 42) * u;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(-16 * u, y);
    ctx.moveTo(16 * u, y);
    ctx.lineTo(half, y);
    ctx.stroke();
    ctx.fillText(String(Math.abs(d)), -half - 16 * u, y);
    ctx.fillText(String(Math.abs(d)), half + 16 * u, y);
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 52 * u, cy);
  ctx.lineTo(cx - 16 * u, cy);
  ctx.lineTo(cx - 16 * u, cy + 9 * u);
  ctx.moveTo(cx + 52 * u, cy);
  ctx.lineTo(cx + 16 * u, cy);
  ctx.lineTo(cx + 16 * u, cy + 9 * u);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2 * u, 0, Math.PI * 2);
  ctx.fill();
  // Roll pointer arc.
  ctx.strokeStyle = DIM;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, 118 * u, -Math.PI / 2 - 1.05, -Math.PI / 2 + 1.05);
  ctx.stroke();
  for (const a of [-60, -30, 0, 30, 60]) {
    const rad = -Math.PI / 2 + a * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * 110 * u, cy + Math.sin(rad) * 110 * u);
    ctx.lineTo(cx + Math.cos(rad) * 118 * u, cy + Math.sin(rad) * 118 * u);
    ctx.stroke();
  }
  const rollRad = -Math.PI / 2 - flight.roll;
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(rollRad) * 126 * u, cy + Math.sin(rollRad) * 126 * u);
  ctx.lineTo(cx + Math.cos(rollRad - 0.07) * 112 * u, cy + Math.sin(rollRad - 0.07) * 112 * u);
  ctx.lineTo(cx + Math.cos(rollRad + 0.07) * 112 * u, cy + Math.sin(rollRad + 0.07) * 112 * u);
  ctx.closePath();
  ctx.fill();
}

function drawMissionCard(ctx, u, mission, rings, score, elapsed) {
  const done = rings.filter((r) => r.state === 'done').length;
  panel(ctx, 18 * u, 16 * u, 252 * u, 96 * u);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = `700 ${17 * u}px system-ui, sans-serif`;
  ctx.fillText(mission.name.toUpperCase(), 34 * u, 40 * u);
  ctx.fillStyle = INK;
  ctx.font = `600 ${15 * u}px system-ui, sans-serif`;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
  ctx.fillText(`Rings  ${done} / ${rings.length}`, 34 * u, 66 * u);
  ctx.fillText(`Score  ${score}`, 150 * u, 66 * u);
  ctx.fillStyle = DIM;
  ctx.fillText(`Time  ${mm}:${ss}`, 34 * u, 92 * u);
  ctx.fillText(done >= rings.length ? 'Land on the runway' : 'Next ring ahead', 150 * u, 92 * u);
}

function drawSystemsCard(ctx, W, u, flight) {
  const x = W - 252 * u;
  panel(ctx, x, 16 * u, 234 * u, 118 * u);
  ctx.textAlign = 'left';
  ctx.font = `600 ${13 * u}px system-ui, sans-serif`;
  const bar = (label, frac, y, color) => {
    ctx.fillStyle = DIM;
    ctx.fillText(label, x + 16 * u, y);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(x + 74 * u, y - 6 * u, 142 * u, 11 * u, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x + 74 * u, y - 6 * u, 142 * u * clamp(frac, 0, 1), 11 * u, 4);
    ctx.fill();
  };
  bar('FUEL', flight.fuel / 100, 40 * u, flight.fuel < 18 ? '#ff5a4e' : '#7fe6a8');
  bar('THR', flight.throttle, 64 * u, GOLD);
  bar('HULL', 1 - flight.damage / 100, 88 * u, flight.damage > 45 ? '#ff5a4e' : '#8fd0ff');
  ctx.fillStyle = flight.gear > 0.95 ? '#7fe6a8' : flight.gear < 0.05 ? DIM : GOLD;
  ctx.fillText(flight.gear > 0.95 ? 'GEAR DOWN' : flight.gear < 0.05 ? 'GEAR UP' : 'GEAR …', x + 16 * u, 114 * u);
  ctx.fillStyle = flight.flaps > 0 ? GOLD : DIM;
  ctx.fillText(`FLAPS ${flight.flaps}`, x + 128 * u, 114 * u);
}

function drawMinimap(ctx, H, u, flight, rings) {
  if (!minimapBase) minimapBase = buildMinimap();
  const S = 176 * u;
  const x = 18 * u, y = H - S - 18 * u;
  panel(ctx, x - 6 * u, y - 6 * u, S + 12 * u, S + 12 * u);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, S, S, 6);
  ctx.clip();
  ctx.drawImage(minimapBase, x, y, S, S);
  const toMap = (wx, wz) => [x + (wx / WORLD.size + 0.5) * S, y + (wz / WORLD.size + 0.5) * S];
  // Runway tick.
  const [rx, ry] = toMap(WORLD.airfield.x, WORLD.airfield.z);
  ctx.fillStyle = '#fff';
  ctx.fillRect(rx - 1.5, ry - 11 * u, 3, 22 * u);
  for (const ring of rings) {
    const [mx, my] = toMap(ring.pos[0], ring.pos[2]);
    ctx.fillStyle = ring.state === 'done' ? '#5ae68c' : ring.state === 'next' ? GOLD : 'rgba(170,215,255,0.9)';
    ctx.beginPath();
    ctx.arc(mx, my, ring.state === 'next' ? 5 * u : 3.4 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  // Aircraft triangle.
  const [px, py] = toMap(flight.pos[0], flight.pos[2]);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(flight.heading);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.moveTo(0, -8 * u);
  ctx.lineTo(5 * u, 6 * u);
  ctx.lineTo(0, 3 * u);
  ctx.lineTo(-5 * u, 6 * u);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = `700 ${13 * u}px system-ui, sans-serif`;
  ctx.fillText('N', x + S / 2, y - 14 * u);
}

function drawTargetArrow(ctx, cam, u, flight, nextRing) {
  if (!nextRing) return;
  const p = [0, 0, 0];
  cam.project(nextRing.pos, p);
  const dist = Math.round(cam.distTo(nextRing.pos));
  const margin = 90 * u;
  const onScreen = p[2] > 0 && p[0] > margin && p[0] < cam.width - margin && p[1] > margin && p[1] < cam.height - margin;
  if (onScreen) {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 2;
    const s = 17 * u;
    ctx.strokeRect(p[0] - s, p[1] - s, s * 2, s * 2);
    ctx.fillStyle = GOLD;
    ctx.textAlign = 'center';
    ctx.font = `700 ${14 * u}px system-ui, sans-serif`;
    ctx.fillText(`${dist} m`, p[0], p[1] - s - 14 * u);
    return;
  }
  // Edge arrow pointing the way to turn.
  let dx = p[0] - cam.width / 2;
  let dy = p[1] - cam.height / 2;
  if (p[2] <= 0) { dx = -dx; dy = Math.abs(dy) + 60; }
  const ang = Math.atan2(dy, dx);
  const ex = cam.width / 2 + Math.cos(ang) * (cam.width / 2 - 110 * u);
  const ey = cam.height / 2 + Math.sin(ang) * (cam.height / 2 - 110 * u);
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(ang);
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(20 * u, 0);
  ctx.lineTo(-12 * u, -13 * u);
  ctx.lineTo(-5 * u, 0);
  ctx.lineTo(-12 * u, 13 * u);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'center';
  ctx.font = `700 ${14 * u}px system-ui, sans-serif`;
  ctx.fillText(`${dist} m`, ex, ey + 30 * u);
  void flight;
}

function drawWarnings(ctx, W, H, u, flight, message, time, cameraMode) {
  ctx.textAlign = 'center';
  if (flight.stall && Math.sin(time * 9) > -0.2) {
    ctx.fillStyle = 'rgba(160,20,14,0.85)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - 92 * u, H * 0.3, 184 * u, 42 * u, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${24 * u}px system-ui, sans-serif`;
    ctx.fillText('STALL', W / 2, H * 0.3 + 22 * u);
  } else if (!flight.engineOn && !flight.onGround) {
    ctx.fillStyle = GOLD;
    ctx.font = `800 ${21 * u}px system-ui, sans-serif`;
    ctx.fillText('ENGINE OUT — GLIDE HOME', W / 2, H * 0.32);
  } else if (flight.fuel < 15 && flight.engineOn) {
    ctx.fillStyle = '#ff8a5e';
    ctx.font = `800 ${19 * u}px system-ui, sans-serif`;
    ctx.fillText('LOW FUEL', W / 2, H * 0.32);
  }
  if (message && message.until > time) {
    ctx.font = `700 ${22 * u}px system-ui, sans-serif`;
    const w = ctx.measureText(message.text).width + 44 * u;
    const my = cameraMode === 'cockpit' ? H * 0.545 : H - 118 * u;
    panel(ctx, W / 2 - w / 2, my, w, 46 * u);
    ctx.fillStyle = '#fff';
    ctx.fillText(message.text, W / 2, my + 24 * u);
  }
}
