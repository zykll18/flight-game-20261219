// Software 3D for a 2D canvas: an orientation basis from heading/pitch/roll, a
// pinhole projection, and flat-shaded polygon filling with distance fog.
// World axes: x east, y up, z south. Heading 0 is north, clockwise from above.

import { WORLD } from './config.js';
import { clamp, lerp } from './noise.js';

// Orthonormal basis for an attitude. Returns forward/right/up unit vectors.
export function attitudeBasis(heading, pitch, roll) {
  const sh = Math.sin(heading), ch = Math.cos(heading);
  const sp = Math.sin(pitch), cp = Math.cos(pitch);
  const sr = Math.sin(roll), cr = Math.cos(roll);
  const fwd = [sh * cp, sp, -ch * cp];
  const right0 = [ch, 0, sh];
  const up0 = [-sh * sp, cp, ch * sp];
  const right = [
    right0[0] * cr - up0[0] * sr,
    right0[1] * cr - up0[1] * sr,
    right0[2] * cr - up0[2] * sr,
  ];
  const up = [
    right0[0] * sr + up0[0] * cr,
    right0[1] * sr + up0[1] * cr,
    right0[2] * sr + up0[2] * cr,
  ];
  return { fwd, right, up };
}

export class Camera {
  constructor() {
    this.pos = [0, 200, 1600];
    this.heading = 0;
    this.pitch = 0;
    this.roll = 0;
    this.fov = 1.13; // vertical, radians (~65 deg)
    this.width = 1280;
    this.height = 800;
  }
  resize(w, h) {
    this.width = w;
    this.height = h;
  }
  get focal() {
    return (this.height / 2) / Math.tan(this.fov / 2);
  }
  beginFrame() {
    this.basis = attitudeBasis(this.heading, this.pitch, this.roll);
  }
  // World point -> [screenX, screenY, depth]; depth <= 0 means behind the camera.
  project(p, out) {
    const dx = p[0] - this.pos[0];
    const dy = p[1] - this.pos[1];
    const dz = p[2] - this.pos[2];
    const { fwd, right, up } = this.basis;
    const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
    out[2] = cz;
    if (cz <= 0.1) return out;
    const cx = dx * right[0] + dy * right[1] + dz * right[2];
    const cy = dx * up[0] + dy * up[1] + dz * up[2];
    const f = this.focal;
    out[0] = this.width / 2 + (f * cx) / cz;
    out[1] = this.height / 2 - (f * cy) / cz;
    return out;
  }
  depthOf(p) {
    const { fwd } = this.basis;
    return (p[0] - this.pos[0]) * fwd[0] + (p[1] - this.pos[1]) * fwd[1] + (p[2] - this.pos[2]) * fwd[2];
  }
  distTo(p) {
    return Math.hypot(p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]);
  }
}

// Shade an albedo rgb by sun diffuse + ambient, then melt it into the fog colour.
export function shade(rgb, normal, palette, dist) {
  const sd = palette.sunDir;
  const diffuse = Math.max(0, normal[0] * sd[0] + normal[1] * sd[1] + normal[2] * sd[2]);
  const light = palette.ambient * (0.52 + 0.62 * diffuse);
  const fogT = clamp((dist - WORLD.fogNear) / (WORLD.fogFar - WORLD.fogNear), 0, 1);
  const f = fogT * fogT * (3 - 2 * fogT);
  const fog = palette.fog;
  const r = lerp(rgb[0] * light, fog[0], f);
  const g = lerp(rgb[1] * light, fog[1], f);
  const b = lerp(rgb[2] * light, fog[2], f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function fogMix(rgb, palette, dist) {
  const fogT = clamp((dist - WORLD.fogNear) / (WORLD.fogFar - WORLD.fogNear), 0, 1);
  const f = fogT * fogT * (3 - 2 * fogT);
  const fog = palette.fog;
  return `rgb(${lerp(rgb[0], fog[0], f) | 0},${lerp(rgb[1], fog[1], f) | 0},${lerp(rgb[2], fog[2], f) | 0})`;
}

// Fill a projected polygon; pts are [x, y] screen pairs. A hairline stroke in the
// same colour hides seams between neighbouring terrain quads.
export function fillPoly(ctx, pts, style) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
  ctx.strokeStyle = style;
  ctx.lineWidth = 1;
  ctx.stroke();
}
