// Metres per second at the top of each gear, shared with the HUD.
const shifts = [16, 25, 34, 43, 53, 68];
const clamp = n => Math.max(0, Math.min(1, n));

export function gear(speed) {
  let g = 1;
  while (g < shifts.length && speed >= shifts[g - 1]) g++;
  return g;
}

function gain(ctx, level, out) {
  const node = ctx.createGain();
  node.gain.value = level;
  node.connect(out);
  return node;
}

function filter(ctx, type, hz, out, q = 0.7) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = hz;
  node.Q.value = q;
  node.connect(out);
  return node;
}

// One complete four-stroke cycle covers two turns of the crank. Each cylinder
// adds a pressure pulse to the collector, with a slightly different amplitude
// and exhaust path length. The browser band-limits the harmonics as RPM rises.
function exhaustWave(ctx) {
  const real = new Float32Array(129), imag = new Float32Array(129);
  const pulses = [1, .81, .94, .87], phases = [0, .249, .504, .751];
  for (let h = 1; h < real.length; h++) {
    const decay = Math.atan(h * .25);
    const weight = 1 / (Math.hypot(1, h * .25) * Math.hypot(1, h * .026));
    for (let c = 0; c < pulses.length; c++) {
      const phase = Math.PI * 2 * h * phases[c] + decay;
      real[h] += pulses[c] * weight * Math.cos(phase);
      imag[h] += pulses[c] * weight * Math.sin(phase);
    }
  }
  return ctx.createPeriodicWave(real, imag);
}

function noiseBuffer(ctx) {
  const buffer = ctx.createBuffer(2, Math.round(ctx.sampleRate * 4.7), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  }
  return buffer;
}

function noise(ctx, buffer, out, low, high, rate = 1) {
  const level = gain(ctx, 0, out);
  const cutoff = filter(ctx, 'lowpass', high, level);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.playbackRate.value = rate;
  source.connect(filter(ctx, 'highpass', low, cutoff));
  source.start(0, Math.random() * buffer.duration);
  return { volume: level.gain, cutoff: cutoff.frequency, rate: source.playbackRate };
}

export class RideAudio {
  constructor() {
    this.enabled = false;
    this.active = false;
    this.previousGear = 1;
    this.lastShift = -1;
  }

