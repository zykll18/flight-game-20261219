// Flight model: an arcade energy model with real discipline — throttle against
// drag and gravity, banked turns, a stall that drops the nose, gear and flap
// drag, fuel burn, and touchdown grading that rewards a gentle arrival.

import { PLANE, WORLD } from './config.js';
import { clamp } from './noise.js';
import { terrain } from './terrain.js';
import { world } from './world.js';

export function createFlight(mission) {
  return {
    pos: [WORLD.airfield.x, WORLD.airfield.elevation + PLANE.gearHeight, WORLD.airfield.z + 385],
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vspeed: 0,
    fuel: mission.fuel, damage: 0,
    gear: 1, gearTarget: 1, flaps: 0,
    engineOn: true, onGround: true, rolling: false,
    propAngle: 0, stall: false, buffet: 0,
    touchdown: null, crashed: null, airborneTime: 0,
  };
}

export function stallSpeed(f) {
  return PLANE.stallSpeed - f.flaps * 3.2;
}

// input: { pitch, roll, rudder } in [-1, 1] (pitch + = stick back / nose up),
// throttleRate in units per second, brake boolean.
export function updateFlight(f, input, dt, mission, time) {
  const events = [];
  if (f.crashed) return events;

  // --- controls -------------------------------------------------------------
  f.throttle = clamp(f.throttle + input.throttleRate * dt, 0, 1);
  if (f.fuel <= 0) { f.fuel = 0; f.engineOn = false; }
  f.gear += clamp(f.gearTarget - f.gear, -dt * 0.55, dt * 0.55);

  const authority = clamp(f.speed / 34, 0.25, 1);
  if (!f.onGround) {
    f.pitch = clamp(f.pitch + input.pitch * 0.62 * authority * dt, -0.92, 0.78);
    f.roll = clamp(f.roll + input.roll * 1.75 * authority * dt, -1.18, 1.18);
    if (Math.abs(input.roll) < 0.05) f.roll -= f.roll * 0.32 * dt; // gentle self-levelling
    const turnRate = (9.81 * Math.tan(f.roll)) / Math.max(f.speed, 27);
    f.heading += (turnRate + input.rudder * 0.14 * authority) * dt;
  } else {
    // On the ground: rudder steers, stick back rotates once flying speed nears.
    f.heading += input.rudder * clamp(f.speed / 22, 0, 1) * 0.5 * dt;
    f.roll -= f.roll * 3 * dt;
    if (f.speed > 29 && input.pitch > 0.25) {
      f.pitch = clamp(f.pitch + input.pitch * 0.5 * dt, 0, 0.3);
    } else {
      f.pitch -= f.pitch * 3 * dt;
    }
    if (f.speed > 32 && f.pitch > 0.05) {
      f.onGround = false;
      events.push({ type: 'liftoff' });
    }
  }

  // --- energy ---------------------------------------------------------------
  const thrust = f.engineOn ? f.throttle * 9.5 * Math.max(0, 1 - f.speed / 132) : 0;
  const drag = 0.00086 * f.speed * f.speed + f.gear * 0.55 + f.flaps * 0.5;
  const gravity = -9.81 * Math.sin(f.pitch) * 0.85;
  const rolling = f.onGround ? (input.brake ? 4.2 : 0.55) : 0;
  f.speed = clamp(f.speed + (thrust - drag + gravity - rolling) * dt, 0, 118);
  if (f.onGround && f.throttle < 0.05 && f.speed < 0.4) f.speed = 0;

  // --- vertical -------------------------------------------------------------
  const stallSink = Math.max(0, stallSpeed(f) - f.speed) * 0.85;
  const sink = clamp(30 - f.speed, 0, 20) * 0.62 + 1.15 - f.flaps * 0.2 + stallSink;
  f.vspeed = f.onGround ? 0 : f.speed * Math.sin(f.pitch) - sink;

  f.stall = !f.onGround && f.speed < stallSpeed(f);
  if (f.stall) {
    f.buffet = Math.min(1, f.buffet + dt * 3);
    f.pitch = clamp(f.pitch - 0.45 * dt, -0.92, 0.78); // nose drops
  } else {
    f.buffet = Math.max(0, f.buffet - dt * 2.5);
  }
  if (f.speed > PLANE.maxSpeed) f.damage = Math.min(100, f.damage + dt * 2.2);

  // --- wind and position ------------------------------------------------------
  const gust = mission.wind.gust * Math.sin(time * 0.9 + Math.sin(time * 0.37) * 2.1);
  const windX = mission.wind.x + gust * 0.7;
  const windZ = mission.wind.z + gust * 0.45;
  const hs = f.speed * Math.cos(f.pitch);
  f.pos[0] += (Math.sin(f.heading) * hs + (f.onGround ? 0 : windX)) * dt;
  f.pos[2] += (-Math.cos(f.heading) * hs + (f.onGround ? 0 : windZ)) * dt;
  f.pos[1] += f.vspeed * dt;
  if (!f.onGround) f.airborneTime += dt;

  // Soft world edge: a gentle turn-back warning zone rather than a wall.
  const edge = 3450;
  f.pos[0] = clamp(f.pos[0], -edge, edge);
  f.pos[2] = clamp(f.pos[2], -edge, edge);
  f.pos[1] = Math.min(f.pos[1], 1250);

  // --- fuel and prop ----------------------------------------------------------
  if (f.engineOn) f.fuel = Math.max(0, f.fuel - (0.25 + f.throttle * 0.85) * dt * 0.24);
  f.propAngle += (f.engineOn ? 6 + f.throttle * 52 : Math.max(0, 6 - f.airborneTime)) * dt;

  // --- ground contact ---------------------------------------------------------
  const groundY = terrain.heightAt(f.pos[0], f.pos[2]);
  const gearH = PLANE.gearHeight * (0.45 + 0.55 * f.gear);
  if (f.pos[1] <= groundY + gearH) {
    if (!f.onGround) {
      const verdict = judgeTouchdown(f, groundY);
      if (verdict.crash) {
        f.crashed = verdict.crash;
        f.pos[1] = groundY + gearH * 0.6;
        events.push({ type: 'crash', reason: verdict.crash });
        return events;
      }
      f.touchdown = verdict;
      f.damage = Math.min(100, f.damage + verdict.damage);
      events.push({ type: 'touchdown', ...verdict });
    }
    f.onGround = true;
    f.pos[1] = groundY + gearH;
    f.vspeed = 0;
  }
  return events;
}

