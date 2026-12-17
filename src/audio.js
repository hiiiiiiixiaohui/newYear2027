const CLIPS = {
  launchWhistle: "sounds/whistle.mp3",
  sharp: ["sounds/burst-sharp.mp3", "sounds/burst-4.mp3", "sounds/burst-sharp-b.mp3"],
  crackle: ["sounds/pops.mp3", "sounds/burst-2.mp3"],
  long: ["sounds/fireworks-3.mp3", "sounds/pops.mp3"],
  echo: ["sounds/firework-echo.mp3"],
  finale: ["sounds/fireworks-3.mp3", "sounds/burst-sharp-b.mp3", "sounds/burst-4.mp3"],
};

const SOUND = {
  peony: "sharp",
  dahlia: "sharp",
  pistil: "sharp",
  ring: "sharp",
  doubleRing: "sharp",
  chrys: "crackle",
  spider: "crackle",
  crossette: "crackle",
  willow: "long",
  palm: "long",
  coconut: "long",
  horsetail: "long",
  kamuro: "long",
  brocade: "long",
  crown: "long",
  heart: "echo",
  doubleHeart: "echo",
  heartRing: "echo",
  finale: "finale",
};

const MASTER_GAIN = 0.9;
const MAX_VOICES = 8;
const DUCK_AFTER = 2;
const FADE_IN = 0.012;
const FADE_OUT = 0.05;
const CLIP_DRIVE = 3.2;
const CLIP_CEILING = 0.92;
const PRISM_GAIN = 0.74;
const PRISM_SECS = 3.6;
const CLIP_SLOPE = CLIP_DRIVE / Math.tanh(CLIP_DRIVE);
const CLIP_TRIM = 1 / (CLIP_SLOPE * CLIP_CEILING);

function asset(file) {
  return `${import.meta.env.BASE_URL}${file}`;
}