  // Called from a user gesture only. No context or noise buffers until opt-in.
  enable(on) {
    if (on) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      clearTimeout(this.suspendTimer);
      if (!this.ctx) this._build(new Context());
      const ctx = this.ctx;
      ctx.resume().catch(() => { this.enabled = false; });
      this.enabled = true;
      this.master.gain.setTargetAtTime(.53, ctx.currentTime, .015);
    } else if (this.ctx) {
      this.enabled = this.active = false;
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, .012);
      this.ride.gain.setTargetAtTime(0, this.ctx.currentTime, .012);
      clearTimeout(this.suspendTimer);
      this.suspendTimer = setTimeout(() => { if (!this.enabled) this.ctx.suspend(); }, 140);
    }
    return this.enabled;
  }

  _build(ctx) {
    this.ctx = ctx;
    this.master = gain(ctx, 0, ctx.destination);
    this.ride = gain(ctx, 0, this.master);
    const body = filter(ctx, 'peaking', 158, this.ride, 1.1);
    body.gain.value = 3;
    this.exhaust = filter(ctx, 'lowpass', 700, body);
    this.engine = gain(ctx, 0, this.exhaust);
    this.crank = ctx.createOscillator();
    this.crank.setPeriodicWave(exhaustWave(ctx));
    this.crank.frequency.value = 11;
    this.crank.connect(this.engine);
    this.crank.start();

    const buffer = noiseBuffer(ctx);
    this.wind = noise(ctx, buffer, this.ride, 95, 1150, .78);
    this.tires = noise(ctx, buffer, this.ride, 48, 530);
    this.water = noise(ctx, buffer, this.ride, 330, 3900, .93);
    this.intake = noise(ctx, buffer, this.ride, 430, 2100, 1.12);
    // Pressure fluctuations modulate intake hiss with the same engine cycle.
    this.breath = gain(ctx, 0, this.intake.volume);
    this.crank.connect(this.breath);
  }

  update(speedMps, throttle, brake, active, nearWater = 0) {
    if (!this.enabled) return;
    const t = this.ctx.currentTime;
    const set = (param, value, seconds = .055) => param.setTargetAtTime(value, t, seconds);
    const speed = Math.min(72, Math.abs(speedMps) || 0);
    const currentGear = gear(speed);
    if (!!active !== this.active) {
      this.active = !!active;
      set(this.ride.gain, active ? 1 : 0, active ? .08 : .04);
      this.nextBird = t + 1.6;
      this.previousGear = currentGear;
    }
    if (!active) return;

    if (currentGear !== this.previousGear && t - this.lastShift > .25) {
      this.upshift = currentGear > this.previousGear;
      this.previousGear = currentGear;
      this.lastShift = t;
    }
    const shifting = clamp(1 - (t - this.lastShift) / .135);
    const load = throttle && !brake ? 1 : 0;
    const revs = speed / shifts[currentGear - 1];
    const roadRPM = 10800 * revs;
    const idle = 1300 + 52 * Math.sin(19 * t) + 35 * Math.sin(29 * t);
    const rpm = Math.max(idle + load * 1400, roadRPM) + (this.upshift ? 0 : 550 * shifting);
    set(this.crank.frequency, rpm / 120, shifting ? .032 : .07);
    set(this.engine.gain, (.22 + .12 * revs + .19 * load) * (1 - .73 * shifting), .025);
    set(this.exhaust.frequency, 600 + 1250 * revs + 1900 * load);
    const hiss = (.014 + load * .11) * (.32 + revs) * (1 - shifting);
    set(this.intake.volume, hiss);
    set(this.breath.gain, hiss * 1.7);
    set(this.intake.cutoff, 1200 + 2100 * revs);

    const fast = clamp(speed / 61);
    const gust = 1 + .09 * Math.sin(2.6 * t) + .047 * Math.sin(8.3 * t);
    set(this.wind.volume, (.039 + .46 * fast ** 1.45) * gust, .14);
    set(this.wind.cutoff, 820 + 1230 * fast);
    set(this.tires.volume, (.16 + (brake ? .18 : 0)) * clamp(speed / 19));
    set(this.tires.cutoff, 320 + 420 * fast + (brake ? 910 : 0));
    set(this.tires.rate, .6 + .8 * fast);
    set(this.water.volume, clamp(nearWater) * (.18 + .028 * Math.sin(1.4 * t)) * (1 - .6 * fast), .3);
    if (t >= this.nextBird && speed < 17) {
      const pitch = 1850 + Math.random() * 600;
      this._tone(pitch, .011, .11, 0, pitch * 1.3, this.ride);
      this._tone(pitch * 1.16, .008, .15, .14, pitch * .88, this.ride);
      this.nextBird = t + 6 + Math.random() * 9;
    }
  }

  _tone(hz, volume, duration, after, endHz = hz, out = this.master) {
    if (!this.enabled) return;
    const ctx = this.ctx, start = ctx.currentTime + after;
    const osc = ctx.createOscillator();
    const env = gain(ctx, 0, out);
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + duration);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(volume, start + .008);
    env.gain.exponentialRampToValueAtTime(.0001, start + duration);
    osc.connect(env);
    osc.start(start);
    osc.stop(start + duration + .01);
    osc.onended = () => env.disconnect();
  }

  beep(go) {
    this._tone(go ? 1050 : 700, .24, go ? .52 : .22, 0);
  }

  finish() {
    [523.25, 659.25, 784, 1046.5].forEach((hz, i) => {
      this._tone(hz, .17, .65, i * .105);
      this._tone(hz * 2, .032, .25, i * .105);
    });
  }
}
