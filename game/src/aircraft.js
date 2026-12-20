// The aeroplane: a cream-and-ember low-wing sport plane built from flat-shaded
// faces in local metres (x right, y up, z toward the tail, nose at -z).
// Faces carry an albedo and a precomputed normal; the scene rotates them into
// the world each frame. Gear faces are flagged so they fold away in flight.

const CREAM = [242, 234, 216];
const EMBER = [233, 104, 42];
const CHARCOAL = [46, 50, 58];
const CANOPY = [34, 56, 80];
const TYRE = [30, 30, 34];
const STRUT = [150, 154, 160];

function face(pts, color, extra = {}) {
  const [a, b, c] = pts;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { pts, color, normal: [nx / len, ny / len, nz / len], ...extra };
}

// One octagonal fuselage ring: centre height, half-width, half-height at station z.
function ring(z, cy, hw, hh) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    pts.push([Math.cos(a) * hw, cy + Math.sin(a) * hh, z]);
  }
  return pts;
}

function loft(faces, rings, colorFor) {
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const quad = [rings[s][i], rings[s][j], rings[s + 1][j], rings[s + 1][i]];
      faces.push(face(quad, colorFor(s, i)));
    }
  }
}

function box(faces, cx, cy, cz, sx, sy, sz, color, extra = {}) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2;
  const y0 = cy - sy / 2, y1 = cy + sy / 2;
  const z0 = cz - sz / 2, z1 = cz + sz / 2;
  const quads = [
    [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], // top
    [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], // bottom
    [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], // front
    [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], // back
    [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], // left
    [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], // right
  ];
  for (const q of quads) faces.push(face(q, color, extra));
}

// A tapered wing panel from root to tip with dihedral, split so the outer panel
// can wear the ember tip colour.
function wingPanel(faces, side) {
  const root = { x: 0.55 * side, y: -0.28, zLead: -1.55, zTrail: 0.15, t: 0.17 };
  const mid = { x: 3.7 * side, y: 0.02, zLead: -1.32, zTrail: -0.02, t: 0.13 };
  const tip = { x: 5.0 * side, y: 0.22, zLead: -1.18, zTrail: -0.14, t: 0.09 };
  const section = (s) => ({
    tl: [s.x, s.y + s.t / 2, s.zLead], tt: [s.x, s.y + s.t / 2, s.zTrail],
    bl: [s.x, s.y - s.t / 2, s.zLead], bt: [s.x, s.y - s.t / 2, s.zTrail],
  });
  const R = section(root), M = section(mid), T = section(tip);
  const panels = [
    [R, M, CREAM], [M, T, EMBER],
  ];
  for (const [A, B, color] of panels) {
    faces.push(face([A.tl, B.tl, B.tt, A.tt], color));            // top
    faces.push(face([A.bt, B.bt, B.bl, A.bl], color));            // bottom
    faces.push(face([A.bl, B.bl, B.tl, A.tl], color));            // leading edge
    faces.push(face([A.tt, B.tt, B.bt, A.bt], color));            // trailing edge
  }
  faces.push(face([T.bl, T.bt, T.tt, T.tl], EMBER));              // tip cap
}

export function buildAircraft() {
  const faces = [];

  // Fuselage loft: spinner backplate to tail tip. The top spine behind the
  // canopy and the cowling cheeks wear ember; the anti-glare panel is charcoal.
  const rings = [
    ring(-3.35, 0.05, 0.34, 0.38),
    ring(-2.7, 0.05, 0.52, 0.56),
    ring(-1.6, 0.08, 0.58, 0.62),
    ring(-0.4, 0.1, 0.6, 0.64),
    ring(0.8, 0.12, 0.55, 0.58),
    ring(2.0, 0.18, 0.4, 0.44),
    ring(3.1, 0.3, 0.24, 0.3),
    ring(3.95, 0.42, 0.07, 0.12),
  ];
  loft(faces, rings, (s, i) => {
    const top = i === 1 || i === 2;       // upper faces of the octagon
    if (s === 0 && top) return CHARCOAL;   // anti-glare panel
    if (s >= 4 && top) return EMBER;       // spine stripe to the tail
    if ((i === 0 || i === 3) && s >= 1 && s <= 3) return EMBER; // cheatline cheeks
    return CREAM;
  });
  // Spinner cone.
  const nose = [0, 0.05, -3.95];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    faces.push(face([rings[0][j], rings[0][i], nose], EMBER));
  }

  // Bubble canopy: a half-loft sitting on the fuselage crown.
  const canopyRings = [
    ring(-1.45, 0.52, 0.3, 0.2),
    ring(-0.9, 0.66, 0.44, 0.34),
    ring(0.1, 0.68, 0.46, 0.36),
    ring(0.85, 0.56, 0.32, 0.22),
  ];
  loft(faces, canopyRings, () => CANOPY);

  wingPanel(faces, 1);
  wingPanel(faces, -1);

  // Tailplane and fin, ember-tipped.
  box(faces, 0, 0.48, 3.55, 3.5, 0.1, 0.95, CREAM);
  box(faces, 1.55, 0.48, 3.55, 0.5, 0.11, 0.95, EMBER);
  box(faces, -1.55, 0.48, 3.55, 0.5, 0.11, 0.95, EMBER);
  const fin = [
    [0, 0.55, 2.55], [0, 1.62, 3.35], [0, 1.62, 3.95], [0, 0.5, 4.0],
  ];
  faces.push(face(fin, EMBER));
  faces.push(face([...fin].reverse(), EMBER));
  const finFlash = [[0.01, 1.05, 3.05], [0.01, 1.6, 3.42], [0.01, 1.6, 3.92], [0.01, 1.02, 3.95]];
  faces.push(face(finFlash, CREAM));
  faces.push(face(finFlash.map(([x, y, z]) => [-x, y, z]).reverse(), CREAM));

  // Landing gear: nose leg and two mains, wheels as squat boxes.
  const gear = { gear: true };
  box(faces, 0, -0.85, -2.35, 0.09, 0.75, 0.09, STRUT, gear);
  box(faces, 0, -1.28, -2.35, 0.2, 0.42, 0.42, TYRE, gear);
  for (const side of [1, -1]) {
    box(faces, 1.05 * side, -0.78, -0.55, 0.1, 0.8, 0.1, STRUT, gear);
    box(faces, 1.05 * side, -1.28, -0.55, 0.26, 0.5, 0.5, TYRE, gear);
    box(faces, 1.05 * side, -1.28, -0.55, 0.3, 0.24, 0.24, STRUT, gear);
  }

  return {
    faces,
    propCentre: [0, 0.05, -3.62],
    propRadius: 1.12,
    // Navigation lights: red port, green starboard, white tail, amber beacon.
    lights: [
      { pos: [-5.0, 0.24, -0.7], color: '#ff4444' },
      { pos: [5.0, 0.24, -0.7], color: '#33ff77' },
      { pos: [0, 0.45, 4.0], color: '#ffffff' },
      { pos: [0, 1.66, 3.6], color: '#ffaa22', beacon: true },
    ],
  };
}
