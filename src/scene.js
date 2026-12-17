const PALETTES = [
  ["255,244,214", "255,210,140", "255,160,110"],
  ["255,228,236", "255,170,190", "255,206,170"],
  ["232,240,255", "170,200,255", "255,244,220"],
  ["255,250,240", "232,196,122", "255,255,255"],
];
const GOLD = ["255,236,190", "255,214,140", "255,186,96"];
const HEART = ["255,186,204", "255,214,222", "255,228,196", "255,255,250"];
const EGG_CHANCE = 1 / 15;
const EGG_SPAN = 0.9;

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function rgbFromHue(hue, sat, lit) {
  const h = ((hue % 360) + 360) % 360;
  const s = sat / 100;
  const l = lit / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) {
    r = c;
    g = x;
  } else if (hp < 2) {
    r = x;
    g = c;
  } else if (hp < 3) {
    g = c;
    b = x;
  } else if (hp < 4) {
    g = x;
    b = c;
  } else if (hp < 5) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const m = l - c / 2;
  return `${Math.round((r + m) * 255)},${Math.round((g + m) * 255)},${Math.round((b + m) * 255)}`;
}

function sparkColor(p, alpha) {
  if (p.hue == null) return p.color;
  return rgbFromHue(p.hue + (1 - alpha) * (p.hueShift || 0), 86, 58 + 20 * alpha);
}

