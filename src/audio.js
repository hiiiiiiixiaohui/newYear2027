export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let enabled = false;

  function ensure() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createDynamicsCompressor();
      master.threshold.value = -16;
      master.knee.value = 18;
      master.ratio.value = 6;
      master.attack.value = 0.004;
      master.release.value = 0.22;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    if (!noiseBuffer) {
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return ctx;
  }

  function gate(t, peak, dur, attack = 0.004) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    gain.connect(master);
    return gain;
  }

  function noise(t, dur, peak, fromHz, toHz, type = "lowpass") {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(40, fromHz), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), t + dur);
    const gain = gate(t, peak, dur, 0.003);
    src.connect(filter);
    filter.connect(gain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function thump(t, freq, dur, peak) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + dur);
    const gain = gate(t, peak, dur, 0.004);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function ping(t, freq, dur, peak) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    const gain = gate(t, peak, dur, 0.006);
    osc.connect(gain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function crackle(t, count, spread) {
    for (let i = 0; i < count; i++) {
      const when = t + Math.random() * spread;
      noise(when, 0.04 + Math.random() * 0.05, 0.07 + Math.random() * 0.05, 4200, 1100, "highpass");
    }
  }

  function safe(run) {
    if (!enabled) return;
    try {
      ensure();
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
        try {
          ensure();
          const t = ctx.currentTime;
          ping(t, 523, 0.16, 0.04);
          ping(t + 0.07, 784, 0.2, 0.03);
        } catch {
          enabled = false;
        }
      }
      return enabled;
    },
    launch() {
      safe(() => {
        const t = ctx.currentTime;
        noise(t, 0.34, 0.05, 420, 1900, "bandpass");
        const osc = ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(360, t);
        osc.frequency.exponentialRampToValueAtTime(1680, t + 0.32);
        const gain = gate(t, 0.035, 0.34, 0.02);
        osc.connect(gain);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    },
    burst(kind) {
      safe(() => {
        const t = ctx.currentTime;
        if (kind === "chrys") {
          noise(t, 0.32, 0.26, 3400, 700, "bandpass");
          thump(t, 150, 0.2, 0.1);
          crackle(t, 8, 0.42);
        } else if (kind === "willow") {
          noise(t, 0.95, 0.16, 880, 140, "lowpass");
          thump(t, 62, 0.55, 0.09);
          crackle(t + 0.12, 4, 0.75);
        } else if (kind === "ring") {
          noise(t, 0.16, 0.2, 2600, 800, "bandpass");
          ping(t, 740, 0.28, 0.05);
          ping(t + 0.02, 1110, 0.22, 0.03);
        } else if (kind === "heart") {
          noise(t, 0.3, 0.12, 1200, 280, "lowpass");
          ping(t, 523, 0.45, 0.04);
          ping(t + 0.06, 659, 0.5, 0.032);
          ping(t + 0.12, 784, 0.55, 0.026);
        } else if (kind === "finale") {
          noise(t, 0.75, 0.32, 2100, 110, "lowpass");
          thump(t, 52, 0.6, 0.2);
          crackle(t, 10, 0.85);
          ping(t + 0.05, 523, 0.5, 0.04);
          ping(t + 0.12, 784, 0.55, 0.03);
        } else {
          noise(t, 0.58, 0.3, 1900, 150, "lowpass");
          thump(t, 78, 0.42, 0.18);
          crackle(t, 6, 0.55);
        }
      });
    },
    tick() {
      safe(() => ping(ctx.currentTime, 880, 0.06, 0.028));
    },
  };
}
