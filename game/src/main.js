// Ember Skies — main loop and mission logic.
//
// States: title (live island backdrop, mission select), flying (chase or
// cockpit camera), paused, complete, crashed. A mission is a ring course flown
// in order, finished by landing on the runway; score rewards rings, a quick
// circuit, a gentle touchdown and fuel left in the tanks.

import { MISSIONS, PALETTES, WORLD } from './config.js';
import { clamp } from './noise.js';
import { terrain } from './terrain.js';
import { world } from './world.js';
import { buildAircraft } from './aircraft.js';
import { createFlight, updateFlight } from './flight.js';
import { Camera, attitudeBasis } from './render3d.js';
import { drawScene } from './scene.js';
import { drawHud } from './hud.js';
import { drawCockpit } from './cockpit.js';
import { drawTitle, drawComplete, drawCrash, drawPaused } from './screens.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const cam = new Camera();
const input = createInput(canvas);
const audio = createAudio();
const aircraft = buildAircraft();

terrain.build();
world.build();

const game = {
  state: 'title',
  selected: 0,
  mission: MISSIONS[0],
  flight: null,
  rings: [],
  score: 0,
  elapsed: 0,
  message: null,
  cameraMode: 'chase',
  result: null,
  crashReason: '',
  endTimer: 0,
  time: 0,
  titleAngle: 2.4,
  shot: new URLSearchParams(location.search).get('shot'),
};

function ringCourse(mission) {
  const points = mission.rings.map(([x, y, z]) => [x, y, z]);
  const start = [WORLD.airfield.x, 120, WORLD.airfield.z + 200];
  return points.map((pos, i) => {
    const from = i === 0 ? start : points[i - 1];
    const d = [pos[0] - from[0], pos[1] - from[1], pos[2] - from[2]];
    const len = Math.hypot(...d) || 1;
    return { pos, normal: d.map((v) => v / len), state: i === 0 ? 'next' : 'todo', prevSide: null };
  });
}

function startMission(index) {
  game.selected = index;
  game.mission = MISSIONS[index];
  game.flight = createFlight(game.mission);
  game.rings = ringCourse(game.mission);
  game.score = 0;
  game.elapsed = 0;
  game.result = null;
  game.endTimer = 0;
  game.state = 'flying';
  say(`${game.mission.name} — full throttle (Shift), rotate at 65 kt`, 5);
  status.textContent = `${game.mission.name} started`;
}

function say(text, seconds = 3) {
  game.message = { text, until: game.time + seconds };
}

function nextRing() {
  return game.rings.find((r) => r.state === 'next') || null;
}

function checkRings(prevPos) {
  const ring = nextRing();
  if (!ring) return;
  const f = game.flight;
  const side = (p) =>
    (p[0] - ring.pos[0]) * ring.normal[0] +
    (p[1] - ring.pos[1]) * ring.normal[1] +
    (p[2] - ring.pos[2]) * ring.normal[2];
  const before = side(prevPos);
  const after = side(f.pos);
  if (before <= 0 && after > 0) {
    const t = before / (before - after);
    const cross = [
      prevPos[0] + (f.pos[0] - prevPos[0]) * t,
      prevPos[1] + (f.pos[1] - prevPos[1]) * t,
      prevPos[2] + (f.pos[2] - prevPos[2]) * t,
    ];
    const radial = Math.hypot(cross[0] - ring.pos[0], cross[1] - ring.pos[1], cross[2] - ring.pos[2]);
    if (radial < 27) {
      ring.state = 'done';
      game.score += 1000;
      audio.ring();
      const done = game.rings.filter((r) => r.state === 'done').length;
      const upcoming = nextRing();
      if (upcoming) {
        upcoming.state = 'next';
        say(`Ring ${done} of ${game.rings.length} — next one ahead`);
      } else {
        say('Course clear — land on the runway', 5);
      }
      status.textContent = `Ring ${done} of ${game.rings.length}`;
    }
  }
}

function finishMission() {
  const f = game.flight;
  const done = game.rings.filter((r) => r.state === 'done').length;
  const landingScores = {
    'Butter-smooth': 1500, 'A good landing': 1100, 'Firm arrival': 700,
    'Rough-field landing': 450, 'Heavy arrival': 250, 'Belly landing': 150,
  };
  const result = {
    grade: f.touchdown ? f.touchdown.grade : 'Down safe',
    rings: done,
    ringTotal: game.rings.length,
    ringScore: done * 1000,
    timeBonus: Math.max(0, Math.round(2400 - game.elapsed * 6)),
    landingScore: landingScores[f.touchdown?.grade] ?? 400,
    fuelBonus: Math.round(f.fuel * 8),
    damagePenalty: Math.round(f.damage * 12),
  };
  result.total = result.ringScore + result.timeBonus + result.landingScore +
    result.fuelBonus - result.damagePenalty;
  game.result = result;
  game.state = 'complete';
  audio.fanfare();
  status.textContent = `Mission complete, score ${result.total}`;
}

