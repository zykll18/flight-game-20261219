// Pilot input: keyboard for stick, rudder and throttle; the mouse is a virtual
// stick — hold and drag from centre, or simply move it and the aeroplane follows
// the offset. Toggle keys are queued as one-shot presses for the main loop.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    presses: [],
    stickX: 0, // mouse roll, -1..1
    stickY: 0, // mouse pitch, + = pull back / nose up
    mouseActive: false,
  };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!e.repeat) input.presses.push(k);
    input.keys.add(k);
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => input.keys.clear());

  const setStick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    input.stickX = Math.max(-1, Math.min(1, nx * 1.35));
    input.stickY = Math.max(-1, Math.min(1, ny * 1.35)); // pull down = nose up
  };
  canvas.addEventListener('pointermove', (e) => {
    if (input.mouseActive) setStick(e);
  });
  canvas.addEventListener('pointerdown', (e) => {
    input.mouseActive = true;
    setStick(e);
    input.presses.push('pointer');
  });
  window.addEventListener('pointerup', () => {
    input.mouseActive = false;
    input.stickX = 0;
    input.stickY = 0;
  });

  // Combine keyboard and mouse into flight-model inputs for one frame.
  input.flightControls = () => {
    const k = input.keys;
    let pitch = input.stickY;
    let roll = input.stickX;
    if (k.has('arrowdown') || k.has('s')) pitch += 1;
    if (k.has('arrowup') || k.has('w')) pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    let rudder = 0;
    if (k.has('q')) rudder -= 1;
    if (k.has('e')) rudder += 1;
    let throttleRate = 0;
    if (k.has('shift')) throttleRate += 0.62;
    if (k.has('control')) throttleRate -= 0.62;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      rudder,
      throttleRate,
      brake: k.has(' ') || k.has('b'),
    };
  };

  input.takePresses = () => {
    const p = input.presses;
    input.presses = [];
    return p;
  };

  return input;
}