export function createScene(sky, fx, ink, hooks = {}) {
  const onExplode = hooks.onExplode || (() => {});
  const onLaunch = hooks.onLaunch || (() => {});
  const onBloom = hooks.onBloom || (() => {});
  const sctx = sky.getContext("2d", { alpha: false });
  const fctx = fx.getContext("2d");
  const ictx = ink.getContext("2d");

  let w = 1;
  let h = 1;
  let quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let autoplay = !quiet;
  let autoAcc = 1.15;
  let stars = [];
  let dust = [];
  let buildings = [];
  let sparks = [];
  let rockets = [];
  let shellSeq = 0;
  let currentShell = 0;
  let bloomLive = 0;
  const shells = new Map();
  const bloomQueue = [];
  const BLOOM_LIVE_MAX = 12;
  let lanterns = [];
  let halo = null;
  let shoot = null;
  let shootCooldown = 2.5;
  let photo = null;
  let photoSrc = "";
  const queue = [];
  let raf = 0;
  let last = performance.now();
  let dprApplied = 0;
  let resizeTimer = 0;

  function tightDevice() {
    return navigator.connection?.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2);
  }

  function density() {
    if (quiet) return 0.38;
    const base = w < 760 ? 0.62 : 1;
    return tightDevice() ? base * 0.72 : base;
  }

  function maxSparks() {
    const cap = w < 760 ? 820 : 1500;
    return tightDevice() ? Math.round(cap * 0.65) : cap;
  }

  function later(ms, fn) {
    queue.push({ at: performance.now() + ms, fn });
  }

  function pump(now) {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (now < queue[i].at) continue;
      const fn = queue[i].fn;
      queue.splice(i, 1);
      fn();
    }
  }

  function viewportBox() {
    const vv = window.visualViewport;
    return {
      w: Math.max(1, Math.round(vv ? vv.width : window.innerWidth)),
      h: Math.max(1, Math.round(vv ? vv.height : window.innerHeight)),
    };
  }

  function commitSize(box) {
    const cap = box.w < 760 ? (tightDevice() ? 1.15 : 1.5) : tightDevice() ? 1.35 : 1.85;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    w = box.w;
    h = box.h;
    dprApplied = dpr;
    for (const [canvas, ctx] of [
      [sky, sctx],
      [fx, fctx],
      [ink, ictx],
    ]) {
      canvas.width = Math.floor(box.w * dpr);
      canvas.height = Math.floor(box.h * dpr);
      canvas.style.width = `${box.w}px`;
      canvas.style.height = `${box.h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    makeStars();
    makeCity();
    makeDust();
  }

  function resize() {
    const box = viewportBox();
    for (const canvas of [sky, fx, ink]) {
      canvas.style.width = `${box.w}px`;
      canvas.style.height = `${box.h}px`;
    }
    const cap = box.w < 760 ? (tightDevice() ? 1.15 : 1.5) : tightDevice() ? 1.35 : 1.85;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    const jump = stars.length === 0 || Math.abs(box.w - w) > 80 || Math.abs(box.h - h) > 140 || Math.abs(dpr - dprApplied) > 0.01;
    window.clearTimeout(resizeTimer);
    if (jump) {
      commitSize(box);
      return;
    }
    if (box.w === w && box.h === h) return;
    resizeTimer = window.setTimeout(() => commitSize(viewportBox()), 120);
  }

  function makeStars() {
    const count = Math.min(220, Math.max(80, Math.floor((w * h) / 14000)));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h * 0.78,
      r: Math.random() < 0.09 ? 1.7 : Math.random() * 1.05 + 0.25,
      a: 0.25 + Math.random() * 0.7,
      tw: 0.5 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function makeDust() {
    const count = quiet ? 24 : 64;
    dust = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.3 + 0.3,
      s: 8 + Math.random() * 16,
      a: 0.12 + Math.random() * 0.28,
      drift: Math.random() * 12 - 6,
    }));
  }

  function makeCity() {
    buildings = [];
    let x = -8;
    while (x < w + 20) {
      const bw = 16 + Math.random() * 40;
      const bh = 22 + Math.random() * Math.min(140, h * 0.16);
      const win = [];
      const cols = Math.max(1, Math.floor((bw - 6) / 7));
      const rows = Math.max(1, Math.floor((bh - 8) / 9));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (Math.random() < 0.5) win.push({ c, r, p: Math.random() * 10 });
        }
      }
      buildings.push({ x, bw, bh, win });
      x += bw + 4 + Math.random() * 12;
    }
  }

  function spark(opts) {
    return {
      glow: false,
      twinkle: false,
      ...opts,
      max: opts.life,
    };
  }

  function pushSparks(list) {
    const room = maxSparks() - sparks.length;
    if (room <= 0) return [];
    const slice = list.slice(0, room);
    sparks.push(...slice);
    return slice;
  }

  function burst({ x, y, count, speed, jitter = 0.35, gravity, life, drag, palette, size, glow = false, trail = false, split = false, bloom = false, bloomR = 1.62 }) {
    const list = [];
    const n = Math.max(6, Math.floor(count * density()));
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (1 - jitter + Math.random() * jitter * 2);
      const span = life * (0.72 + Math.random() * 0.45);
      list.push(
        spark({
          x,
          y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          g: gravity,
          drag,
          life: span,
          r: size * (0.55 + Math.random() * 0.9),
          color: palette[i % palette.length],
          glow,
          trail,
          split,
          splitLife: span * 0.46,
          splitShell: split ? currentShell : 0,
          twinkle: Math.random() < 0.35,
        }),
      );
    }
    const placed = pushSparks(list);
    if (bloom) noteBloom(placed, bloomR);
    return placed;
  }

  function ring(x, y, palette, speed = 150, gravity = 14) {
    const n = Math.max(18, Math.floor(72 * density()));
    const list = [];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2;
      list.push(
        spark({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          g: gravity,
          drag: 0.55,
          life: 1.25 + Math.random() * 0.3,
          r: 1.5,
          color: palette[i % palette.length],
          twinkle: true,
        }),
      );
    }
    pushSparks(list);
  }

  function spawnHeart(x, y, scale = Math.min(w * 0.16, 92) / 16) {
    const n = Math.max(28, Math.floor(110 * density()));
    const list = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const hx = 16 * Math.sin(t) ** 3;
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      list.push(
        spark({
          x: x + hx * scale,
          y: y + hy * scale,
          vx: (Math.random() - 0.5) * 14,
          vy: (Math.random() - 0.5) * 14 - 10,
          g: 16,
          drag: 0.7,
          life: 1.7 + Math.random() * 0.7,
          r: 1.85,
          color: HEART[i % HEART.length],
          glow: true,
          twinkle: true,
        }),
      );
    }
    pushSparks(list);
    pushSparks([
      spark({
        x,
        y,
        vx: 0,
        vy: 0,
        g: 0,
        drag: 0,
        life: 0.22,
        r: 10,
        color: "255,246,236",
        glow: true,
      }),
    ]);
  }

  function spawnArc(x, y, count, { from, to, speed, gravity, life, drag, palette, size, trail, bloom = false }) {
    const list = [];
    for (let i = 0; i < count; i++) {
      const angle = from + ((to - from) * i) / Math.max(1, count - 1);
      list.push(
        spark({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          g: gravity,
          drag,
          life,
          r: size,
          color: palette[i % palette.length],
          trail,
          glow: true,
        }),
      );
    }
    const placed = pushSparks(list);
    if (bloom) noteBloom(placed, size);
  }

  function speedForReach(reach, drag, life) {
    const decay = 1 - Math.exp(-drag * life);
    if (decay < 0.05) return reach / Math.max(life, 0.05);
    return (reach * drag) / decay;
  }

  function makeRoom(need) {
    const overflow = sparks.length + need - maxSparks();
    if (overflow <= 0) return;
    sparks.sort((a, b) => a.life - b.life);
    sparks.splice(0, Math.min(overflow, sparks.length));
  }

  function noteCrack(shell) {
    if (!shell || shell.cracks >= 3) return;
    shell.cracks += 1;
    onBloom();
  }

  function openShell(kind) {
    const id = ++shellSeq;
    currentShell = id;
    shells.set(id, { left: kind === "prism" ? 8 : 5, cracks: 0 });
    later(5600, () => shells.delete(id));
  }

  function noteBloom(list, minR) {
    const shell = shells.get(currentShell);
    if (!shell || !list || shell.left <= 0) return;
    const big = [];
    for (const p of list) {
      if (p.r >= minR && !p.bloomShell && !p.split) big.push(p);
    }
    for (let i = big.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const swap = big[i];
      big[i] = big[j];
      big[j] = swap;
    }
    big.sort((a, b) => b.r - a.r);
    const n = Math.min(shell.left, big.length);
    for (let i = 0; i < n; i++) {
      big[i].bloomShell = currentShell;
      big[i].bloomAt = big[i].max * (0.3 + Math.random() * 0.18);
      shell.left -= 1;
    }
  }

  function makeBloomKids(p) {
    const count = Math.max(10, Math.round(16 * density()));
    const kids = [];
    const spin = Math.random() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const angle = spin + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const v = 86 + Math.random() * 40;
      const span = 0.66 + Math.random() * 0.3;
      const kid = {
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * v + p.vx * 0.14,
        vy: Math.sin(angle) * v + p.vy * 0.14,
        g: 22,
        drag: 1.95,
        life: span,
        r: 0.8 + Math.random() * 0.4,
        color: p.color,
        glow: true,
        twinkle: Math.random() < 0.45,
      };
      if (p.hue != null) {
        kid.hue = (p.hue + (Math.random() - 0.5) * 16 + 360) % 360;
        kid.hueShift = 8;
      }
      kids.push(spark(kid));
    }
    return kids;
  }

  function flushBlooms() {
    if (!bloomQueue.length) return;
    const batch = bloomQueue.splice(0, bloomQueue.length);
    const groups = batch.map((p) => ({ p, kids: makeBloomKids(p) }));
    const children = [];
    for (const group of groups) children.push(...group.kids);
    makeRoom(Math.min(children.length, maxSparks()));
    const placed = pushSparks(children);
    if (!placed.length) return;
    for (const group of groups) {
      bloomLive++;
      later(980, () => {
        bloomLive = Math.max(0, bloomLive - 1);
      });
      group.p.life = Math.min(group.p.life, 0.06);
      noteCrack(shells.get(group.p.bloomShell));
    }
  }

  function prismShell(x, y, spec) {
    const drag = spec.drag;
    const life = spec.life;
    const reach = Math.min(w, h) * (EGG_SPAN / 2) * spec.scale;
    const speed = speedForReach(reach, drag, life);
    const jitter = spec.jitter ?? 0.06;
    const n = Math.max(8, Math.floor(spec.count * density()));
    const list = [];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2;
      const j = 1 - jitter + Math.random() * jitter * 2;
      const hue = (spec.spin + (i / n) * 360) % 360;
      list.push(
        spark({
          x,
          y,
          vx: Math.cos(angle) * speed * j,
          vy: Math.sin(angle) * speed * j,
          g: spec.gravity,
          drag,
          life: life * (0.94 + Math.random() * 0.06),
          r: spec.size * (0.82 + Math.random() * 0.36),
          color: rgbFromHue(hue, 86, 68),
          hue,
          hueShift: spec.hueShift ?? 18,
          glow: spec.glow || false,
          trail: spec.trail || false,
          twinkle: Math.random() < 0.5,
        }),
      );
    }
    const placed = pushSparks(list);
    if (spec.bloomR) noteBloom(placed, spec.bloomR);
    return placed;
  }

  function prism(x, y) {
    const spin = Math.random() * 360;
    const drag = 4.2;
    const life = 1.55;
    makeRoom(Math.floor(460 * density()));
    prismShell(x, y, { count: 40, scale: 0.46, drag: 2.2, life: 0.34, size: 2.2, spin, glow: true, gravity: 0, jitter: 0.04, hueShift: 8 });
    prismShell(x, y, { count: 120, scale: 1, drag, life, size: 2.05, spin, glow: true, gravity: 8, jitter: 0.03 });
    prismShell(x, y, { count: 84, scale: 0.68, drag: 3.4, life: 1.45, size: 1.65, spin: spin + 20, glow: false, gravity: 10, jitter: 0.08, hueShift: 16 });
    prismShell(x, y, { count: 130, scale: 0.4, drag: 2.2, life: 1.35, size: 1.55, spin: spin + 8, glow: true, gravity: 14, jitter: 0.35, hueShift: 24 });
    prismShell(x, y, { count: 16, scale: 1, drag, life, size: 3.25, spin: spin + 11, glow: true, trail: true, gravity: 6, jitter: 0.02, hueShift: 14, bloomR: 2.5 });
    pushSparks([
      spark({
        x,
        y,
        vx: 0,
        vy: 0,
        g: 0,
        drag: 0,
        life: 0.16,
        r: 16,
        color: "255,252,246",
        glow: true,
      }),
    ]);
    later(150, () => {
      makeRoom(Math.floor(64 * density()));
      prismShell(x, y, { count: 56, scale: 0.52, drag: 3.0, life: 1.2, size: 1.95, spin: spin + 46, glow: true, gravity: 10, jitter: 0.08, hueShift: 20 });
    });
  }

  const patterns = {
    peony(x, y, palette) {
      burst({ x, y, count: 90, speed: 170, jitter: 0.45, gravity: 36, life: 1.15, drag: 1.3, palette, size: 1.8, bloom: true, bloomR: 1.9 });
    },
    chrys(x, y, palette) {
      burst({ x, y, count: 110, speed: 210, jitter: 0.25, gravity: 22, life: 1.35, drag: 0.55, palette, size: 1.25, trail: true, bloom: true, bloomR: 1.58 });
    },
    dahlia(x, y, palette) {
      burst({ x, y, count: 26, speed: 240, jitter: 0.15, gravity: 28, life: 1.45, drag: 0.4, palette, size: 3.1, glow: true, bloom: true, bloomR: 2.45 });
    },
    willow(x, y) {
      burst({ x, y, count: 70, speed: 80, jitter: 0.45, gravity: 70, life: 2.5, drag: 0.25, palette: GOLD, size: 1.45, trail: true });
    },
    palm(x, y) {
      spawnArc(x, y, 9, { from: -Math.PI * 0.95, to: -Math.PI * 0.05, speed: 120, gravity: 78, life: 2.3, drag: 0.3, palette: GOLD, size: 2.5, trail: true });
    },
    kamuro(x, y) {
      burst({ x, y, count: 140, speed: 60, jitter: 0.5, gravity: 28, life: 3.1, drag: 0.45, palette: GOLD, size: 1.15, trail: true, glow: true });
    },
    brocade(x, y, palette) {
      burst({ x, y, count: 100, speed: 130, jitter: 0.35, gravity: 34, life: 2.2, drag: 0.4, palette, size: 1.35, trail: true, glow: true, bloom: true, bloomR: 1.68 });
    },
    horsetail(x, y) {
      burst({ x, y, count: 80, speed: 36, jitter: 0.8, gravity: 110, life: 2.4, drag: 0.2, palette: GOLD, size: 1.3, trail: true });
    },
    ring(x, y, palette) {
      ring(x, y, palette);
    },
    doubleRing(x, y, palette) {
      ring(x, y, palette, 120, 10);
      later(180, () => ring(x, y, HEART, 190, 12));
    },
    pistil(x, y, palette) {
      burst({ x, y, count: 80, speed: 190, jitter: 0.3, gravity: 30, life: 1.25, drag: 0.8, palette, size: 1.5 });
      later(160, () => burst({ x, y, count: 36, speed: 70, jitter: 0.2, gravity: 18, life: 1.1, drag: 0.6, palette: HEART, size: 2, glow: true }));
    },
    crossette(x, y, palette) {
      burst({ x, y, count: 16, speed: 160, jitter: 0.08, gravity: 24, life: 1.35, drag: 0.35, palette, size: 2.2, glow: true, split: true });
    },
    spider(x, y, palette) {
      burst({ x, y, count: 18, speed: 320, jitter: 0.05, gravity: 8, life: 0.72, drag: 0.15, palette, size: 1.5, trail: true });
    },
    crown(x, y, palette) {
      spawnArc(x, y, 36, { from: -Math.PI, to: 0, speed: 150, gravity: 90, life: 2, drag: 0.35, palette, size: 1.6, trail: true, bloom: true });
    },
    coconut(x, y) {
      spawnArc(x, y, 6, { from: -Math.PI * 0.85, to: -Math.PI * 0.15, speed: 70, gravity: 140, life: 2.2, drag: 0.2, palette: ["255,244,220", "232,196,122"], size: 2.8, trail: true });
    },
    heart(x, y) {
      spawnHeart(x, y);
    },
    doubleHeart(x, y) {
      const gap = Math.min(78, w * 0.09);
      spawnHeart(x - gap, y, Math.min(w * 0.1, 58) / 16);
      spawnHeart(x + gap, y, Math.min(w * 0.1, 58) / 16);
    },
    heartRing(x, y) {
      const radius = Math.min(96, w * 0.11);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
        spawnHeart(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 2.3);
      }
    },
  };

  const KINDS = Object.keys(patterns);
  const LOVE = ["heart", "doubleHeart", "heartRing"];

  function explode(r) {
    openShell(r.kind);
    if (r.finale && r.kind !== "prism") makeRoom(Math.floor(180 * density()));
    if (r.kind === "prism") prism(r.x, r.y);
    else (patterns[r.kind] || patterns.peony)(r.x, r.y, r.palette);
    onExplode({ kind: r.kind });
  }

  function launch(x, y, kind, user = false, finaleShot = false) {
    let tx = Math.min(w - 18, Math.max(18, x));
    let ty = y > h * 0.62 ? h * (0.24 + Math.random() * 0.22) : Math.max(36, Math.min(y, h - 70));
    let picked = kind;
    if (!picked) picked = Math.random() < EGG_CHANCE ? "prism" : user ? tapKind() : randomKind();
    if (picked === "prism") {
      tx = w * 0.5 + (tx - w * 0.5) * 0.16;
      ty = h * (0.22 + Math.random() * 0.1);
    }
    const startX = Math.min(w - 12, Math.max(12, tx + (Math.random() - 0.5) * (picked === "prism" ? 40 : 70)));
    rockets.push({
      x: startX,
      y: h + 4,
      tx,
      ty,
      kind: picked,
      age: 0,
      user,
      finale: finaleShot,
      palette: pick(PALETTES),
    });
    onLaunch({ user });
  }

  function pickKind(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  function tapKind() {
    return pickKind(KINDS);
  }

  function randomKind() {
    return pickKind(KINDS);
  }

  function heartAt(x, y) {
    const kind = pickKind(LOVE);
    const tx = x == null ? w * (0.16 + Math.random() * 0.68) : x;
    const ty = y == null ? h * (0.12 + Math.random() * 0.3) : y;
    launch(tx, ty, kind, true);
  }

  function makeHalo(x, y) {
    return {
      x,
      y,
      motes: Array.from({ length: quiet ? 18 : 56 }, () => ({
        a: Math.random() * Math.PI * 2,
        s: 0.25 + Math.random() * 0.7,
        rad: 0.72 + Math.random() * 0.55,
        r: 0.6 + Math.random() * 1.5,
        p: Math.random() * 6,
      })),
    };
  }

  function celebrate(x, y) {
    halo = makeHalo(x, y);
    spawnHeart(x, y);
    onExplode({ kind: "finale" });
  }

  function moveHalo(x, y) {
    if (!halo) return;
    halo.x = x;
    halo.y = y;
  }

  function clearCelebrate() {
    halo = null;
  }

  function barrage() {
    const kinds = ["peony", "chrys", "heart", "willow", "ring", "peony", "chrys", "peony"];
    kinds.forEach((kind, i) => {
      later(i * 240, () => {
        const px = 0.12 + (i % 5) * 0.18;
        launch(w * px, h * (0.16 + (i % 3) * 0.07), kind, false);
      });
    });
  }

  function finale() {
    const spare = quiet || tightDevice();
    const shots = [];
    const columns = spare ? [0.14, 0.38, 0.62, 0.86] : [0.08, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8, 0.92];
    const opening = ["peony", "chrys", "ring", "dahlia", "chrys", "brocade", "ring", "peony"];
    columns.forEach((x, i) => {
      shots.push({ at: i * (spare ? 160 : 70), x, y: i % 2 ? 0.28 : 0.14, kind: opening[i % opening.length] });
    });
    if (!spare) {
      [0.16, 0.34, 0.5, 0.66, 0.84].forEach((x, i) => {
        shots.push({ at: 420 + i * 90, x, y: 0.22, kind: i % 2 ? "ring" : "pistil" });
      });
    }
    shots.push({ at: spare ? 1200 : 1680, x: 0.5, y: 0.2, kind: "prism" });
    const crown = spare
      ? [
          [2600, 0.18, 0.32, "willow"],
          [2850, 0.82, 0.32, "crown"],
          [3100, 0.5, 0.24, "heart"],
        ]
      : [
          [3200, 0.14, 0.32, "willow"],
          [3380, 0.86, 0.32, "crown"],
          [3560, 0.28, 0.16, "brocade"],
          [3740, 0.72, 0.16, "kamuro"],
          [3980, 0.5, 0.26, "heart"],
        ];
    for (const [at, x, y, kind] of crown) shots.push({ at, x, y, kind });
    const tailCount = spare ? 3 : 5;
    const tailStart = spare ? 4200 : 5000;
    const tailGap = spare ? 700 : 520;
    for (let i = 0; i < tailCount; i++) {
      shots.push({
        at: tailStart + i * tailGap,
        x: i % 2 ? 0.88 : 0.12,
        y: 0.16 + (i % 3) * 0.05,
        kind: i % 2 ? "ring" : "peony",
      });
    }
    for (const shot of shots) {
      later(shot.at, () => launch(w * shot.x, h * shot.y, shot.kind, false, true));
    }
  }

  function addLantern(text) {
    const value = text.trim().slice(0, 24);
    if (!value) return;
    lanterns.push({
      x: w * (0.18 + Math.random() * 0.64),
      y: h * 0.64,
      text: value,
      vy: -34 - Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
    });
    if (lanterns.length > 6) lanterns.shift();
  }

  function stepSpark(p, dt) {
    const damp = Math.exp(-p.drag * dt);
    p.vx *= damp;
    p.vy *= damp;
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.trail && sparks.length < maxSparks() * 0.92 && Math.random() < Math.min(0.8, dt * 28)) {
      const mote = {
        x: p.x,
        y: p.y,
        vx: (Math.random() - 0.5) * 10,
        vy: 8 + Math.random() * 10,
        g: 18,
        drag: 1.8,
        life: 0.32,
        r: Math.max(0.6, p.r * 0.45),
        color: p.color,
      };
      if (p.hue != null) {
        mote.hue = p.hue + (Math.random() - 0.5) * 18;
        mote.hueShift = 12;
        mote.glow = true;
      }
      sparks.push(spark(mote));
    }
    if (p.split && !p.didSplit && p.life < p.splitLife) {
      p.didSplit = true;
      noteCrack(shells.get(p.splitShell));
      const angle = Math.atan2(p.vy, p.vx);
      for (let arm = 0; arm < 4; arm++) {
        const a = angle + (arm * Math.PI) / 2;
        sparks.push(
          spark({
            x: p.x,
            y: p.y,
            vx: Math.cos(a) * 110,
            vy: Math.sin(a) * 110,
            g: 28,
            drag: 0.7,
            life: 0.55,
            r: 1.5,
            color: p.color,
            glow: true,
          }),
        );
      }
    }
    if (p.bloomShell && !p.didBloom && p.life <= p.bloomAt) {
      if (bloomLive + bloomQueue.length >= BLOOM_LIVE_MAX) {
        if (p.life < 0.22) p.didBloom = true;
      } else {
        p.didBloom = true;
        bloomQueue.push(p);
      }
    }
    return p.life > 0;
  }

  function stepRocket(r, dt) {
    r.px = r.x;
    r.py = r.y;
    r.age += dt;
    const dx = r.tx - r.x;
    const dy = r.ty - r.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < 14 || r.age > 2.5) return true;
    const pace = r.kind === "prism" ? 0.86 : 1;
    const speed = Math.min(980, 460 + dist * 0.35) * pace;
    r.x += (dx / dist) * speed * dt;
    r.y += (dy / dist) * speed * dt;
    if (sparks.length < maxSparks() && !quiet) {
      if (r.kind === "prism") {
        const hue = (r.age * 420) % 360;
        sparks.push(
          spark({
            x: r.x,
            y: r.y,
            vx: (Math.random() - 0.5) * 14,
            vy: 34 + Math.random() * 26,
            g: 18,
            drag: 1.35,
            life: 0.5,
            r: 2.35,
            color: rgbFromHue(hue, 90, 70),
            hue,
            hueShift: 14,
            glow: true,
          }),
        );
        if (sparks.length < maxSparks()) {
          sparks.push(
            spark({
              x: r.x,
              y: r.y,
              vx: (Math.random() - 0.5) * 8,
              vy: 16,
              g: 0,
              drag: 2.1,
              life: 0.18,
              r: 1.45,
              color: "255,252,246",
              glow: true,
            }),
          );
        }
      } else {
        sparks.push(
          spark({
            x: r.x,
            y: r.y,
            vx: (Math.random() - 0.5) * 18,
            vy: 20 + Math.random() * 24,
            g: 0,
            drag: 2.4,
            life: 0.16,
            r: 1.05,
            color: "255,226,180",
          }),
        );
      }
    }
    return false;
  }

  function update(dt, now) {
    pump(now);
    if (autoplay) {
      autoAcc += dt;
      if (autoAcc > 2.9) {
        autoAcc = 0;
        launch(w * (0.14 + Math.random() * 0.72), h * (0.16 + Math.random() * 0.26), null, false);
      }
    }

    let i = rockets.length;
    while (i--) {
      if (stepRocket(rockets[i], dt)) {
        explode(rockets[i]);
        rockets[i] = rockets[rockets.length - 1];
        rockets.pop();
      }
    }

    i = sparks.length;
    while (i--) {
      if (!stepSpark(sparks[i], dt)) {
        sparks[i] = sparks[sparks.length - 1];
        sparks.pop();
      }
    }
    flushBlooms();

    for (const mote of dust) {
      mote.y += mote.s * dt;
      mote.x += mote.drift * dt;
      if (mote.y > h + 6) {
        mote.y = -4;
        mote.x = Math.random() * w;
      }
    }

    for (const lantern of lanterns) lantern.y += lantern.vy * dt;
    lanterns = lanterns.filter((lantern) => lantern.y > -50);

    if (halo) {
      for (const mote of halo.motes) mote.a += mote.s * dt;
    }

    if (!quiet) {
      shootCooldown -= dt;
      if (!shoot && shootCooldown <= 0) {
        shoot = {
          x: Math.random() * w * 0.72,
          y: Math.random() * h * 0.32 + 10,
          vx: 480 + Math.random() * 220,
          vy: 140 + Math.random() * 90,
          life: 0.8,
          max: 0.8,
        };
        shootCooldown = 7 + Math.random() * 9;
      }
      if (shoot) {
        shoot.life -= dt;
        shoot.x += shoot.vx * dt;
        shoot.y += shoot.vy * dt;
        if (shoot.life <= 0) shoot = null;
      }
    }
  }

  function drawSky(time) {
    if (photo) {
      const scale = Math.max(w / photo.width, h / photo.height);
      const dw = photo.width * scale;
      const dh = photo.height * scale;
      sctx.drawImage(photo, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const veil = sctx.createLinearGradient(0, 0, 0, h);
      veil.addColorStop(0, "rgba(5,7,18,0.45)");
      veil.addColorStop(0.42, "rgba(5,7,18,0.3)");
      veil.addColorStop(1, "rgba(5,7,18,0.78)");
      sctx.fillStyle = veil;
      sctx.fillRect(0, 0, w, h);
    } else {
      const g = sctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#050712");
      g.addColorStop(0.45, "#14182e");
      g.addColorStop(0.74, "#2c1c24");
      g.addColorStop(1, "#100e10");
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, w, h);
    }

    const starDim = photo ? 0.35 : 1;
    for (const star of stars) {
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * star.tw + star.phase));
      sctx.globalAlpha = star.a * tw * starDim;
      sctx.fillStyle = "#f7f3ea";
      sctx.beginPath();
      sctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.globalAlpha = 1;

    const rad = Math.max(16, Math.min(w, h) * 0.04);
    const mx = w - rad * 2.5;
    const my = Math.max(rad * 2, h * 0.12);
    sctx.save();
    sctx.fillStyle = "rgba(255,244,220,0.92)";
    sctx.shadowColor = "rgba(255,214,160,0.55)";
    sctx.shadowBlur = 18;
    sctx.beginPath();
    sctx.arc(mx, my, rad, 0, Math.PI * 2, false);
    sctx.arc(mx + rad * 0.48, my - rad * 0.1, rad * 0.8, 0, Math.PI * 2, true);
    sctx.fill("evenodd");
    sctx.restore();

    if (shoot) {
      const alpha = Math.max(0, shoot.life / shoot.max);
      const x2 = shoot.x - shoot.vx * 0.07;
      const y2 = shoot.y - shoot.vy * 0.07;
      const beam = sctx.createLinearGradient(shoot.x, shoot.y, x2, y2);
      beam.addColorStop(0, `rgba(255,255,255,${alpha})`);
      beam.addColorStop(1, "rgba(255,255,255,0)");
      sctx.strokeStyle = beam;
      sctx.lineWidth = 1.5;
      sctx.beginPath();
      sctx.moveTo(shoot.x, shoot.y);
      sctx.lineTo(x2, y2);
      sctx.stroke();
    }

    const glow = sctx.createRadialGradient(w * 0.5, h * 0.94, 10, w * 0.5, h * 0.94, w * 0.62);
    glow.addColorStop(0, "rgba(255,176,112,0.38)");
    glow.addColorStop(0.42, "rgba(120,48,62,0.16)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    sctx.fillStyle = glow;
    sctx.fillRect(0, 0, w, h);

    if (!photo) for (const b of buildings) {
      sctx.fillStyle = "#080a10";
      sctx.fillRect(b.x, h - b.bh, b.bw, b.bh + 8);
      for (const win of b.win) {
        const flicker = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(time * 1.4 + win.p));
        sctx.fillStyle = `rgba(255,206,150,${0.15 + (win.p % 1) * 0.55 * flicker})`;
        sctx.fillRect(b.x + 4 + win.c * 7, h - b.bh + 6 + win.r * 9, 2.5, 3.5);
      }
    }

    for (const mote of dust) {
      sctx.globalAlpha = mote.a;
      sctx.fillStyle = "#f4ead8";
      sctx.beginPath();
      sctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
      sctx.fill();
    }
    sctx.globalAlpha = 1;
  }

  function drawFx() {
    fctx.globalCompositeOperation = "source-over";
    fctx.clearRect(0, 0, w, h);
    fctx.globalCompositeOperation = "lighter";
    for (const p of sparks) {
      const alpha = Math.max(0, p.life / p.max);
      const flicker = p.twinkle ? 0.65 + 0.35 * Math.sin(p.life * 28) : 1;
      const color = sparkColor(p, alpha);
      if (p.glow) {
        fctx.fillStyle = `rgba(${color},${alpha * 0.16})`;
        fctx.beginPath();
        fctx.arc(p.x, p.y, p.r * 5, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.fillStyle = `rgba(${color},${alpha * flicker})`;
      fctx.beginPath();
      fctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      fctx.fill();
    }
    for (const r of rockets) {
      if (r.kind === "prism") {
        const hue = (r.age * 280) % 360;
        const color = rgbFromHue(hue, 90, 70);
        if (r.px != null) {
          const dx = r.x - r.px;
          const dy = r.y - r.py;
          fctx.strokeStyle = `rgba(${color},0.9)`;
          fctx.lineWidth = 3.4;
          fctx.beginPath();
          fctx.moveTo(r.x - dx * 5, r.y - dy * 5);
          fctx.lineTo(r.x, r.y);
          fctx.stroke();
        }
        fctx.fillStyle = `rgba(${color},0.5)`;
        fctx.beginPath();
        fctx.arc(r.x, r.y, 8, 0, Math.PI * 2);
        fctx.fill();
        fctx.fillStyle = "rgba(255,252,248,0.98)";
        fctx.beginPath();
        fctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
        fctx.fill();
      } else {
        fctx.fillStyle = "rgba(255,248,236,0.95)";
        fctx.beginPath();
        fctx.arc(r.x, r.y, 2.1, 0, Math.PI * 2);
        fctx.fill();
      }
    }
    fctx.globalCompositeOperation = "source-over";
  }

  function drawInk(time) {
    ictx.clearRect(0, 0, w, h);
    for (const lantern of lanterns) {
      const sway = Math.sin(time * 0.9 + lantern.phase) * 18;
      const x = lantern.x + sway;
      const y = lantern.y;
      ictx.save();
      ictx.translate(x, y);
      const body = ictx.createLinearGradient(0, -16, 0, 16);
      body.addColorStop(0, "rgba(255,220,170,0.2)");
      body.addColorStop(0.5, "rgba(255,168,104,0.92)");
      body.addColorStop(1, "rgba(214,92,72,0.55)");
      ictx.fillStyle = "rgba(255,196,140,0.2)";
      ictx.beginPath();
      ictx.arc(0, 0, 34, 0, Math.PI * 2);
      ictx.fill();
      ictx.fillStyle = body;
      ictx.beginPath();
      ictx.ellipse(0, 0, 13, 17, 0, 0, Math.PI * 2);
      ictx.fill();
      ictx.strokeStyle = "rgba(255,228,190,0.7)";
      ictx.beginPath();
      ictx.moveTo(0, 16);
      ictx.lineTo(0, 26);
      ictx.stroke();
      ictx.fillStyle = "rgba(255,246,232,0.95)";
      ictx.font = `${lantern.text.length > 10 ? 12 : 15}px "Songti SC","STSong","SimSun",serif`;
      ictx.textAlign = "center";
      ictx.fillText(lantern.text, 0, -28);
      ictx.restore();
    }

    if (!halo) return;
    const rx = Math.min(w * 0.26, 168);
    const ry = rx * 0.62;
    for (const mote of halo.motes) {
      const alpha = 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(time * 3 + mote.p));
      ictx.fillStyle = `rgba(255,228,190,${alpha})`;
      ictx.beginPath();
      ictx.arc(halo.x + Math.cos(mote.a) * rx * mote.rad, halo.y + Math.sin(mote.a) * ry * mote.rad, mote.r, 0, Math.PI * 2);
      ictx.fill();
    }
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    update(dt, now);
    drawSky(now / 1000);
    drawFx();
    drawInk(now / 1000);
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    frame(now);
  }

  function start() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  resize();
  start();

  return {
    resize,
    launch,
    heartAt,
    celebrate,
    moveHalo,
    clearCelebrate,
    barrage,
    finale,
    addLantern,
    setAutoplay(value) {
      autoplay = value && !quiet;
    },
    setQuiet(value) {
      quiet = value;
      if (quiet) autoplay = false;
    },
    clearQueue() {
      queue.length = 0;
    },
    setPhoto(src) {
      if (!src) {
        photo = null;
        photoSrc = "";
        return;
      }
      if (src === photoSrc && photo) return;
      photoSrc = src;
      const img = new Image();
      img.onload = () => {
        if (photoSrc === src) photo = img;
      };
      img.src = src;
    },
  };
}