function handlePresses() {
  for (const key of input.takePresses()) {
    audio.unlock();
    if (game.state === 'title') {
      if (key === '1' || key === '2' || key === '3') { game.selected = Number(key) - 1; audio.click(); }
      if (key === 'arrowleft' || key === 'a') game.selected = (game.selected + 2) % 3;
      if (key === 'arrowright' || key === 'd') game.selected = (game.selected + 1) % 3;
      if (key === 'enter' || key === ' ') startMission(game.selected);
    } else if (game.state === 'flying') {
      const f = game.flight;
      if (key === 'c') {
        game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
        say(game.cameraMode === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.6);
      }
      if (key === 'g' && !f.onGround) {
        f.gearTarget = f.gearTarget > 0.5 ? 0 : 1;
        say(f.gearTarget ? 'Gear coming down' : 'Gear coming up', 1.8);
      }
      if (key === 'f') {
        f.flaps = (f.flaps + 1) % 3;
        say(`Flaps ${f.flaps}`, 1.4);
      }
      if (key === 'p') game.state = 'paused';
      if (key === 'r') startMission(game.selected);
      if (key === 'm') say(audio.toggleMute() ? 'Sound off' : 'Sound on', 1.4);
      if (key === 'escape') game.state = 'title';
    } else if (game.state === 'paused') {
      if (key === 'p' || key === 'enter') game.state = 'flying';
      if (key === 'r') startMission(game.selected);
      if (key === 'escape') game.state = 'title';
    } else if (game.state === 'complete' || game.state === 'crashed') {
      if (key === 'enter' || key === 'r') startMission(game.selected);
      if (key === 'escape') game.state = 'title';
    }
  }
}

function updateFlying(dt) {
  const f = game.flight;
  const controls = input.flightControls();
  const prevPos = [...f.pos];
  const steps = 2;
  for (let i = 0; i < steps; i++) {
    const events = updateFlight(f, controls, dt / steps, game.mission, game.time);
    for (const e of events) {
      if (e.type === 'liftoff') say('Airborne — gear up (G), follow the gold ring', 4);
      if (e.type === 'touchdown') {
        audio.touchdown(e.damage > 15);
        const done = game.rings.filter((r) => r.state === 'done').length;
        if (done >= game.rings.length) say(`${e.grade} — roll out and stop`, 4);
        else say(`${e.grade} — ${game.rings.length - done} rings still out there`, 4);
      }
      if (e.type === 'crash') {
        audio.crash();
        game.crashReason = e.reason;
        game.endTimer = 1.4;
      }
    }
  }
  checkRings(prevPos);
  game.elapsed += dt;
  audio.engine(f.throttle, f.speed, f.engineOn && !f.crashed);

  if (f.crashed) {
    game.endTimer -= dt;
    if (game.endTimer <= 0) game.state = 'crashed';
  } else if (f.onGround && f.speed < 2.5 && f.airborneTime > 5) {
    const done = game.rings.filter((r) => r.state === 'done').length;
    if (done >= game.rings.length) finishMission();
  }
}

// --- cameras ---------------------------------------------------------------
const camPosSmooth = [0, 220, 1900];
function updateCamera(dt) {
  const f = game.flight;
  if (game.state === 'title' || !f) {
    game.titleAngle += dt * 0.021;
    const a = game.titleAngle;
    cam.pos = [Math.sin(a) * 1650, 430, Math.cos(a) * 1650 - 100];
    lookAt([0, 90, 150]);
    cam.roll = 0;
    return;
  }
  const basis = attitudeBasis(f.heading, f.pitch, f.roll);
  if (game.cameraMode === 'cockpit') {
    cam.pos = [
      f.pos[0] + basis.up[0] * 0.62 + basis.fwd[0] * 0.1,
      f.pos[1] + basis.up[1] * 0.62 + basis.fwd[1] * 0.1,
      f.pos[2] + basis.up[2] * 0.62 + basis.fwd[2] * 0.1,
    ];
    cam.heading = f.heading;
    cam.pitch = f.pitch + 0.015;
    cam.roll = f.roll;
  } else {
    const back = 15, up = 4.4;
    const desired = [
      f.pos[0] - basis.fwd[0] * back + up * 0.55,
      f.pos[1] - basis.fwd[1] * back + up,
      f.pos[2] - basis.fwd[2] * back,
    ];
    const groundY = terrain.heightAt(desired[0], desired[2]) + 2.2;
    desired[1] = Math.max(desired[1], groundY);
    const k = game.shot ? 1 : 1 - Math.exp(-dt * 5.5);
    for (let i = 0; i < 3; i++) camPosSmooth[i] += (desired[i] - camPosSmooth[i]) * k;
    cam.pos = [...camPosSmooth];
    lookAt([
      f.pos[0] + basis.fwd[0] * 34,
      f.pos[1] + basis.fwd[1] * 34 + 1.2,
      f.pos[2] + basis.fwd[2] * 34,
    ]);
    cam.roll = f.roll * 0.5;
  }
  if (f.buffet > 0.05) {
    cam.pitch += Math.sin(game.time * 47) * 0.006 * f.buffet;
    cam.roll += Math.sin(game.time * 39) * 0.01 * f.buffet;
  }
}

