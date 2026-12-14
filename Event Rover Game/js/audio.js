// Web Audio sound effects, all generated (oscillators + noise), plus the engine hum and mute.
// Browsers only start audio after a user gesture: unlock() is called on every key / button press.
const Sound = (() => {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let engine = null;
  let engineLevel = -1;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.connect(ctx.destination);
      applyVolume();
      // 1 s of white noise, reused for bumps and clicks
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  function unlock() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function init() {
    for (const ev of ['keydown', 'pointerdown', 'touchstart']) window.addEventListener(ev, unlock);
  }

  function ready() { return !!ctx && ctx.state === 'running'; }

  function applyVolume() {
    if (!master) return;
    master.gain.setTargetAtTime(Settings.muted ? 0 : CONFIG.MASTER_VOLUME, ctx.currentTime, 0.02);
  }

  // ---------- building blocks ----------
  function tone(freq, dur, o = {}) {
    const t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + dur);
    const vol = o.vol == null ? 0.2 : o.vol;
    const attack = o.attack || 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function noise(dur, o = {}) {
    const t = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.highpass ? 'highpass' : 'lowpass';
    f.frequency.value = o.filterFreq || 1000;
    const g = ctx.createGain();
    const vol = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  const notes = (list, step, o) => list.forEach((f, i) => tone(f, o.dur || 0.14, Object.assign({}, o, { delay: i * step })));

  // ---------- effects ----------
  const SFX = {
    click: () => tone(900, 0.04, { type: 'square', vol: 0.06 }),
    select: () => notes([660, 990], 0.06, { type: 'triangle', vol: 0.18, dur: 0.1 }),
    grab: () => { tone(320, 0.07, { type: 'square', vol: 0.1, slideTo: 640 }); noise(0.04, { vol: 0.25, filterFreq: 3000, highpass: true }); },
    release: () => { tone(600, 0.08, { type: 'square', vol: 0.09, slideTo: 260 }); noise(0.03, { vol: 0.2, filterFreq: 2500, highpass: true }); },
    press: () => { tone(1400, 0.04, { type: 'square', vol: 0.1 }); noise(0.02, { vol: 0.3, filterFreq: 4000, highpass: true }); },
    miss: () => tone(170, 0.09, { type: 'triangle', vol: 0.16 }),
    score: () => notes([880, 1320], 0.07, { type: 'triangle', vol: 0.2, dur: 0.14 }),
    complete: () => {
      notes([523, 659, 784, 1047], 0.11, { type: 'triangle', vol: 0.22, dur: 0.16 });
      tone(1047, 0.5, { type: 'sine', vol: 0.15, delay: 0.44 });
      tone(1568, 0.4, { type: 'sine', vol: 0.08, delay: 0.5 });
    },
    error: () => { tone(110, 0.3, { type: 'sawtooth', vol: 0.16 }); tone(117, 0.3, { type: 'square', vol: 0.07 }); },
    lowBattery: () => notes([1320, 1320], 0.13, { type: 'sine', vol: 0.16, dur: 0.08 }),
    charge: () => tone(400, 0.35, { type: 'sine', vol: 0.12, slideTo: 1200 }),
    countdown: () => tone(440, 0.16, { type: 'square', vol: 0.13 }),
    go: () => tone(880, 0.45, { type: 'square', vol: 0.13 }),
    bump: (k) => { noise(0.22, { vol: 0.5 * (k || 1), filterFreq: 350 }); tone(70, 0.15, { type: 'sine', vol: 0.25 * (k || 1) }); },
    lidarOn: () => tone(500, 0.18, { type: 'sine', vol: 0.12, slideTo: 1600 }),
    lidarOff: () => tone(1600, 0.15, { type: 'sine', vol: 0.1, slideTo: 500 }),
    lidarTick: () => tone(2600, 0.025, { type: 'sine', vol: 0.025 }),
    lightsOut: () => {
      tone(1400, 1.4, { type: 'sine', vol: 0.12, slideTo: 90, attack: 0.02 });
      noise(1.2, { vol: 0.12, filterFreq: 2500, highpass: true });
      tone(55, 1.0, { type: 'sine', vol: 0.25, delay: 1.2 });
    },
    signal: (k) => tone(500 + 1100 * (k || 0), 0.05, { type: 'sine', vol: 0.06 + 0.08 * (k || 0) }),
    storm: () => {
      for (let i = 0; i < 6; i++) noise(0.9, { vol: 0.16, filterFreq: 400 + i * 120, delay: i * 0.4 });
      tone(180, 0.5, { type: 'sawtooth', vol: 0.06, slideTo: 90 });
    },
    damage: () => tone(220, 0.12, { type: 'sawtooth', vol: 0.08, slideTo: 120 }),
    modeSwitch: () => notes([520, 780], 0.05, { type: 'square', vol: 0.08, dur: 0.06 }),
    timeTick: () => tone(1000, 0.05, { type: 'square', vol: 0.08 }),
    timeUp: () => notes([784, 659, 523, 392], 0.13, { type: 'square', vol: 0.12, dur: 0.18 }),
    highScore: () => {
      notes([523, 659, 784, 1047, 784, 1047], 0.1, { type: 'triangle', vol: 0.2, dur: 0.14 });
      tone(1319, 0.6, { type: 'triangle', vol: 0.18, delay: 0.6 });
    },
  };

  function play(name, arg) {
    if (!ready() || Settings.muted || !SFX[name]) return;
    try { SFX[name](arg); } catch (e) { /* never break the game for a sound */ }
  }

  // ---------- engine hum: level 0..1 (speed), on = playing ----------
  function setEngine(level, on) {
    if (!ready()) return;
    const target = on ? Math.max(0, Math.min(1, level)) : -1;
    if (Math.abs(target - engineLevel) < 0.01) return;
    engineLevel = target;
    try {
      if (!engine) {
        engine = { o1: ctx.createOscillator(), o2: ctx.createOscillator(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
        engine.o1.type = 'sawtooth';
        engine.o2.type = 'square';
        engine.f.type = 'lowpass';
        engine.g.gain.value = 0;
        engine.o1.connect(engine.f);
        engine.o2.connect(engine.f);
        engine.f.connect(engine.g);
        engine.g.connect(master);
        engine.o1.start();
        engine.o2.start();
      }
      const t = ctx.currentTime;
      const lv = Math.max(0, target);
      const vol = target < 0 ? 0 : CONFIG.ENGINE_VOLUME * (0.25 + 0.75 * lv);
      engine.g.gain.setTargetAtTime(vol, t, 0.08);
      engine.o1.frequency.setTargetAtTime(45 + 75 * lv, t, 0.1);
      engine.o2.frequency.setTargetAtTime((45 + 75 * lv) * 0.502, t, 0.1);
      engine.f.frequency.setTargetAtTime(220 + 900 * lv, t, 0.1);
    } catch (e) { /* ignore */ }
  }

  return { init, unlock, play, setEngine, applyVolume, get running() { return ready(); } };
})();
