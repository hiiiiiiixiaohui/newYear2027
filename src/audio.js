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
  prism: "finale",
};

const MASTER_GAIN = 0.9;
const MAX_VOICES = 8;
const DUCK_AFTER = 2;
const FADE_IN = 0.012;
const FADE_OUT = 0.05;
const CLIP_DRIVE = 3.2;
const CLIP_CEILING = 0.92;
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
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function resume() {
    if (!ctx && !enabled) return;
    try {
      ensure();
    } catch {
      /* AudioContext 不可用时不要打断点击 */
    }
  }

  function loadAll() {
    if (!loading) {
      loading = (async () => {
        const context = ensure();
        const files = [...new Set(Object.values(CLIPS).flat())];
        await Promise.all(
          [...files].map(async (file) => {
            const response = await fetch(asset(file));
            const audio = await context.decodeAudioData(await response.arrayBuffer());
            buffers.set(file, audio);
          }),
        );
      })();
    }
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

  function play(file, when = 0, { offset = 0, duration, rate = 1, gain = 1 } = {}) {
    const buffer = buffers.get(file);
    if (!buffer || !ctx) return;
    const speed = rate > 0 ? rate : 1;
    const available = Math.max(0, buffer.duration - offset);
    const slice = duration == null ? available : Math.min(duration, available);
    if (slice < 0.03) return;

    const startAt = ctx.currentTime + Math.max(0.005, when);
    const playFor = slice / speed;
    const fadeIn = Math.min(FADE_IN, playFor * 0.2);
    const fadeOut = Math.min(FADE_OUT, playFor * 0.22);
    const attackEnd = startAt + fadeIn;
    let releaseAt = startAt + playFor - fadeOut;
    let stopAt = startAt + playFor;
    if (releaseAt < attackEnd + 0.008) {
      releaseAt = attackEnd + 0.008;
      stopAt = releaseAt + Math.max(0.012, fadeOut);
    }

    const level = ducked(gain, stopAt);
    const source = ctx.createBufferSource();
    const amp = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    source.connect(amp);
    amp.connect(master);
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
      ensure();
      await loadAll();
    } catch {
      enabled = false;
      return;
    }
    if (!enabled) return;
    try {
      run();
    } catch {
      /* one voice failing should not mute the rest */
    }
  }

  return {
    get enabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      if (enabled) {
        ensure();
        loadAll().catch(() => {
          enabled = false;
        });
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
        const group = SOUND[kind] || "sharp";
        const list = CLIPS[group] || CLIPS.sharp;
        const rate = 0.94 + Math.random() * 0.12;
        const duration = group === "long" || group === "echo" || kind === "prism" ? 2.4 : 1.5;
        const gain = group === "echo" ? 0.54 : 0.64;
        play(pick(list), 0, { rate, gain, duration });
        if (kind === "finale" || kind === "pistil" || kind === "doubleRing") {
          play(CLIPS.sharp[0], 0.1, { rate: rate * 0.96, gain: 0.38, duration: 1.2 });
        }
        if (kind === "prism") {
          play(CLIPS.echo[0], 0.08, { rate: rate * 0.93, gain: 0.4, duration: 2.4 });
        }
      });
    },
    tick() {
      safe(() => {
        play(CLIPS.sharp[0], 0, { duration: 0.12, gain: 0.2 });
      });
    },
    afterBurst() {
      safe(() => {
        const rate = 1.06 + Math.random() * 0.1;
        play(pick(CLIPS.sharp), 0, { rate, gain: 0.26, duration: 0.58 });
      });
    },
  };
}