function lookAt(target) {
  const dx = target[0] - cam.pos[0];
  const dy = target[1] - cam.pos[1];
  const dz = target[2] - cam.pos[2];
  cam.heading = Math.atan2(dx, -dz);
  cam.pitch = Math.asin(clamp(dy / Math.hypot(dx, dy, dz), -1, 1));
}

// Title backdrop: the aeroplane flies a lazy circuit while the menu is up.
function titleFlight() {
  const a = game.time * 0.045 + 2.1;
  const centre = [-150, 310, -250];
  const radius = 1050;
  const pos = [centre[0] + Math.sin(a) * radius, centre[1] + Math.sin(game.time * 0.3) * 14, centre[2] + Math.cos(a) * radius];
  const heading = Math.atan2(Math.cos(a), Math.sin(a));
  return {
    pos, heading, pitch: 0.015, roll: 0.3, speed: 55, throttle: 0.6,
    fuel: 90, damage: 0, gear: 0, gearTarget: 0, flaps: 0,
    engineOn: true, onGround: false, propAngle: game.time * 40,
    stall: false, buffet: 0, vspeed: 0,
  };
}

// --- deterministic screenshot setups (real renders, staged moments) --------
function setupShot(name) {
  game.time = 8.4;
  if (name === 'title') {
    game.state = 'title';
    game.selected = 0;
    game.mission = MISSIONS[0];
    game.titleAngle = 2.55;
    return;
  }
  const place = (missionIndex, pos, heading, pitch, roll, speed, throttle, gear, flaps, ringsDone) => {
    game.selected = missionIndex;
    game.mission = MISSIONS[missionIndex];
    game.flight = createFlight(game.mission);
    Object.assign(game.flight, {
      pos, heading, pitch, roll, speed, throttle,
      gear, gearTarget: gear, flaps, onGround: false, airborneTime: 140,
      propAngle: 1.1, fuel: game.mission.fuel - 22,
    });
    game.rings = ringCourse(game.mission);
    game.rings.forEach((r, i) => {
      r.state = i < ringsDone ? 'done' : i === ringsDone ? 'next' : 'todo';
    });
    game.score = ringsDone * 1000;
    game.elapsed = 96 + ringsDone * 24;
    game.state = 'flying';
  };
  if (name === 'cover') {
    // Banking toward the third ring over the north-west hills, coast beyond.
    place(0, [-1055, 290, -920], -0.983, 0.03, -0.3, 57, 0.66, 0, 0, 2);
    game.cameraMode = 'chase';
    say('Ring 2 of 8 — next one ahead', 9);
  } else if (name === 'cockpit') {
    // Dusk final approach, instruments lit, runway lights ahead.
    place(1, [14, 96, 1965], -0.012, -0.05, 0.02, 37, 0.34, 1, 2, 10);
    game.cameraMode = 'cockpit';
    say('Course clear — land on the runway', 9);
  } else if (name === 'approach') {
    // Morning short final, gear down, threshold and PAPI lights in frame.
    place(0, [26, 64, 1845], -0.03, -0.06, 0.05, 36, 0.3, 1, 2, 8);
    game.cameraMode = 'chase';
    say('Butter-smooth is out there — flare gently', 9);
  }
  camPosSmooth[0] = game.flight.pos[0];
  camPosSmooth[1] = game.flight.pos[1] + 6;
  camPosSmooth[2] = game.flight.pos[2] + 18;
}

// --- frame -------------------------------------------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  cam.resize(canvas.width, canvas.height);
}
window.addEventListener('resize', resize);
resize();

if (game.shot) setupShot(game.shot);

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!game.shot) {
    game.time += dt;
    handlePresses();
    if (game.state === 'flying') updateFlying(dt);
    if (game.state === 'title') game.mission = MISSIONS[game.selected];
  }
  updateCamera(game.shot ? 1 : dt);

  const paletteName = game.mission.palette;
  const palette = PALETTES[paletteName];
  const flight = game.state === 'title' ? titleFlight() : game.flight;
  const rings = game.state === 'title' ? ringCourse(game.mission) : game.rings;
  drawScene(ctx, cam, {
    palette, paletteName, flight, rings,
    time: game.time,
    cameraMode: game.state === 'title' ? 'chase' : game.cameraMode,
    aircraft,
  });

  if (game.state === 'title') {
    drawTitle(ctx, cam, game.selected, game.time);
  } else {
    if (game.cameraMode === 'cockpit') drawCockpit(ctx, cam, game.flight, game.time);
    drawHud(ctx, cam, {
      flight: game.flight, mission: game.mission, rings: game.rings,
      nextRing: nextRing(), score: game.score, elapsed: game.elapsed,
      message: game.message, time: game.time, cameraMode: game.cameraMode,
    });
    if (game.state === 'paused') drawPaused(ctx, cam);
    if (game.state === 'complete') drawComplete(ctx, cam, game.result);
    if (game.state === 'crashed') {
      drawCrash(ctx, cam, game.crashReason,
        game.rings.filter((r) => r.state === 'done').length, game.rings.length);
    }
  }
  window.__emberReady = true;
}
requestAnimationFrame(frame);