function judgeTouchdown(f, groundY) {
  const sinkRate = -f.vspeed;
  const onStrip = world.onRunway(f.pos[0], f.pos[2]);
  const aligned = Math.abs(Math.sin(f.heading)) < 0.24;
  if (groundY < 1.2) return { crash: 'You ditched in the sea.' };
  if (sinkRate > 6.8) return { crash: 'You flew her into the ground.' };
  if (Math.abs(f.roll) > 0.55) return { crash: 'A wingtip caught the ground.' };
  if (f.speed > 64) return { crash: 'Far too fast to touch down.' };
  if (!onStrip && f.speed > 46) return { crash: 'Rough ground at speed tore the gear off.' };

  let grade, damage = 0;
  if (f.gear < 0.6) {
    grade = 'Belly landing';
    damage = 34;
  } else if (sinkRate < 1.1 && onStrip && aligned) grade = 'Butter-smooth';
  else if (sinkRate < 2.4 && onStrip) grade = 'A good landing';
  else if (sinkRate < 4.2) { grade = onStrip ? 'Firm arrival' : 'Rough-field landing'; damage = onStrip ? 6 : 16; }
  else { grade = 'Heavy arrival'; damage = 26; }
  if (!aligned && onStrip) damage += 8;
  return { grade, damage, sinkRate, onStrip, aligned, speed: f.speed };
}
