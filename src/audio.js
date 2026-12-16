const CLIPS = {
  launchWhistle: "sounds/whistle.mp3",
  peony: ["sounds/burst-sharp.mp3", "sounds/burst-4.mp3"],
  chrys: ["sounds/burst-sharp-b.mp3", "sounds/burst-2.mp3"],
  willow: ["sounds/pops.mp3", "sounds/fireworks-3.mp3"],
  ring: ["sounds/burst-sharp.mp3"],
  heart: ["sounds/firework-echo.mp3"],
  finale: ["sounds/fireworks-3.mp3", "sounds/burst-sharp-b.mp3", "sounds/burst-4.mp3"],
};

function asset(file) {
  return `${import.meta.env.BASE_URL}${file}`;
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = false;
  let loading = null;
  const buffers = new Map();

  function ensure() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.72;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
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

  function play(file, when = 0, { offset = 0, duration, rate = 1, gain = 1 } = {}) {
    const buffer = buffers.get(file);
    if (!buffer) return;
    const source = ctx.createBufferSource();
    const amp = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    amp.gain.value = gain;
    source.connect(amp);
    amp.connect(master);
    const startAt = ctx.currentTime + when;
    if (duration) source.start(startAt, offset, duration);
    else source.start(startAt, offset);
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  async function safe(run) {
    if (!enabled) return;
    try {
      ensure();
      await loadAll();
      if (!enabled) return;
      run();
    } catch {
      enabled = false;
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
    launch() {
      safe(() => {
        const rate = 0.96 + Math.random() * 0.08;
        play(CLIPS.launchWhistle, 0, { duration: 1.2, rate, gain: 0.85 });
      });
    },
    burst(kind) {
      safe(() => {
        const list = CLIPS[kind] || CLIPS.peony;
        const rate = 0.94 + Math.random() * 0.12;
        const gain = kind === "finale" ? 0.95 : 0.82;
        const duration = kind === "willow" || kind === "heart" ? 2.4 : 1.6;
        play(pick(list), 0, { rate, gain, duration });
        if (kind === "finale") play(pick(CLIPS.chrys), 0.12, { rate: rate * 0.97, gain: 0.7, duration: 1.4 });
      });
    },
    tick() {
      safe(() => {
        play(CLIPS.ring[0], 0, { offset: 0.02, duration: 0.08, gain: 0.28 });
      });
    },
  };
}
