// The built world on the island: runway and its markings and lights, hangars and
// a tower by the apron, a fishing village on the south coast, pine forest and
// drifting cloud puffs. Placement is seeded, so the island is one fixed place.

import { WORLD } from './config.js';
import { makeRng, valueNoise, clamp } from './noise.js';
import { terrain } from './terrain.js';

const AF = WORLD.airfield;
const RWY = WORLD.runway;

export const world = {
  buildings: [],
  trees: [],
  clouds: [],
  build() {
    this.buildings = [];
    this.trees = [];
    this.clouds = [];
    const rng = makeRng(20261219);

    // Airfield buildings east of the runway: two hangars, tower, clubhouse.
    const hangar = (x, z, w, d, h) => this.buildings.push({
      x, z, w, d, h, wall: [168, 172, 176], roof: [96, 104, 112], roofStyle: 'arc',
    });
    hangar(150, 820, 46, 34, 13);
    hangar(152, 910, 46, 34, 13);
    this.buildings.push({ x: 120, z: 1010, w: 14, d: 14, h: 26, wall: [226, 220, 204], roof: [70, 76, 84], roofStyle: 'flat', tower: true });
    this.buildings.push({ x: 118, z: 1085, w: 34, d: 20, h: 9, wall: [238, 230, 210], roof: [178, 84, 52], roofStyle: 'pitch' });
    this.buildings.push({ x: 116, z: 1140, w: 26, d: 16, h: 8, wall: [232, 224, 200], roof: [120, 90, 70], roofStyle: 'pitch' });
    // Fuel drums and crates on the apron read as airfield clutter from the air.
    for (let i = 0; i < 7; i++) {
      this.buildings.push({
        x: 96 + rng() * 26, z: 860 + rng() * 90, w: 2.4, d: 2.4, h: 2.6,
        wall: [196, 120, 60], roof: [150, 92, 46], roofStyle: 'flat',
      });
    }

    // Village: whitewashed houses with terracotta roofs along the south shore.
    const roofTones = [[186, 92, 58], [172, 82, 54], [198, 104, 66], [150, 76, 60]];
    for (let i = 0; i < 46; i++) {
      const x = 620 + rng() * 780;
      const z = 1560 + rng() * 420 + Math.sin(x / 300) * 60;
      const h = terrain.heightAt(x, z);
      if (h < 2.5 || h > 60) continue;
      this.buildings.push({
        x, z, w: 11 + rng() * 9, d: 10 + rng() * 8, h: 6 + rng() * 5,
        wall: [240, 236, 224], roof: roofTones[(rng() * roofTones.length) | 0],
        roofStyle: 'pitch', rot: (rng() - 0.5) * 0.7,
      });
    }
    // A lighthouse on the south-west point.
    this.buildings.push({ x: -1980, z: 1480, w: 9, d: 9, h: 34, wall: [244, 244, 240], roof: [200, 60, 48], roofStyle: 'flat', lighthouse: true });

    // Pine forest where the noise and altitude agree; none on fields or the plateau.
    for (let i = 0; i < 2600 && this.trees.length < 850; i++) {
      const x = (rng() * 2 - 1) * 3100;
      const z = (rng() * 2 - 1) * 3100;
      const h = terrain.heightAt(x, z);
      if (h < 6 || h > 185) continue;
      if (Math.hypot(x - AF.x, (z - AF.z) * 0.78) < 760) continue;
      if (valueNoise(x, z, 240, 41) < 0.56) continue;
      this.trees.push({ x, z, h, s: 0.75 + rng() * 0.8, tone: rng() });
    }

    // Cloud puffs in two layers, kept clear of the ring courses' heartland.
    for (let i = 0; i < 44; i++) {
      this.clouds.push({
        x: (rng() * 2 - 1) * 3400,
        y: 400 + rng() * 320,
        z: (rng() * 2 - 1) * 3400,
        s: 100 + rng() * 170,
        drift: 1.5 + rng() * 2.5,
      });
    }
  },

  // Is a ground point on the runway strip (with a small shoulder allowance)?
  onRunway(x, z) {
    return Math.abs(x - AF.x) <= RWY.width / 2 + 3 &&
      Math.abs(z - AF.z) <= RWY.length / 2;
  },
  runwayDistance(x, z) {
    const dx = Math.max(0, Math.abs(x - AF.x) - RWY.width / 2);
    const dz = Math.max(0, Math.abs(z - AF.z) - RWY.length / 2);
    return Math.hypot(dx, dz);
  },
};

// Runway furniture positions, shared by the renderer and the landing logic.
export const runwayLights = (() => {
  const lights = [];
  const half = RWY.length / 2;
  for (let z = -half; z <= half; z += 78) {
    lights.push({ x: AF.x - RWY.width / 2 - 4, z: AF.z + z });
    lights.push({ x: AF.x + RWY.width / 2 + 4, z: AF.z + z });
  }
  return lights;
})();

export function clamp01(v) { return clamp(v, 0, 1); }