function makeSoftClip(context) {
  const norm = Math.tanh(CLIP_DRIVE);
  const length = 2049;
  const curve = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const x = (i / (length - 1)) * 2 - 1;
    curve[i] = (Math.tanh(CLIP_DRIVE * x) / norm) * CLIP_CEILING;
  }
  const trim = context.createGain();
  trim.gain.value = CLIP_TRIM;
  const shaper = context.createWaveShaper();
  shaper.curve = curve;
  shaper.oversample = "2x";
  trim.connect(shaper);
  return { input: trim, output: shaper };
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let loading = null;
  let resumePromise = null;
  const buffers = new Map();
  const voices = [];

  function ensure() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -2;
      compressor.knee.value = 4;
      compressor.ratio.value = 12;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.22;
      const clip = makeSoftClip(ctx);
      master.connect(compressor);
      compressor.connect(clip.input);
      clip.output.connect(ctx.destination);
    }
    return ctx;
  }

  function unlock() {
    const context = ensure();
    if (context.state === "running" || context.state === "closed") return Promise.resolve();
    const pending = context.resume().then(
      () => context.state === "running",
      () => false,
    );
    if (context.state === "running") return Promise.resolve();
    if (!resumePromise) {
      resumePromise = new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          context.removeEventListener("statechange", onState);
          resolve();
        };
        const onState = () => {
          if (context.state === "running") finish();
        };
        const timer = setTimeout(finish, 1200);
        context.addEventListener("statechange", onState);
        pending.then((ok) => {
          if (ok || context.state === "running") finish();
        });
      }).finally(() => {
        resumePromise = null;
      });
    }
    return resumePromise;
  }

  function resume() {
    if (!ctx && !enabled) return;
    try {
      unlock();
    } catch {
      /* AudioContext 不可用时不要打断点击 */
    }
  }

  function loadAll() {
    if (loading) return loading;
    loading = (async () => {
      const context = ensure();
      await unlock();
      if (context.state !== "running") throw new Error("suspended");
      const files = [...new Set(Object.values(CLIPS).flat())];
      await Promise.all(
        files.map(async (file) => {
          if (buffers.has(file)) return;
          const response = await fetch(asset(file));
          if (!response.ok) throw new Error(String(response.status));
          buffers.set(file, await context.decodeAudioData(await response.arrayBuffer()));
        }),
      );
    })().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  function pruneVoices(now) {
    for (let i = voices.length - 1; i >= 0; i--) {
      if (voices[i] <= now) voices.splice(i, 1);
    }
  }

  function ducked(base, endAt) {
    pruneVoices(ctx.currentTime);
    const active = voices.length;
    let factor = 1;
    if (active >= DUCK_AFTER) factor = 1 / Math.sqrt(active);
    if (active >= MAX_VOICES) factor *= MAX_VOICES / (active + 1);
    voices.push(endAt);
    return base * factor;
  }

  function play(file, when = 0, { offset = 0, duration, rate = 1, gain = 1, fade = FADE_IN, dest = null, duck = true, lowpass = 0 } = {}) {
    const buffer = buffers.get(file);
    if (!buffer || !ctx || ctx.state !== "running") return;
    const speed = rate > 0 ? rate : 1;
    const available = Math.max(0, buffer.duration - offset);
    const slice = duration == null ? available : Math.min(duration, available);
    if (slice < 0.03) return;

    const startAt = ctx.currentTime + Math.max(0.005, when);
    const playFor = slice / speed;
    const fadeIn = Math.min(Math.max(0.001, fade), playFor * 0.2);
    const fadeOut = Math.min(FADE_OUT, playFor * 0.22);
    const attackEnd = startAt + fadeIn;
    let releaseAt = startAt + playFor - fadeOut;
    let stopAt = startAt + playFor;
    if (releaseAt < attackEnd + 0.008) {
      releaseAt = attackEnd + 0.008;
      stopAt = releaseAt + Math.max(0.012, fadeOut);
    }

    const level = duck ? ducked(gain, stopAt) : gain;
    const source = ctx.createBufferSource();
    const amp = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    source.connect(amp);
    let tail = amp;
    if (lowpass > 0) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpass;
      filter.Q.value = 0.7;
      amp.connect(filter);
      tail = filter;
    }
    tail.connect(dest || master);
    amp.gain.setValueAtTime(0, startAt);
    amp.gain.linearRampToValueAtTime(level, attackEnd);
    amp.gain.linearRampToValueAtTime(level, releaseAt);
    amp.gain.linearRampToValueAtTime(0, stopAt);
    source.start(startAt, offset);
    source.stop(stopAt + 0.02);
    source.onended = () => {
      try {
        source.disconnect();
        amp.disconnect();
        if (tail !== amp) tail.disconnect();
      } catch {
        /* node already torn down */
      }
    };
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  async function safe(run) {
    if (!enabled) return;
    try {
      await unlock();
      if (ctx && ctx.state !== "running" && ctx.state !== "closed") await unlock();
    } catch {
      return;
    }
    if (!enabled || !ctx || ctx.state !== "running") return;
    try {
      await loadAll();
    } catch {
      /* 这一发样本还没解码好，保持开关，下一发再试 */
    }
    if (!enabled || !ctx || ctx.state !== "running") return;
    try {
      run();
    } catch {
      /* one voice failing should not mute the rest */
    }
  }

  function prismBoom() {
    if (!ctx || ctx.state !== "running") return;
    const bus = ctx.createGain();
    const doneAt = ctx.currentTime + PRISM_SECS;
    bus.gain.value = ducked(PRISM_GAIN, doneAt);
    bus.connect(master);
    const pitch = 0.72 + Math.random() * 0.06;
    const layer = { dest: bus, duck: false };
    play(CLIPS.long[0], 0, { ...layer, rate: pitch, gain: 0.64, duration: 2.9, fade: 0.003, lowpass: 900 });
    play(CLIPS.sharp[0], 0, { ...layer, rate: 0.9 + Math.random() * 0.06, gain: 0.56, duration: 1.15, fade: 0.0015 });
    play(CLIPS.sharp[2], 0.024, { ...layer, rate: pitch * 1.12, gain: 0.28, duration: 0.85, fade: 0.0015 });
    play(CLIPS.echo[0], 0.12, { ...layer, rate: pitch * 0.94, gain: 0.38, duration: 2.55, fade: 0.008, lowpass: 700 });
    play(CLIPS.crackle[0], 0.045, { ...layer, rate: 0.96 + Math.random() * 0.1, gain: 0.22, duration: 1.4, fade: 0.002 });
    const dropBus = () => {
      try {
        bus.disconnect();
      } catch {
        /* node already torn down */
      }
    };
    setTimeout(dropBus, Math.ceil(PRISM_SECS * 1000) + 200);
  }

  function shellCrack(delay = 0) {
    const rate = 1.05 + Math.random() * 0.12;
    play(Math.random() < 0.65 ? CLIPS.sharp[0] : CLIPS.sharp[2], delay, {
      rate,
      gain: 0.42,
      duration: 0.46,
      fade: 0.0015,
    });
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      if (enabled) {
        try {
          unlock().then(() => loadAll()).catch(() => {});
        } catch {
          /* 创建上下文失败时保留开关，下次手势再解锁 */
        }
      }
      return enabled;
    },
    resume,
    launch() {
      safe(() => {
        const rate = 0.96 + Math.random() * 0.08;
        play(CLIPS.launchWhistle, 0, { duration: 2.2, rate, gain: 0.5 });
      });
    },
    burst(kind) {
      safe(() => {
        if (kind === "prism") {
          prismBoom();
          return;
        }
        const group = SOUND[kind] || "sharp";
        const list = CLIPS[group] || CLIPS.sharp;
        const rate = 0.94 + Math.random() * 0.12;
        const duration = group === "long" || group === "echo" ? 2.4 : 1.5;
        const gain = group === "echo" ? 0.54 : 0.64;
        play(pick(list), 0, { rate, gain, duration });
        if (kind === "finale" || kind === "pistil" || kind === "doubleRing") {
          play(CLIPS.sharp[0], 0.1, { rate: rate * 0.96, gain: 0.38, duration: 1.2 });
        }
        if (kind === "pistil") shellCrack(0.16);
        if (kind === "doubleRing") shellCrack(0.18);
      });
    },
    tick() {
      safe(() => {
        play(CLIPS.sharp[0], 0, { duration: 0.12, gain: 0.2 });
      });
    },
    afterBurst() {
      safe(() => {
        shellCrack();
      });
    },
  };
}
