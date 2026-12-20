// The island: a seeded heightmap (coast, patchwork fields, forested hills, a
// snowy northern spine) flattened into a plateau where the airfield sits.
// The mesh is a regular grid of flat-shaded quads; physics samples the same grid,
// so the ground the pilot sees is the ground the wheels meet.

import { WORLD } from './config.js';
import { fbm, ridge, valueNoise, clamp, lerp, smoothstep } from './noise.js';

const N = Math.round(WORLD.size / WORLD.gridStep); // quads per side
const HALF = WORLD.size / 2;

function rawHeight(x, z) {
  const r = Math.hypot(x, z + 150);
  const island = Math.pow(Math.max(0, 1 - (r / 3350) * (r / 3350)), 1.22);
  const hills = fbm(x, z, 1500, 4, 7);
  const north = smoothstep(700, -1500, z); // mountains gather in the north
  const spine = Math.pow(ridge(x, z, 2100, 13), 2.1) * (0.25 + 0.75 * north);
  let h = -30 + island * (30 + 120 * hills + 300 * spine);
  // A sheltered bay bites into the west coast.
  const bay = Math.exp(-(((x + 2350) / 620) ** 2 + ((z - 350) / 780) ** 2));
  h -= bay * 46;
  // Airfield plateau: an elliptical flat blended into the surrounding land.
  const dx = x - WORLD.airfield.x;
  const dz = (z - WORLD.airfield.z) * 0.78;
  const flat = smoothstep(900, 430, Math.hypot(dx, dz));
  h = lerp(h, WORLD.airfield.elevation, flat);
  return h;
}

export const terrain = {
  heights: new Float32Array((N + 1) * (N + 1)),
  quads: [],
  build() {
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        this.heights[j * (N + 1) + i] = rawHeight(-HALF + i * WORLD.gridStep, -HALF + j * WORLD.gridStep);
      }
    }
    this.quads = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = -HALF + i * WORLD.gridStep;
        const z = -HALF + j * WORLD.gridStep;
        const h00 = this.gridH(i, j);
        const h10 = this.gridH(i + 1, j);
        const h01 = this.gridH(i, j + 1);
        const h11 = this.gridH(i + 1, j + 1);
        const avg = (h00 + h10 + h01 + h11) / 4;
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00), Math.abs(h11 - h10), Math.abs(h11 - h01)) / WORLD.gridStep;
        this.quads.push({
          x, z, h00, h10, h01, h11,
          cx: x + WORLD.gridStep / 2, cz: z + WORLD.gridStep / 2, cy: avg,
          albedo: albedoFor(x + WORLD.gridStep / 2, z + WORLD.gridStep / 2, avg, slope),
          normal: quadNormal(h00, h10, h01, h11),
          water: avg < 0.6,
        });
      }
    }
  },
  gridH(i, j) {
    return this.heights[j * (N + 1) + i];
  },
  // Bilinear ground height for physics and object placement.
  heightAt(x, z) {
    const gx = clamp((x + HALF) / WORLD.gridStep, 0, N - 0.001);
    const gz = clamp((z + HALF) / WORLD.gridStep, 0, N - 0.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const a = this.gridH(i, j);
    const b = this.gridH(i + 1, j);
    const c = this.gridH(i, j + 1);
    const d = this.gridH(i + 1, j + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  },
};

function quadNormal(h00, h10, h01, h11) {
  const s = WORLD.gridStep;
  // Cross of the two diagonals, normalised; y is up.
  const ax = s, ay = h11 - h00, az = s;
  const bx = s, by = h10 - h01, bz = -s;
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

const FIELDS = [
  [116, 158, 74], [141, 178, 84], [186, 196, 104], [214, 190, 110],
  [160, 128, 84], [96, 142, 70], [198, 170, 96], [128, 166, 92],
];

function albedoFor(x, z, h, slope) {
  const patch = valueNoise(x, z, 240, 41);
  const grain = 0.92 + 0.16 * valueNoise(x, z, 55, 43);
  let rgb;
  if (h < 0.6) {
    // Sea floor shading into deep water; the surface gloss is drawn separately.
    const depth = clamp(-h / 26, 0, 1);
    rgb = [lerp(64, 22, depth), lerp(140, 78, depth), lerp(168, 118, depth)];
  } else if (h < 3.5 && slope < 0.25) {
    rgb = [222, 205, 158]; // sand
  } else if (h > 212 && slope < 0.85) {
    rgb = [238, 242, 246]; // snow
  } else if (slope > 0.62 || h > 168) {
    const t = clamp((h - 120) / 120, 0, 1);
    rgb = [lerp(112, 138, t), lerp(102, 132, t), lerp(92, 128, t)]; // rock
  } else if (h < 74 && slope < 0.16) {
    // Patchwork farmland on the coastal plains.
    const cell = Math.floor(patch * FIELDS.length * 0.999);
    rgb = FIELDS[cell].slice();
    if (valueNoise(x, z, 700, 47) > 0.72) rgb = [88, 128, 66]; // a copse breaks the pattern
  } else if (patch > 0.58 && slope < 0.5) {
    rgb = [52, 96, 58]; // forest
  } else {
    const t = clamp(h / 170, 0, 1);
    rgb = [lerp(104, 128, t), lerp(156, 142, t), lerp(78, 92, t)]; // grass to moor
  }
  return [rgb[0] * grain, rgb[1] * grain, rgb[2] * grain];
}
