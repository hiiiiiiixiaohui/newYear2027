const PALETTES = [
  ["255,244,214", "255,210,140", "255,160,110"],
  ["255,228,236", "255,170,190", "255,206,170"],
  ["232,240,255", "170,200,255", "255,244,220"],
  ["255,250,240", "232,196,122", "255,255,255"],
];
const GOLD = ["255,236,190", "255,214,140", "255,186,96"];
const HEART = ["255,186,204", "255,214,222", "255,228,196", "255,255,250"];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function createScene(sky, fx, ink, hooks = {}) {
  const onExplode = hooks.onExplode || (() => {});
  const onLaunch = hooks.onLaunch || (() => {});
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
  let lanterns = [];
  let halo = null;
  let shoot = null;
  let shootCooldown = 2.5;
  let photo = null;
  let photoSrc = "";
  const queue = [];
  let raf = 0;
  let last = performance.now();

  function density() {
    if (quiet) return 0.38;
    return w < 760 ? 0.62 : 1;
  }

  function maxSparks() {
    return w < 760 ? 820 : 1500;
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

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, w < 760 ? 1.5 : 1.85);
    for (const [canvas, ctx] of [
      [sky, sctx],
      [fx, fctx],
      [ink, ictx],
    ]) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    makeStars();
    makeCity();
    makeDust();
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

  function burst({ x, y, count, speed, jitter = 0.35, gravity, life, drag, palette, size, glow = false }) {
    const list = [];
    const n = Math.max(8, Math.floor(count * density()));
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (1 - jitter + Math.random() * jitter * 2);
      list.push(
        spark({
          x,
          y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          g: gravity,
          drag,
          life: life * (0.72 + Math.random() * 0.45),
          r: size * (0.55 + Math.random() * 0.9),
          color: palette[i % palette.length],
          glow,
          twinkle: Math.random() < 0.35,
        }),
      );
    }
    return pushSparks(list);
  }

  function ring(x, y, palette) {
    const n = Math.max(18, Math.floor(72 * density()));
    const speed = 150;
    const list = [];
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2;
      list.push(
        spark({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          g: 14,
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

  function spawnHeart(x, y) {
    const n = Math.max(36, Math.floor(150 * density()));
    const scale = Math.min(w * 0.2, 120) / 16;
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

  function explode(r) {
    const { x, y, palette } = r;
    if (r.kind === "heart") spawnHeart(x, y);
    else if (r.kind === "willow") {
      burst({ x, y, count: 64, speed: 92, jitter: 0.5, gravity: 150, life: 2.15, drag: 0.35, palette: GOLD, size: 1.55 });
    } else if (r.kind === "ring") ring(x, y, palette);
    else if (r.kind === "chrys") {
      burst({ x, y, count: 130, speed: 270, jitter: 0.2, gravity: 10, life: 1.05, drag: 0.85, palette, size: 1.15 });
    } else {
      const made = burst({
        x,
        y,
        count: 96,
        speed: 168,
        jitter: 0.5,
        gravity: 32,
        life: 1.35,
        drag: 1.15,
        palette,
        size: 1.7,
      });
      for (let i = 0; i < 4; i++) {
        const seed = made[Math.floor(Math.random() * made.length)];
        if (!seed) continue;
        later(240 + Math.random() * 260, () => {
          if (seed.life <= 0) return;
          burst({
            x: seed.x,
            y: seed.y,
            count: 8,
            speed: 46,
            jitter: 0.4,
            gravity: 22,
            life: 0.42,
            drag: 1.2,
            palette: ["255,255,245", "255,226,186"],
            size: 1.2,
          });
        });
      }
    }
    onExplode({ kind: r.kind });
  }

  function launch(x, y, kind, user = false) {
    const tx = Math.min(w - 18, Math.max(18, x));
    const ty = y > h * 0.62 ? h * (0.24 + Math.random() * 0.22) : Math.max(36, Math.min(y, h - 70));
    const startX = Math.min(w - 12, Math.max(12, tx + (Math.random() - 0.5) * 70));
    rockets.push({
      x: startX,
      y: h + 4,
      tx,
      ty,
      kind: kind || (user ? tapKind() : randomKind()),
      age: 0,
      user,
      palette: pick(PALETTES),
    });
    onLaunch({ user });
  }

  function tapKind() {
    const roll = Math.random();
    if (roll < 0.42) return "peony";
    if (roll < 0.7) return "chrys";
    if (roll < 0.86) return "ring";
    return "willow";
  }

  function randomKind() {
    const roll = Math.random();
    if (roll < 0.4) return "peony";
    if (roll < 0.62) return "chrys";
    if (roll < 0.78) return "willow";
    if (roll < 0.9) return "ring";
    return "heart";
  }

  function heartAt(x, y) {
    spawnHeart(x, y);
    onExplode({ kind: "heart" });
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
    return p.life > 0;
  }

  function stepRocket(r, dt) {
    r.age += dt;
    const dx = r.tx - r.x;
    const dy = r.ty - r.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < 14 || r.age > 2.5) return true;
    const speed = Math.min(980, 460 + dist * 0.35);
    r.x += (dx / dist) * speed * dt;
    r.y += (dy / dist) * speed * dt;
    if (sparks.length < maxSparks() && !quiet) {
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
    return false;
  }

  function update(dt, now) {
    pump(now);
    if (autoplay) {
      autoAcc += dt;
      if (autoAcc > 2.9) {
        autoAcc = 0;
        launch(w * (0.14 + Math.random() * 0.72), h * (0.16 + Math.random() * 0.26), randomKind(), false);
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
      if (p.glow) {
        fctx.fillStyle = `rgba(${p.color},${alpha * 0.16})`;
        fctx.beginPath();
        fctx.arc(p.x, p.y, p.r * 5, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.fillStyle = `rgba(${p.color},${alpha * flicker})`;
      fctx.beginPath();
      fctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      fctx.fill();
    }
    fctx.fillStyle = "rgba(255,248,236,0.95)";
    for (const r of rockets) {
      fctx.beginPath();
      fctx.arc(r.x, r.y, 2.1, 0, Math.PI * 2);
      fctx.fill();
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
