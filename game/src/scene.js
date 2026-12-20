// Scene rendering: sky and sun, the island mesh with fog, runway furniture,
// buildings, forest, clouds, the glowing ring course and the aeroplane itself.
// Everything is painter-sorted flat-shaded polygons on a 2D canvas.

import { WORLD, PALETTES } from './config.js';
import { clamp, lerp } from './noise.js';
import { terrain } from './terrain.js';
import { world, runwayLights } from './world.js';
import { attitudeBasis, shade, fogMix, fillPoly } from './render3d.js';

const AF = WORLD.airfield;
const RWY = WORLD.runway;
const tmp = [0, 0, 0];

let cloudSprite = null;
function makeCloudSprite() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  const puffs = [
    [128, 78, 62], [82, 88, 44], [176, 88, 46], [108, 62, 40], [152, 60, 38], [60, 96, 30], [198, 96, 30],
  ];
  for (const [x, y, r] of puffs) {
    const grad = g.createRadialGradient(x, y - r * 0.25, r * 0.1, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.65, 'rgba(255,255,255,0.42)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export function drawScene(ctx, cam, view) {
  const { palette, paletteName, flight, rings, time, cameraMode, aircraft } = view;
  cam.beginFrame();
  drawSky(ctx, cam, palette, paletteName, time);
  drawTerrain(ctx, cam, palette, time);
  drawRunway(ctx, cam, palette, time, paletteName);

  // One sorted pass for everything standing on the island.
  const items = [];
  for (const b of world.buildings) {
    const p = [b.x, terrain.heightAt(b.x, b.z) + b.h / 2, b.z];
    const d = cam.depthOf(p);
    if (d > 4 && d < 4200) items.push({ d, kind: 'building', b });
  }
  for (const t of world.trees) {
    const p = [t.x, t.h + 7 * t.s, t.z];
    const d = cam.depthOf(p);
    if (d > 4 && d < 2300) items.push({ d, kind: 'tree', t });
  }
  for (const c of world.clouds) {
    const p = [c.x + Math.sin(time * 0.01 + c.z) * 30, c.y, c.z];
    const d = cam.depthOf(p);
    if (d > 130) items.push({ d, kind: 'cloud', c, p });
  }
  rings.forEach((ring, i) => {
    const d = cam.depthOf(ring.pos);
    if (d > 2 && !(ring.state === 'done' && d > 1700)) items.push({ d, kind: 'ring', ring, i });
  });
  items.sort((a, b) => b.d - a.d);
  for (const item of items) {
    if (item.kind === 'building') drawBuilding(ctx, cam, palette, item.b, paletteName, time);
    else if (item.kind === 'tree') drawTree(ctx, cam, palette, item.t, item.d);
    else if (item.kind === 'cloud') drawCloud(ctx, cam, palette, item.c, item.p, item.d);
    else drawRing(ctx, cam, palette, item.ring, time);
  }

  if (cameraMode === 'chase') drawAircraft(ctx, cam, palette, flight, aircraft, time);
  if (paletteName === 'storm' && cameraMode !== 'title') drawRain(ctx, cam, time);
}

function drawSky(ctx, cam, palette, paletteName, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, cam.height);
  const stops = palette.sky;
  stops.forEach((c, i) => grad.addColorStop(i / (stops.length - 1), c));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cam.width, cam.height);

  if (paletteName === 'dusk') {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let i = 0; i < 70; i++) {
      const x = ((i * 373) % 1280) / 1280 * cam.width;
      const y = ((i * 197) % 300) / 800 * cam.height;
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(i * 7.3));
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    ctx.globalAlpha = 1;
  }

  // Sun disc and glow, placed by projecting the palette's sun direction.
  const sd = palette.sunDir;
  const p = [cam.pos[0] + sd[0] * 4000, cam.pos[1] + sd[1] * 4000, cam.pos[2] + sd[2] * 4000];
  cam.project(p, tmp);
  if (tmp[2] > 0) {
    const glow = ctx.createRadialGradient(tmp[0], tmp[1], 4, tmp[0], tmp[1], cam.height * 0.42);
    glow.addColorStop(0, palette.sunGlow);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, cam.width, cam.height);
    ctx.fillStyle = palette.sun;
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], cam.height * 0.026, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerrain(ctx, cam, palette, time) {
  const step = WORLD.gridStep;
  const visible = [];
  for (const q of terrain.quads) {
    const dx = q.cx - cam.pos[0];
    const dz = q.cz - cam.pos[2];
    const dist2 = dx * dx + dz * dz;
    if (dist2 > WORLD.viewDistance * WORLD.viewDistance) continue;
    const depth = cam.depthOf([q.cx, q.cy, q.cz]);
    if (depth < -step * 1.6) continue;
    visible.push({ q, depth, dist: Math.sqrt(dist2) });
  }
  visible.sort((a, b) => b.depth - a.depth);
  const pts = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const corners = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const { q, dist } of visible) {
    corners[0][0] = q.x; corners[0][1] = q.h00; corners[0][2] = q.z;
    corners[1][0] = q.x + step; corners[1][1] = q.h10; corners[1][2] = q.z;
    corners[2][0] = q.x + step; corners[2][1] = q.h11; corners[2][2] = q.z + step;
    corners[3][0] = q.x; corners[3][1] = q.h01; corners[3][2] = q.z + step;
    let ok = true;
    for (let i = 0; i < 4; i++) {
      cam.project(corners[i], tmp);
      if (tmp[2] <= 1.5) { ok = false; break; }
      pts[i][0] = tmp[0];
      pts[i][1] = tmp[1];
    }
    if (!ok) continue;
    let style;
    if (q.water) {
      const depthT = clamp(-q.cy / 26, 0, 1);
      const sparkle = 0.5 + 0.5 * Math.sin(q.cx * 0.045 + q.cz * 0.06 + time * 1.7);
      const base = palette.water;
      const rgb = [
        lerp(120, 30, depthT) + sparkle * 14,
        lerp(185, 95, depthT) + sparkle * 12,
        lerp(205, 135, depthT),
      ];
      void base;
      style = fogMix(rgb, palette, dist);
    } else {
      style = shade(q.albedo, q.normal, palette, dist);
    }
    fillPoly(ctx, pts, style);
  }
}

