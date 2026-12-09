// All sound is synthesised: wind, a low grid hum, drips, birds and wet footsteps.
export function makeAudio() {
  let ctx, master, noise, hum, wind, on = true;

  const burst = (freq, q, gain, length, type = 'bandpass', delay = 0) => {
    if (!ctx || !on) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 1.5, length + 0.05);
  };
  const tone = (from, to, gain, length, delay = 0, type = 'sine') => {
    if (!ctx || !on) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + length + 0.05);
  };

  let chirpAt = 3;
  return {
    /** must be called from a tap or a key press */
    start() {
      if (ctx) { ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = on ? 0.8 : 0;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noise; src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 340;
      wind = ctx.createGain(); wind.gain.value = 0.09;
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = 0.07; depth.gain.value = 190;
      lfo.connect(depth).connect(f.frequency);
      src.connect(f).connect(wind).connect(master);
      src.start(); lfo.start();
      hum = ctx.createGain(); hum.gain.value = 0;
      for (const [freq, level] of [[50, 0.6], [100, 0.3], [150.6, 0.12]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = freq; g.gain.value = level;
        o.connect(g).connect(hum);
        o.start();
      }
      hum.connect(master);
    },
    toggle() { on = !on; if (master) master.gain.value = on ? 0.8 : 0; return on; },
    surge() {
      tone(38, 30, 0.5, 2.2);
      tone(60, 420, 0.07, 3.5, 0.2, 'sawtooth');
      for (let i = 0; i < 14; i++) burst(1800 + Math.random() * 3000, 8, 0.09, 0.05, 'bandpass', 0.2 + Math.random() * 5);
    },
    step(surface) {
      if (surface === 'water') { burst(900 + Math.random() * 500, 0.8, 0.16, 0.22); burst(2600, 2, 0.05, 0.12, 'bandpass', 0.04); }
      else if (surface === 'grass') burst(3200 + Math.random() * 1500, 0.6, 0.07, 0.24);
      else burst(420 + Math.random() * 200, 1.2, 0.13, 0.09);
    },
    /** the sphere bot's noises, fading out with distance */
    robot(kind, distance) {
      const alarm = kind === 'alarm', range = alarm ? 90 : 34;
      if (distance > range) return;
      const k = alarm ? 0.4 + 0.6 * (1 - distance / range) : (1 - distance / range) / (1 + distance * 0.18);
      if (kind === 'tick') { burst(2400 + Math.random() * 900, 6, 0.13 * k, 0.05); burst(300, 2, 0.1 * k, 0.06); }
      else if (kind === 'rumble') burst(130 + Math.random() * 60, 1.5, 0.4 * k, 0.3, 'lowpass');
      else if (kind === 'servo') { tone(180, 520, 0.05 * k, 0.7, 0, 'sawtooth'); tone(420, 260, 0.03 * k, 0.5, 0.65, 'square'); }
      else if (kind === 'beep') { const f = 1100 + Math.random() * 900; tone(f, f, 0.05 * k, 0.09); tone(f * 1.5, f * 1.5, 0.04 * k, 0.12, 0.13); }
      else if (kind === 'thud') { tone(95, 38, 0.5 * k, 0.4); burst(600, 0.8, 0.25 * k, 0.25); }
      else if (alarm) {
        // a rising two-note siren and a heavy pulse: long enough to turn and run
        for (let i = 0; i < 4; i++) { tone(520, 900, 0.07 * k, 0.34, i * 0.66, 'square'); tone(900, 520, 0.07 * k, 0.3, i * 0.66 + 0.34, 'square'); }
        tone(70, 44, 0.45 * k, 2.6, 0, 'sine');
        for (let i = 0; i < 5; i++) burst(1800, 4, 0.1 * k, 0.05, 'bandpass', i * 0.5);
      } else if (kind === 'wake') { tone(90, 720, 0.1 * k, 1.1, 0, 'triangle'); tone(1440, 1440, 0.05 * k, 0.2, 1.1); }
    },
    /** the cell door slamming and locking */
    jail() { tone(150, 55, 0.5, 0.7); burst(800, 2, 0.35, 0.35); burst(2400, 6, 0.25, 0.12, 'bandpass', 0.4); tone(300, 200, 0.12, 0.2, 0.55, 'square'); },
    /** drifting off */
    sleep() { tone(330, 110, 0.07, 3.2, 0, 'triangle'); tone(220, 82, 0.05, 3.6, 0.4, 'sine'); },
    /** a fire crackling; level 0 to 1 (nearer and brighter is louder). Called every frame while one burns. */
    fire(dt, level) {
      if (!ctx || level < 0.02) return;
      if (Math.random() < dt * (7 + level * 14)) burst(1200 + Math.random() * 2800, 3 + Math.random() * 4, 0.05 * level + 0.01, 0.02 + Math.random() * 0.05);
      if (Math.random() < dt * 2.2) burst(220 + Math.random() * 160, 0.8, 0.035 * level, 0.28);
    },
    drip(distance) {
      const f = 900 + Math.random() * 900;
      tone(f, f * 1.7, 0.05 / (1 + distance * 0.35), 0.09);
    },
    flush() { for (let i = 0; i < 14; i++) burst(500 + Math.random() * 600, 1, 0.12, 0.07, 'bandpass', i * 0.065 + Math.random() * 0.03); },
    update(dt, lampDistance, power, indoors) {
      if (!ctx) return;
      hum.gain.value = power * 0.05 / (1 + lampDistance * lampDistance * 0.08);
      wind.gain.value = indoors ? 0.03 : 0.09;
      chirpAt -= dt;
      if (chirpAt < 0 && !indoors) {
        chirpAt = 2 + Math.random() * 8;
        const base = 1800 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 4), quiet = 0.012 + Math.random() * 0.025;
        for (let i = 0; i < n; i++) tone(base * (1 + Math.random() * 0.25), base * (0.8 + Math.random() * 0.6), quiet, 0.09, i * 0.14);
      }
    },
  };
}
