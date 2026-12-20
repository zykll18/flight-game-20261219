// Cockpit view furniture: a glareshield and instrument panel with six lit
// gauges (airspeed, attitude, altimeter, compass card, vertical speed, RPM),
// annunciator lights and windshield pillars, drawn over the 3D scene.

import { clamp } from './noise.js';
import { stallSpeed } from './flight.js';

const FACE = '#141a21';
const BEZEL = '#2c333c';
const CREAM = '#f2ead8';
const AMBER = '#ffb02e';

function gauge(ctx, cx, cy, r, label) {
  const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.25);
  glow.addColorStop(0, 'rgba(255,190,110,0.20)');
  glow.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = BEZEL;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = FACE;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(240,230,210,0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.max(9, r * 0.17)}px system-ui, sans-serif`;
  ctx.fillText(label, cx, cy + r * 0.52);
  // Glass highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.3, cy - r * 0.42, r * 0.42, r * 0.2, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

function needle(ctx, cx, cy, r, angle, color = CREAM, width = 3) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.74, cy + Math.sin(angle) * r * 0.74);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
}

function dialTicks(ctx, cx, cy, r, from, to, step, majorEvery, format) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let v = from; v <= to + 0.001; v += step) {
    const t = (v - from) / (to - from);
    const a = Math.PI * 0.75 + t * Math.PI * 1.5;
    const major = Math.abs(v / majorEvery - Math.round(v / majorEvery)) < 0.001;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * (major ? 0.66 : 0.74), cy + Math.sin(a) * r * (major ? 0.66 : 0.74));
    ctx.lineTo(cx + Math.cos(a) * r * 0.84, cy + Math.sin(a) * r * 0.84);
    ctx.stroke();
    if (major && format) {
      ctx.fillStyle = CREAM;
      ctx.font = `700 ${r * 0.21}px system-ui, sans-serif`;
      ctx.fillText(format(v), cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5);
    }
  }
}

const dialAngle = (value, from, to) =>
  Math.PI * 0.75 + clamp((value - from) / (to - from), 0, 1) * Math.PI * 1.5;

export function drawCockpit(ctx, cam, flight, time) {
  const W = cam.width, H = cam.height;
  const u = H / 800;
  const panelTop = H * 0.615;

  // Windshield pillars and glareshield.
  ctx.fillStyle = '#1b2129';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(W * 0.055, 0); ctx.lineTo(W * 0.16, panelTop); ctx.lineTo(0, panelTop + 30 * u);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W * 0.945, 0); ctx.lineTo(W * 0.84, panelTop); ctx.lineTo(W, panelTop + 30 * u);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W * 0.497, 0); ctx.lineTo(W * 0.503, 0); ctx.lineTo(W * 0.505, panelTop); ctx.lineTo(W * 0.495, panelTop);
  ctx.closePath(); ctx.fill();

  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, H);
  panelGrad.addColorStop(0, '#232b35');
  panelGrad.addColorStop(0.12, '#1a212b');
  panelGrad.addColorStop(1, '#10151d');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26 * u);
  ctx.quadraticCurveTo(W / 2, panelTop - 34 * u, W, panelTop + 26 * u);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26 * u);
  ctx.quadraticCurveTo(W / 2, panelTop - 34 * u, W, panelTop + 26 * u);
  ctx.stroke();

  const kt = flight.speed * 1.944;
  const ft = flight.pos[1] * 3.281;
  const headingDeg = ((flight.heading * 180) / Math.PI % 360 + 360) % 360;
  const gy = panelTop + 120 * u;
  const r = 74 * u;
  const centres = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5].map((i) => W * (0.14 + i * 0.12));

  // Airspeed with stall and flap arcs.
  gauge(ctx, centres[0], gy, r, 'KNOTS');
  const stallKt = stallSpeed(flight) * 1.944;
  ctx.strokeStyle = '#e5483c';
  ctx.lineWidth = 5 * u;
  ctx.beginPath();
  ctx.arc(centres[0], gy, r * 0.78, dialAngle(0, 0, 220), dialAngle(stallKt, 0, 220));
  ctx.stroke();
  ctx.strokeStyle = '#57d98a';
  ctx.beginPath();
  ctx.arc(centres[0], gy, r * 0.78, dialAngle(stallKt, 0, 220), dialAngle(150, 0, 220));
  ctx.stroke();
  dialTicks(ctx, centres[0], gy, r, 0, 220, 10, 40, (v) => String(v));
  needle(ctx, centres[0], gy, r, dialAngle(kt, 0, 220));

  // Attitude indicator: sky/ground ball behind a fixed symbol.
  gauge(ctx, centres[1], gy, r, 'ATTITUDE');
  ctx.save();
  ctx.beginPath();
  ctx.arc(centres[1], gy, r * 0.86, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(centres[1], gy);
  ctx.rotate(-flight.roll);
  const pitchPx = flight.pitch * r * 1.5;
  ctx.fillStyle = '#3f7fbf';
  ctx.fillRect(-r, -r + pitchPx, r * 2, r);
  ctx.fillStyle = '#7a5a38';
  ctx.fillRect(-r, pitchPx, r * 2, r);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  for (const d of [-20, -10, 10, 20]) {
    const y = pitchPx - d * r * 0.026;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, y);
    ctx.lineTo(r * 0.3, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4 * u;
  ctx.beginPath();
  ctx.moveTo(centres[1] - r * 0.55, gy);
  ctx.lineTo(centres[1] - r * 0.16, gy);
  ctx.lineTo(centres[1] - r * 0.16, gy + r * 0.14);
  ctx.moveTo(centres[1] + r * 0.55, gy);
  ctx.lineTo(centres[1] + r * 0.16, gy);
  ctx.lineTo(centres[1] + r * 0.16, gy + r * 0.14);
  ctx.stroke();

  // Altimeter: long needle hundreds, short needle thousands.
  gauge(ctx, centres[2], gy, r, 'ALT FT');
  dialTicks(ctx, centres[2], gy, r, 0, 1000, 100, 200, (v) => String(v / 100));
  needle(ctx, centres[2], gy, r * 0.62, -Math.PI / 2 + (ft / 1000) * Math.PI * 2, AMBER, 4.4 * u);
  needle(ctx, centres[2], gy, r, -Math.PI / 2 + ((ft % 1000) / 1000) * Math.PI * 2);

  // Compass card.
  gauge(ctx, centres[3], gy, r, 'HEADING');
  ctx.save();
  ctx.translate(centres[3], gy);
  ctx.rotate(-flight.heading);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let d = 0; d < 360; d += 15) {
    const a = (d * Math.PI) / 180 - Math.PI / 2;
    const major = d % 45 === 0;
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
    ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[d];
      ctx.fillStyle = d === 0 ? AMBER : CREAM;
      ctx.font = `700 ${r * 0.2}px system-ui, sans-serif`;
      ctx.fillText(label, Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52);
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(centres[3], gy - r * 0.92);
  ctx.lineTo(centres[3] - 7 * u, gy - r * 0.74);
  ctx.lineTo(centres[3] + 7 * u, gy - r * 0.74);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.font = `700 ${r * 0.24}px system-ui, sans-serif`;
  ctx.fillText(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, centres[3], gy + r * 0.3);

  // Vertical speed.
  gauge(ctx, centres[4], gy, r, 'VERT FT/M');
  const fpm = flight.vspeed * 196.85;
  dialTicks(ctx, centres[4], gy, r, -2000, 2000, 500, 1000, (v) => String(Math.abs(v) / 1000));
  needle(ctx, centres[4], gy, r, dialAngle(fpm, -2000, 2000));

  // RPM / throttle.
  gauge(ctx, centres[5], gy, r, 'RPM x100');
  dialTicks(ctx, centres[5], gy, r, 0, 28, 2, 10, (v) => String(v));
  const rpm = flight.engineOn ? 6 + flight.throttle * 19 : 0;
  needle(ctx, centres[5], gy, r, dialAngle(rpm, 0, 28), AMBER);

  // Annunciator lights.
  const lights = [
    ['STALL', flight.stall, '#ff4a3c'],
    ['GEAR', flight.gear > 0.95, '#57d98a'],
    ['FLAP', flight.flaps > 0, AMBER],
    ['FUEL', flight.fuel < 15, '#ff8a3c'],
    ['ENG', !flight.engineOn, '#ff4a3c'],
  ];
  const ly = panelTop + 226 * u;
  lights.forEach(([label, on, color], i) => {
    const x = W * 0.5 + (i - 2) * 118 * u;
    const blink = label === 'STALL' && Math.sin(time * 9) < 0;
    ctx.fillStyle = on && !blink ? color : 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.roundRect(x - 46 * u, ly - 15 * u, 92 * u, 30 * u, 5);
    ctx.fill();
    ctx.fillStyle = on && !blink ? '#14100a' : 'rgba(230,225,210,0.5)';
    ctx.font = `800 ${15 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, ly + 1);
  });

  // Yoke silhouette, turning with the stick.
  const yokeX = W * 0.5, yokeY = H - 8 * u;
  ctx.save();
  ctx.translate(yokeX, yokeY);
  ctx.rotate(flight.roll * 0.55);
  ctx.strokeStyle = '#0d1117';
  ctx.lineWidth = 17 * u;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-118 * u, -52 * u);
  ctx.quadraticCurveTo(0, -96 * u, 118 * u, -52 * u);
  ctx.stroke();
  ctx.lineWidth = 21 * u;
  ctx.beginPath();
  ctx.moveTo(0, -72 * u);
  ctx.lineTo(0, 6 * u);
  ctx.stroke();
  ctx.fillStyle = '#232b35';
  ctx.beginPath();
  ctx.roundRect(-34 * u, -92 * u, 68 * u, 40 * u, 9);
  ctx.fill();
  ctx.fillStyle = AMBER;
  ctx.font = `800 ${15 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('EMBER', 0, -71 * u);
  ctx.restore();
}