// A flat ground decal: rectangle in plan view at a fixed height.
function groundQuad(ctx, cam, cx, cz, w, d, y, style) {
  const corners = [
    [cx - w / 2, y, cz - d / 2], [cx + w / 2, y, cz - d / 2],
    [cx + w / 2, y, cz + d / 2], [cx - w / 2, y, cz + d / 2],
  ];
  const pts = [];
  for (const c of corners) {
    cam.project(c, tmp);
    if (tmp[2] <= 1.5) return;
    pts.push([tmp[0], tmp[1]]);
  }
  fillPoly(ctx, pts, style);
}

function drawRunway(ctx, cam, palette, time, paletteName) {
  const y = AF.elevation;
  const dist = cam.distTo([AF.x, y, AF.z]);
  if (dist > 5200) return;
  const asphalt = fogMix([52, 54, 58], palette, dist);
  const concrete = fogMix([148, 148, 146], palette, dist);
  const paint = fogMix([238, 238, 232], palette, dist);
  const yellow = fogMix([232, 190, 70], palette, dist);

  groundQuad(ctx, cam, AF.x + 92, AF.z - 40, 150, 420, y + 0.04, concrete); // apron
  groundQuad(ctx, cam, AF.x + 52, AF.z - 40, 60, 26, y + 0.05, concrete);   // taxiway
  groundQuad(ctx, cam, AF.x, AF.z, RWY.width + 14, RWY.length + 60, y + 0.05, fogMix([96, 110, 78], palette, dist));
  groundQuad(ctx, cam, AF.x, AF.z, RWY.width, RWY.length, y + 0.09, asphalt);
  // Edge lines and centreline dashes.
  groundQuad(ctx, cam, AF.x - RWY.width / 2 + 1.2, AF.z, 0.9, RWY.length, y + 0.12, paint);
  groundQuad(ctx, cam, AF.x + RWY.width / 2 - 1.2, AF.z, 0.9, RWY.length, y + 0.12, paint);
  for (let z = -RWY.length / 2 + 40; z < RWY.length / 2 - 30; z += 62) {
    groundQuad(ctx, cam, AF.x, AF.z + z, 1.1, 30, y + 0.12, paint);
  }
  // Threshold piano keys at both ends.
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      groundQuad(ctx, cam, AF.x + i * 5.6, AF.z + end * (RWY.length / 2 - 26), 2.6, 38, y + 0.12, paint);
    }
    groundQuad(ctx, cam, AF.x, AF.z + end * (RWY.length / 2 - 120), 9, 42, y + 0.11, paint); // touchdown block
  }
  groundQuad(ctx, cam, AF.x + 52, AF.z - 40, 58, 1.2, y + 0.1, yellow);

  // Edge lights and threshold greens/reds, brighter as the light fades.
  const lit = paletteName !== 'morning';
  for (const l of runwayLights) {
    cam.project([l.x, y + 0.7, l.z], tmp);
    if (tmp[2] <= 2) continue;
    const r = clamp(320 / tmp[2], 1.1, 4.2);
    ctx.fillStyle = lit ? '#ffe9a8' : 'rgba(255,240,200,0.75)';
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], r, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      ctx.fillStyle = 'rgba(255,220,140,0.22)';
      ctx.beginPath();
      ctx.arc(tmp[0], tmp[1], r * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // PAPI lights beside the south threshold: two white, two red on the glide.
  for (let i = 0; i < 4; i++) {
    cam.project([AF.x - RWY.width / 2 - 12 - i * 5, y + 1, AF.z + RWY.length / 2 - 150], tmp);
    if (tmp[2] <= 2) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff3b30';
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], clamp(380 / tmp[2], 1.4, 5), 0, Math.PI * 2);
    ctx.fill();
  }
  void time;
}

