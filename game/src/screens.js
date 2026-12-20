// Title, mission-complete and crash screens, drawn over the live island so the
// game never leaves its world. The title carries the mission select and the
// full control list; the end screens break the score down line by line.

import { MISSIONS } from './config.js';

const GOLD = '#ffb02e';
const INK = '#f4f8fb';
const DIM = 'rgba(205,225,240,0.85)';

function shade(ctx, W, H, alpha) {
  ctx.fillStyle = `rgba(6,12,22,${alpha})`;
  ctx.fillRect(0, 0, W, H);
}

function centred(ctx, text, x, y, font, color) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export function drawTitle(ctx, cam, selected, time) {
  const W = cam.width, H = cam.height, u = H / 800;
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(6,12,22,0.42)');
  grad.addColorStop(0.55, 'rgba(6,12,22,0.08)');
  grad.addColorStop(1, 'rgba(6,12,22,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  centred(ctx, 'E M B E R   S K I E S', W / 2, H * 0.16, `800 ${76 * u}px Georgia, serif`, INK);
  centred(ctx, 'Thread the rings. Mind the fuel. Bring her home.', W / 2, H * 0.16 + 58 * u,
    `italic 600 ${21 * u}px Georgia, serif`, GOLD);

  // Mission cards.
  const cardW = 330 * u, cardH = 148 * u, gap = 26 * u;
  const totalW = cardW * 3 + gap * 2;
  const x0 = W / 2 - totalW / 2;
  const y0 = H * 0.40;
  MISSIONS.forEach((m, i) => {
    const x = x0 + i * (cardW + gap);
    const active = i === selected;
    ctx.fillStyle = active ? 'rgba(20,34,52,0.92)' : 'rgba(10,20,34,0.78)';
    ctx.strokeStyle = active ? GOLD : 'rgba(160,205,230,0.4)';
    ctx.lineWidth = active ? 2.6 : 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y0, cardW, cardH, 12);
    ctx.fill();
    ctx.stroke();
    centred(ctx, `${i + 1}`, x + cardW / 2, y0 + 26 * u, `800 ${17 * u}px system-ui, sans-serif`, GOLD);
    centred(ctx, m.name, x + cardW / 2, y0 + 56 * u, `800 ${27 * u}px Georgia, serif`, INK);
    centred(ctx, m.when, x + cardW / 2, y0 + 86 * u, `600 ${15 * u}px system-ui, sans-serif`, GOLD);
    centred(ctx, m.brief, x + cardW / 2, y0 + 114 * u, `500 ${14.5 * u}px system-ui, sans-serif`, DIM);
    centred(ctx, `${m.rings.length} rings · fuel ${m.fuel}`, x + cardW / 2, y0 + 134 * u,
      `600 ${13.5 * u}px system-ui, sans-serif`, DIM);
  });

  const pulse = 0.72 + 0.28 * Math.sin(time * 3.2);
  ctx.globalAlpha = pulse;
  centred(ctx, 'Press  ENTER  to fly', W / 2, H * 0.40 + 196 * u, `800 ${26 * u}px system-ui, sans-serif`, '#fff');
  ctx.globalAlpha = 1;

  const controls = [
    'Mouse drag or WASD / arrows — stick        Q / E — rudder',
    'Shift / Ctrl — throttle        Space — brake        C — cockpit / chase',
    'G — gear        F — flaps        P — pause        R — restart        M — mute',
  ];
  controls.forEach((line, i) => {
    centred(ctx, line, W / 2, H - (86 - i * 27) * u, `600 ${15.5 * u}px system-ui, sans-serif`, DIM);
  });
}

export function drawComplete(ctx, cam, result) {
  const W = cam.width, H = cam.height, u = H / 800;
  shade(ctx, W, H, 0.45);
  const pw = 560 * u, ph = 470 * u;
  const x = W / 2 - pw / 2, y = H / 2 - ph / 2;
  ctx.fillStyle = 'rgba(10,20,34,0.94)';
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, pw, ph, 16);
  ctx.fill();
  ctx.stroke();
  centred(ctx, 'MISSION COMPLETE', W / 2, y + 58 * u, `800 ${38 * u}px Georgia, serif`, GOLD);
  centred(ctx, result.grade, W / 2, y + 102 * u, `italic 600 ${21 * u}px Georgia, serif`, INK);

  const rows = [
    [`Rings threaded  ${result.rings} / ${result.ringTotal}`, result.ringScore],
    ['Time bonus', result.timeBonus],
    ['Landing', result.landingScore],
    ['Fuel remaining', result.fuelBonus],
    ['Damage', -result.damagePenalty],
  ];
  ctx.font = `600 ${19 * u}px system-ui, sans-serif`;
  rows.forEach(([label, value], i) => {
    const ry = y + (158 + i * 42) * u;
    ctx.fillStyle = DIM;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 56 * u, ry);
    ctx.fillStyle = value < 0 ? '#ff8a7a' : INK;
    ctx.textAlign = 'right';
    ctx.fillText(String(value), x + pw - 56 * u, ry);
  });
  ctx.strokeStyle = 'rgba(255,176,46,0.5)';
  ctx.beginPath();
  ctx.moveTo(x + 56 * u, y + 378 * u);
  ctx.lineTo(x + pw - 56 * u, y + 378 * u);
  ctx.stroke();
  ctx.fillStyle = DIM;
  ctx.textAlign = 'left';
  ctx.font = `700 ${21 * u}px system-ui, sans-serif`;
  ctx.fillText('TOTAL', x + 56 * u, y + 406 * u);
  ctx.fillStyle = GOLD;
  ctx.textAlign = 'right';
  ctx.font = `800 ${30 * u}px system-ui, sans-serif`;
  ctx.fillText(String(result.total), x + pw - 56 * u, y + 406 * u);
  centred(ctx, 'ENTER — fly again        ESC — title', W / 2, y + ph - 28 * u,
    `600 ${15 * u}px system-ui, sans-serif`, DIM);
}

export function drawCrash(ctx, cam, reason, ringsDone, ringTotal) {
  const W = cam.width, H = cam.height, u = H / 800;
  shade(ctx, W, H, 0.5);
  centred(ctx, 'DOWN', W / 2, H * 0.36, `800 ${84 * u}px Georgia, serif`, '#ff6a55');
  centred(ctx, reason, W / 2, H * 0.36 + 70 * u, `italic 600 ${23 * u}px Georgia, serif`, INK);
  centred(ctx, `Rings threaded: ${ringsDone} of ${ringTotal}`, W / 2, H * 0.36 + 116 * u,
    `600 ${18 * u}px system-ui, sans-serif`, DIM);
  centred(ctx, 'ENTER — try again        ESC — title', W / 2, H * 0.62,
    `700 ${19 * u}px system-ui, sans-serif`, '#fff');
}

export function drawPaused(ctx, cam) {
  const W = cam.width, H = cam.height, u = H / 800;
  shade(ctx, W, H, 0.4);
  centred(ctx, 'PAUSED', W / 2, H * 0.44, `800 ${52 * u}px Georgia, serif`, INK);
  centred(ctx, 'P — resume        R — restart        ESC — title', W / 2, H * 0.44 + 58 * u,
    `600 ${17 * u}px system-ui, sans-serif`, DIM);
}
