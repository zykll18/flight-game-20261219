// Engine and event sound, synthesised with WebAudio: a low oscillator growl
// plus filtered noise for the prop wash, a chime for each ring, a thump for
// touchdown. Starts on the first user gesture; M mutes.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    engineOsc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    sub.start();
    engineOsc._sub = sub;

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 900;
    noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    noise.connect(noiseFilter).connect(noiseGain).connect(ctx.destination);
    noise.start();
    return true;
  }

  function blip(freq, dur, type = 'sine', gain = 0.16, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (noiseGain) noiseGain.gain.value = 0;
      return muted;
    },
    engine(throttle, speed, on) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const rpm = on ? 42 + throttle * 78 : 0;
      engineOsc.frequency.setTargetAtTime(Math.max(rpm, 1), t, 0.08);
      engineOsc._sub.frequency.setTargetAtTime(Math.max(rpm / 2, 1), t, 0.08);
      engineGain.gain.setTargetAtTime(on ? 0.028 + throttle * 0.05 : 0, t, 0.1);
      noiseGain.gain.setTargetAtTime(Math.min(0.05, speed * 0.00055), t, 0.15);
    },
    ring() { blip(880, 0.32, 'sine', 0.18); blip(1318, 0.42, 'sine', 0.14, 0.09); },
    touchdown(hard) { blip(hard ? 70 : 95, 0.4, 'triangle', 0.3); },
    crash() { blip(52, 0.9, 'sawtooth', 0.28); blip(38, 1.2, 'triangle', 0.3, 0.08); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.5, 'triangle', 0.16, i * 0.14)); },
    click() { blip(660, 0.08, 'square', 0.05); },
  };
}