function drawBuilding(ctx, cam, palette, b, paletteName, time) {
  const baseY = terrain.heightAt(b.x, b.z) - 0.4;
  const rot = b.rot || 0;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const local = (x, y, z) => [b.x + x * cos + z * sin, baseY + y, b.z - x * sin + z * cos];
  const hw = b.w / 2, hd = b.d / 2;
  const dist = cam.distTo([b.x, baseY + b.h / 2, b.z]);
  const faces = [];
  const wall = (a, c, d, e, normal) => faces.push({ pts: [a, c, d, e], color: b.wall, normal });
  const c000 = local(-hw, 0, -hd), c100 = local(hw, 0, -hd);
  const c110 = local(hw, 0, hd), c010 = local(-hw, 0, hd);
  const t000 = local(-hw, b.h, -hd), t100 = local(hw, b.h, -hd);
  const t110 = local(hw, b.h, hd), t010 = local(-hw, b.h, hd);
  wall(c000, c100, t100, t000, [sin, 0, -cos]);
  wall(c100, c110, t110, t100, [cos, 0, sin]);
  wall(c110, c010, t010, t110, [-sin, 0, cos]);
  wall(c010, c000, t000, t010, [-cos, 0, -sin]);

  if (b.roofStyle === 'pitch') {
    const ridgeY = b.h + Math.min(hw, hd) * 0.62;
    const r0 = local(0, ridgeY, -hd - 0.6), r1 = local(0, ridgeY, hd + 0.6);
    faces.push({ pts: [local(-hw - 0.7, b.h, -hd - 0.6), r0, r1, local(-hw - 0.7, b.h, hd + 0.6)], color: b.roof, normal: [-0.7, 0.7, 0] });
    faces.push({ pts: [r0, local(hw + 0.7, b.h, -hd - 0.6), local(hw + 0.7, b.h, hd + 0.6), r1], color: b.roof, normal: [0.7, 0.7, 0] });
    faces.push({ pts: [t000, t100, r0], color: b.wall, normal: [sin, 0, -cos] });
    faces.push({ pts: [t110, t010, r1], color: b.wall, normal: [-sin, 0, cos] });
  } else if (b.roofStyle === 'arc') {
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const a0 = (i / steps) * Math.PI;
      const a1 = ((i + 1) / steps) * Math.PI;
      const x0 = Math.cos(a0) * (hw + 0.4), y0 = b.h * 0.55 + Math.sin(a0) * b.h * 0.55;
      const x1 = Math.cos(a1) * (hw + 0.4), y1 = b.h * 0.55 + Math.sin(a1) * b.h * 0.55;
      faces.push({
        pts: [local(x0, y0, -hd), local(x1, y1, -hd), local(x1, y1, hd), local(x0, y0, hd)],
        color: b.roof, normal: [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0],
      });
    }
  } else {
    faces.push({ pts: [t000, t100, t110, t010], color: b.roof, normal: [0, 1, 0] });
  }
  if (b.tower) {
    // Glass cab band near the top.
    const cabY = b.h - 4.2;
    faces.push({ pts: [local(-hw - 0.3, cabY, -hd - 0.3), local(hw + 0.3, cabY, -hd - 0.3), local(hw + 0.3, b.h - 0.6, -hd - 0.3), local(-hw - 0.3, b.h - 0.6, -hd - 0.3)], color: [40, 70, 96], normal: [0, 0, -1] });
    faces.push({ pts: [local(-hw - 0.3, cabY, hd + 0.3), local(hw + 0.3, cabY, hd + 0.3), local(hw + 0.3, b.h - 0.6, hd + 0.3), local(-hw - 0.3, b.h - 0.6, hd + 0.3)], color: [40, 70, 96], normal: [0, 0, 1] });
  }
  if (b.lighthouse) {
    faces.push({ pts: [local(-hw, b.h * 0.45, -hd - 0.05), local(hw, b.h * 0.45, -hd - 0.05), local(hw, b.h * 0.68, -hd - 0.05), local(-hw, b.h * 0.68, -hd - 0.05)], color: [200, 60, 48], normal: [0, 0, -1] });
  }

  const drawn = [];
  for (const f of faces) {
    const pts = [];
    let ok = true;
    let depthSum = 0;
    for (const p of f.pts) {
      cam.project(p, tmp);
      if (tmp[2] <= 1.5) { ok = false; break; }
      pts.push([tmp[0], tmp[1]]);
      depthSum += tmp[2];
    }
    if (ok) drawn.push({ pts, color: f.color, normal: f.normal, depth: depthSum / f.pts.length });
  }
  drawn.sort((a, b2) => b2.depth - a.depth);
  for (const f of drawn) fillPoly(ctx, f.pts, shade(f.color, f.normal, palette, dist));

  // Lit windows at dusk and in the storm gloom.
  if (paletteName !== 'morning' && dist < 1500 && b.h > 5) {
    ctx.fillStyle = 'rgba(255,196,96,0.95)';
    const cols = Math.max(1, Math.floor(b.w / 7));
    const rows = Math.max(1, Math.floor(b.h / 6));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r * 7 + c * 13 + ((b.x | 0) % 5)) % 3 === 0) continue;
        const p = local(-hw + (c + 0.5) * (b.w / cols), 2.6 + r * 5.4, -hd - 0.08);
        cam.project(p, tmp);
        if (tmp[2] <= 2) continue;
        const s = clamp(900 / tmp[2], 1, 5);
        ctx.fillRect(tmp[0] - s / 2, tmp[1] - s / 2, s, s * 1.3);
      }
    }
  }
  if (b.lighthouse && paletteName !== 'morning') {
    const lamp = [b.x, baseY + b.h + 2, b.z];
    cam.project(lamp, tmp);
    if (tmp[2] > 2) {
      const sweep = 0.5 + 0.5 * Math.sin(time * 0.7);
      ctx.fillStyle = `rgba(255,240,190,${0.25 + sweep * 0.6})`;
      ctx.beginPath();
      ctx.arc(tmp[0], tmp[1], clamp(1400 / tmp[2], 2, 9), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTree(ctx, cam, palette, t, depth) {
  const hgt = 13 * t.s;
  const apex = [t.x, t.h + hgt, t.z];
  const baseL = [t.x - 3.4 * t.s, t.h, t.z];
  const baseR = [t.x + 3.4 * t.s, t.h, t.z];
  const pts = [];
  for (const p of [apex, baseR, baseL]) {
    cam.project(p, tmp);
    if (tmp[2] <= 1.5) return;
    pts.push([tmp[0], tmp[1]]);
  }
  const green = [38 + t.tone * 26, 84 + t.tone * 34, 48 + t.tone * 18];
  fillPoly(ctx, pts, shade(green, [0.3, 0.8, -0.4], palette, depth));
}

function drawCloud(ctx, cam, palette, cloud, pos, depth) {
  if (!cloudSprite) cloudSprite = makeCloudSprite();
  cam.project(pos, tmp);
  if (tmp[2] <= 2) return;
  const w = (cloud.s * cam.focal) / depth;
  if (w < 6) return;
  const fogT = clamp((depth - WORLD.fogNear) / (WORLD.fogFar - WORLD.fogNear), 0, 1);
  ctx.globalAlpha = 0.5 * (1 - fogT * 0.75);
  ctx.drawImage(cloudSprite, tmp[0] - w / 2, tmp[1] - w / 4, w, w / 2);
  ctx.globalAlpha = 1;
  void palette;
}

function drawRing(ctx, cam, palette, ring, time) {
  const { pos, normal, state } = ring;
  // Ring plane basis from its normal.
  const up = Math.abs(normal[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let ax = [normal[1] * up[2] - normal[2] * up[1], normal[2] * up[0] - normal[0] * up[2], normal[0] * up[1] - normal[1] * up[0]];
  const al = Math.hypot(...ax) || 1;
  ax = ax.map((v) => v / al);
  const ay = [normal[1] * ax[2] - normal[2] * ax[1], normal[2] * ax[0] - normal[0] * ax[2], normal[0] * ax[1] - normal[1] * ax[0]];
  const radius = 27;
  const segs = 30;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const p = [
      pos[0] + (ax[0] * Math.cos(a) + ay[0] * Math.sin(a)) * radius,
      pos[1] + (ax[1] * Math.cos(a) + ay[1] * Math.sin(a)) * radius,
      pos[2] + (ax[2] * Math.cos(a) + ay[2] * Math.sin(a)) * radius,
    ];
    cam.project(p, tmp);
    if (tmp[2] <= 1.5) return;
    pts.push([tmp[0], tmp[1]]);
  }
  const depth = cam.depthOf(pos);
  const width = clamp(2600 / depth, 1.6, 13);
  const pulse = state === 'next' ? 0.75 + 0.25 * Math.sin(time * 4.2) : 1;
  const colors = {
    next: [`rgba(255,170,40,${0.34 * pulse})`, '#ffb02e', '#fff3d6'],
    todo: ['rgba(150,200,255,0.16)', 'rgba(160,205,255,0.75)', 'rgba(230,245,255,0.9)'],
    done: ['rgba(80,220,140,0.05)', 'rgba(90,225,150,0.3)', 'rgba(200,255,220,0.4)'],
  }[state];
  const stroke = (style, w) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = style;
    ctx.lineWidth = w;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  stroke(colors[0], width * 3.1);
  stroke(colors[1], width * 1.5);
  stroke(colors[2], width * 0.62);

  if (state === 'next') {
    // Light beacon from the ring down to the ground so it reads from miles out.
    const groundY = Math.max(terrain.heightAt(pos[0], pos[2]), 0);
    const top = [pos[0], pos[1] - radius * 0.4, pos[2]];
    const bot = [pos[0], groundY, pos[2]];
    const pTop = [0, 0, 0], pBot = [0, 0, 0];
    cam.project(top, pTop);
    cam.project(bot, pBot);
    if (pTop[2] > 2 && pBot[2] > 2) {
      const grad = ctx.createLinearGradient(0, pTop[1], 0, pBot[1]);
      grad.addColorStop(0, `rgba(255,176,46,${0.4 * pulse})`);
      grad.addColorStop(1, 'rgba(255,176,46,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = clamp(1500 / depth, 2, 10);
      ctx.beginPath();
      ctx.moveTo(pTop[0], pTop[1]);
      ctx.lineTo(pBot[0], pBot[1]);
      ctx.stroke();
    }
  }
  void palette;
}

function drawAircraft(ctx, cam, palette, flight, aircraft, time) {
  const basis = attitudeBasis(flight.heading, flight.pitch, flight.roll);
  const back = [-basis.fwd[0], -basis.fwd[1], -basis.fwd[2]];
  const toWorld = ([x, y, z]) => [
    flight.pos[0] + basis.right[0] * x + basis.up[0] * y + back[0] * z,
    flight.pos[1] + basis.right[1] * x + basis.up[1] * y + back[1] * z,
    flight.pos[2] + basis.right[2] * x + basis.up[2] * y + back[2] * z,
  ];
  const rotNormal = ([x, y, z]) => [
    basis.right[0] * x + basis.up[0] * y + back[0] * z,
    basis.right[1] * x + basis.up[1] * y + back[1] * z,
    basis.right[2] * x + basis.up[2] * y + back[2] * z,
  ];

  const drawn = [];
  for (const f of aircraft.faces) {
    if (f.gear && flight.gear < 0.04) continue;
    const pts = [];
    let depthSum = 0;
    let ok = true;
    for (const p of f.pts) {
      const w = toWorld(p);
      cam.project(w, tmp);
      if (tmp[2] <= 0.4) { ok = false; break; }
      pts.push([tmp[0], tmp[1]]);
      depthSum += tmp[2];
    }
    if (ok) drawn.push({ pts, color: f.color, normal: rotNormal(f.normal), depth: depthSum / f.pts.length });
  }
  drawn.sort((a, b) => b.depth - a.depth);
  for (const f of drawn) {
    // The aeroplane is metres from the camera: no fog, full sun shading.
    const sd = palette.sunDir;
    const diffuse = Math.max(0, f.normal[0] * sd[0] + f.normal[1] * sd[1] + f.normal[2] * sd[2]);
    const light = palette.ambient * (0.5 + 0.66 * diffuse);
    const c = f.color;
    fillPoly(ctx, f.pts, `rgb(${clamp(c[0] * light, 0, 255) | 0},${clamp(c[1] * light, 0, 255) | 0},${clamp(c[2] * light, 0, 255) | 0})`);
  }

  // Propeller: translucent disc with two blurred blades sweeping through it.
  const centre = toWorld(aircraft.propCentre);
  cam.project(centre, tmp);
  if (tmp[2] > 0.4) {
    const r = (aircraft.propRadius * cam.focal) / tmp[2];
    const disc = ctx.createRadialGradient(tmp[0], tmp[1], r * 0.12, tmp[0], tmp[1], r);
    disc.addColorStop(0, 'rgba(60,60,66,0.10)');
    disc.addColorStop(0.82, 'rgba(60,60,66,0.16)');
    disc.addColorStop(0.97, 'rgba(40,40,46,0.2)');
    disc.addColorStop(1, 'rgba(40,40,46,0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(35,35,40,0.4)';
    ctx.lineWidth = Math.max(1.5, r * 0.07);
    for (const off of [0, Math.PI]) {
      const a = flight.propAngle + off;
      ctx.beginPath();
      ctx.moveTo(tmp[0] - Math.cos(a) * r * 0.96, tmp[1] - Math.sin(a) * r * 0.96);
      ctx.lineTo(tmp[0] + Math.cos(a) * r * 0.96, tmp[1] + Math.sin(a) * r * 0.96);
      ctx.stroke();
    }
  }

  // Navigation lights with glow; the amber beacon strobes.
  for (const light of aircraft.lights) {
    if (light.beacon && Math.sin(time * 6.5) < 0.55) continue;
    const w = toWorld(light.pos);
    cam.project(w, tmp);
    if (tmp[2] <= 0.4) continue;
    const r = clamp(26 / tmp[2], 1.6, 5);
    const glow = ctx.createRadialGradient(tmp[0], tmp[1], 0, tmp[0], tmp[1], r * 4);
    glow.addColorStop(0, light.color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], r * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRain(ctx, cam, time) {
  ctx.strokeStyle = 'rgba(200,215,225,0.4)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < 130; i++) {
    const seed = i * 137.5;
    const x = ((seed + time * 260) % (cam.width + 80)) - 40;
    const y = ((seed * 2.7 + time * 980) % (cam.height + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 5, y + 17);
  }
  ctx.stroke();
}

export { PALETTES };
