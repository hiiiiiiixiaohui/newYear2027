import "./style.css";
import { createAudio } from "./audio.js";
import { celebrationLines, letter, names, newYear, whispers, wishes } from "./config.js";
import {
  absoluteUrl,
  clientId,
  compressImage,
  connectLive,
  createLetter,
  getLetter,
  rememberLetterKey,
  sendWish,
} from "./api.js";
import { createScene } from "./scene.js";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const target = new Date(newYear.targetISO).getTime();
const audio = createAudio();
const sky = document.querySelector("#sky");
const fx = document.querySelector("#fx");
const ink = document.querySelector("#ink");

const kicker = document.querySelector("#kicker");
const countdown = document.querySelector("#countdown");
const title = document.querySelector("#title");
const daysEl = document.querySelector("#days");
const hoursEl = document.querySelector("#hours");
const minutesEl = document.querySelector("#minutes");
const secondsEl = document.querySelector("#seconds");
const whisper = document.querySelector("#whisper");
const stat = document.querySelector("#stat");
const soundBtn = document.querySelector("#sound");
const letterSheet = document.querySelector("#letter");
const wishSheet = document.querySelector("#wish");
const rehearsal = document.querySelector("#rehearsal");
const rehNum = document.querySelector("#reh-num");
const rehKicker = document.querySelector("#reh-kicker");
const rehSky = document.querySelector("#reh-sky");
const rehBottom = document.querySelector("#reh-bottom");
const scene = createScene(sky, fx, ink, {
  onLaunch() {
    audio.launch();
  },
  onExplode({ kind }) {
    audio.burst(kind);
  },
  onBloom() {
    audio.afterBurst();
  },
});

scene.setQuiet(reduce);

const COUNT_KEY = "ny2027-lights";
const FOCUS_MS = 60_000;
const AFTERGLOW_MS = 12 * 60 * 60 * 1000;

let lights = readCount();
let whisperIndex = 0;
let clockMode = "count";
let showRunning = false;
let focused = false;
let celebrated = false;
let finaleTimer = 0;
let lastSecond = null;
let lastFocus = null;

function readCount() {
  try {
    return Number(localStorage.getItem(COUNT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function pad(n) {
  return String(n).padStart(2, "0");
}

const sheetIds = ["letter", "wish", "compose", "unlock"];
let sheetPopLock = false;

function syncViewport() {
  const vv = window.visualViewport;
  const width = vv ? vv.width : window.innerWidth;
  const height = vv ? vv.height : window.innerHeight;
  const top = vv ? vv.offsetTop : 0;
  const left = vv ? vv.offsetLeft : 0;
  const root = document.documentElement;
  root.style.setProperty("--app-h", `${Math.round(height)}px`);
  root.style.setProperty("--vv-w", `${Math.round(width)}px`);
  root.style.setProperty("--vv-top", `${Math.round(top)}px`);
  root.style.setProperty("--vv-left", `${Math.round(left)}px`);
  scene.resize();
}

function skyPoint(clientX, clientY) {
  const rect = fx.getBoundingClientRect();
  const width = rect.width || window.innerWidth;
  const height = rect.height || window.innerHeight;
  return {
    x: Math.min(width, Math.max(0, clientX - rect.left)),
    y: Math.min(height, Math.max(0, clientY - rect.top)),
  };
}

function skyRatio(xRatio, yRatio) {
  const rect = fx.getBoundingClientRect();
  return {
    x: (rect.width || window.innerWidth) * xRatio,
    y: (rect.height || window.innerHeight) * yRatio,
  };
}

function keepFieldVisible(field) {
  const scroller = field.closest?.(".card, .paper");
  if (!scroller) return;
  const fieldRect = field.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  const pad = 18;
  if (fieldRect.bottom > box.bottom - pad) scroller.scrollTop += fieldRect.bottom - (box.bottom - pad);
  else if (fieldRect.top < box.top + pad) scroller.scrollTop -= box.top + pad - fieldRect.top;
}

function gestureSlop() {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return coarse ? { hold: 30, tap: 64 } : { hold: 14, tap: 28 };
}

function normalizeKey(value) {
  const match = String(value || "").toLowerCase().match(/[a-f0-9]{32}/);
  return match ? match[0] : String(value || "").trim().toLowerCase();
}

function clipped(field, max) {
  const text = Array.from(field.value).slice(0, max).join("");
  if (text !== field.value) field.value = text;
  return text.trim();
}

function bindTextLimit(selector, max) {
  const field = document.querySelector(selector);
  let composing = false;
  const apply = () => {
    if (!composing) clipped(field, max);
  };
  field.addEventListener("compositionstart", () => {
    composing = true;
  });
  field.addEventListener("compositionend", () => {
    composing = false;
    apply();
  });
  field.addEventListener("input", apply);
  field.addEventListener("blur", () => {
    composing = false;
    apply();
  });
}

function blurInside(root) {
  const active = document.activeElement;
  if (active instanceof HTMLElement && root.contains(active)) active.blur();
}

function renderStat() {
  if (lights <= 0) return;
  stat.hidden = false;
  stat.textContent = `夜空为你亮了 ${lights} 次`;
}

function bump() {
  lights += 1;
  try {
    localStorage.setItem(COUNT_KEY, String(lights));
  } catch {
    /* ignore private mode */
  }
  renderStat();
}

function arrive() {
  if (clockMode === "arrived") return;
  clockMode = "arrived";
  kicker.textContent = "新年快乐";
  countdown.innerHTML = '<p class="arrived">这一秒，我们到了</p>';
  title.textContent = "2027，从有你开始";
  whisper.style.opacity = "1";
  whisper.textContent = "烟花会灭。我的喜欢不会。";
}

function renderClock() {
  const diff = target - Date.now();
  if (diff <= 0) {
    arrive();
    if (!celebrated && -diff < AFTERGLOW_MS) {
      celebrated = true;
      celebrate();
    } else if (!finaleTimer) {
      celebrated = true;
      if (focused) endFocus();
    }
    return;
  }
  if (clockMode === "count" && daysEl) {
    const total = Math.floor(diff / 1000);
    daysEl.textContent = String(Math.floor(total / 86400));
    hoursEl.textContent = pad(Math.floor((total % 86400) / 3600));
    minutesEl.textContent = pad(Math.floor((total % 3600) / 60));
    secondsEl.textContent = pad(total % 60);
  }
  if (diff <= FOCUS_MS) beginFocus(diff);
}

function scheduleClock() {
  renderClock();
  window.setTimeout(scheduleClock, 1000 - (Date.now() % 1000));
}

function rotateWhisper() {
  window.setInterval(() => {
    if (showRunning || clockMode === "arrived") return;
    const next = () => {
      whisperIndex = (whisperIndex + 1) % whispers.length;
      whisper.textContent = whispers[whisperIndex];
      whisper.style.opacity = "1";
    };
    if (reduce) {
      next();
      return;
    }
    whisper.style.opacity = "0";
    window.setTimeout(next, 380);
  }, 4800);
}

let currentLetter = null;
let draftImage = "";
let liveSocket = null;
let liveKey = "";
const seenWishes = new Set();

function activeNames() {
  const base = names();
  if (!currentLetter) return base;
  const me = (currentLetter.from || "").trim();
  const her = (currentLetter.to || "").trim();
  return {
    ...base,
    me,
    her,
    meText: me || base.meText,
    herText: her || base.herText,
    toLine: her ? `写给 ${her}` : base.toLine,
    fromLine: me || base.fromLine,
    endLine: me && her ? `${me} 与 ${her} · ${newYear.label}` : base.endLine,
  };
}

function renderLetter() {
  const who = activeNames();
  const body = document.querySelector("#letter-body");
  body.replaceChildren();
  const source = currentLetter
    ? currentLetter.body.split(/\n+/).map((line) => line.trim()).filter(Boolean)
    : [];
  for (const text of source) body.append(paragraph(text));
  document.querySelector("#letter-title").textContent = currentLetter?.title || letter.title;
  document.querySelector("#sign-to").textContent = who.toLine;
  document.querySelector("#sign-from").textContent = who.fromLine;
  document.querySelector("#sign-end").textContent = who.endLine;
}

function showLocks() {
  document.querySelector("#btn-lock").hidden = false;
  document.querySelector("#btn-unlock").hidden = false;
  document.querySelector("#btn-letter").hidden = true;
  document.querySelector("#btn-home").hidden = true;
}

function showLetterButton() {
  document.querySelector("#btn-lock").hidden = true;
  document.querySelector("#btn-unlock").hidden = true;
  document.querySelector("#btn-letter").hidden = false;
  document.querySelector("#btn-home").hidden = false;
}

function leaveLetter() {
  currentLetter = null;
  liveKey = "";
  if (liveSocket) {
    liveSocket.onclose = null;
    liveSocket.close();
    liveSocket = null;
  }
  scene.setPhoto("");
  if (!letterSheet.hidden) closeSheet(letterSheet);
  renderLetter();
  showLocks();
}

function applyLetter(data) {
  currentLetter = data;
  liveKey = data.key;
  renderLetter();
  scene.setPhoto(absoluteUrl(data.imageUrl));
  showLetterButton();
}

function showFormError(id, message) {
  const el = document.querySelector(id);
  el.hidden = !message;
  el.textContent = message || "";
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function openLetterWithKey(key, { silent = false } = {}) {
  const normalized = normalizeKey(key);
  if (!/^[a-f0-9]{32}$/.test(normalized)) {
    throw new Error("密钥不像是完整的");
  }
  const reading = document.querySelector("#reading");
  const started = performance.now();
  if (!silent) {
    reading.hidden = false;
    const bar = reading.querySelector(".reading-bar");
    bar.style.animation = "none";
    void bar.offsetWidth;
    bar.style.animation = "";
  }
  try {
    const data = await getLetter(normalized);
    if (!silent) await sleep(Math.max(0, 1400 - (performance.now() - started)));
    applyLetter(data);
    rememberLetterKey(normalized);
    connectRoom(normalized);
    for (const wish of data.wishes || []) receiveWish(wish, true);
    return data;
  } finally {
    reading.hidden = true;
  }
}

function paragraph(text, className) {
  const p = document.createElement("p");
  if (className) p.className = className;
  p.textContent = text;
  return p;
}

function renderWishes() {
  const wrap = document.querySelector("#wish-presets");
  for (const wish of wishes) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = wish;
    button.addEventListener("click", () => releaseWish(wish));
    wrap.append(button);
  }
}

function openSheet(sheet) {
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  sheet.hidden = false;
  try {
    if (history.state?.sheet !== sheet.id) history.pushState({ sheet: sheet.id }, "");
  } catch {
    /* some in-app browsers block history */
  }
  const target = sheet.querySelector("[data-initial-focus]") || sheet.querySelector("[role='dialog']");
  if (target instanceof HTMLElement) {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }
  if (target instanceof HTMLElement && target.matches("input, textarea")) keepFieldVisible(target);
}

function closeSheet(sheet, fromPop = false) {
  if (!sheet || sheet.hidden) return;
  blurInside(sheet);
  sheet.hidden = true;
  const back = lastFocus;
  lastFocus = null;
  if (back instanceof HTMLElement && back.isConnected && !sheet.contains(back)) {
    try {
      back.focus({ preventScroll: true });
    } catch {
      back.focus();
    }
  }
  if (!fromPop && history.state?.sheet === sheet.id) {
    sheetPopLock = true;
    try {
      history.back();
    } catch {
      sheetPopLock = false;
    }
  }
}

function releaseWish(text) {
  scene.addLantern(text);
  audio.burst("heart");
  closeSheet(wishSheet);
  whisper.style.opacity = "1";
  whisper.textContent = "上去了。看着它。";
  if (!liveKey) return;
  sendWish(liveKey, text).catch(() => {
    whisper.textContent = "这句话先留在你这边，房间暂时没连上。";
  });
}

function floatRemoteWish(text) {
  scene.addLantern(text);
}

function receiveWish(wish, history = false) {
  if (!wish?.id || seenWishes.has(wish.id)) return;
  seenWishes.add(wish.id);
  if (wish.clientId === clientId()) return;
  if (history) return;
  floatRemoteWish(wish.text);
}

let liveGeneration = 0;

function connectRoom(key) {
  const generation = ++liveGeneration;
  if (liveSocket) {
    liveSocket.onclose = null;
    liveSocket.close();
    liveSocket = null;
  }
  connectLive(key, receiveWish).then((socket) => {
    if (!socket || liveKey !== key || generation !== liveGeneration) {
      socket?.close();
      return;
    }
    liveSocket = socket;
    socket.onclose = () => {
      if (liveKey !== key) return;
      window.setTimeout(() => {
        if (liveKey === key) connectRoom(key);
      }, 2000);
    };
  });
}

function showBeat(text, phrase) {
  rehNum.hidden = false;
  rehNum.textContent = text;
  rehNum.classList.toggle("phrase", phrase || [...text].length > 2);
  rehNum.classList.remove("tick");
  void rehNum.offsetWidth;
  if (!reduce) rehNum.classList.add("tick");
}

function focusShots(sec) {
  const left = sec % 2 === 0;
  const edge = left ? 0.1 : 0.9;
  const far = left ? 0.9 : 0.1;
  if (reduce) {
    if (sec === 30 || sec === 10 || sec === 3) return [{ x: edge, y: 0.16, kind: "peony" }];
    return [];
  }
  if (sec > 20) {
    if (sec % 10 !== 0) return [];
    return [{ x: edge, y: 0.15, kind: "peony" }];
  }
  if (sec > 10) {
    if (sec % 4 !== 0) return [];
    return [{ x: edge, y: 0.16, kind: "ring" }];
  }
  const kind = sec % 2 === 0 ? "peony" : "ring";
  const shots = [{ x: edge, y: 0.13, kind }];
  if (sec <= 4) shots.push({ x: far, y: 0.2, kind: kind === "peony" ? "ring" : "peony" });
  return shots;
}

function beginFocus(diff) {
  const sec = Math.max(1, Math.ceil(diff / 1000));
  if (!focused) {
    focused = true;
    showRunning = true;
    lastSecond = null;
    for (const id of ["letter", "wish", "compose", "unlock"]) {
      const sheet = document.querySelector(`#${id}`);
      if (sheet && !sheet.hidden) closeSheet(sheet);
    }
    document.body.classList.add("is-show");
    rehearsal.hidden = false;
    rehearsal.classList.remove("is-finale", "is-rush");
    rehNum.hidden = false;
    rehSky.hidden = true;
    rehBottom.hidden = true;
    rehKicker.textContent = "就这一分钟";
    scene.setAutoplay(false);
  }
  if (sec === lastSecond) return;
  lastSecond = sec;
  rehKicker.textContent = sec <= 10 ? "最后十秒" : "就这一分钟";
  rehearsal.classList.toggle("is-rush", sec <= 10);
  showBeat(String(sec), false);
  if (sec <= 10 || sec % 10 === 0) audio.tick();
  for (const shot of focusShots(sec)) {
    const spot = skyRatio(shot.x, shot.y);
    scene.launch(spot.x, spot.y, shot.kind, false);
  }
}

function endFocus() {
  if (!focused) return;
  focused = false;
  showRunning = false;
  document.body.classList.remove("is-show");
  rehearsal.hidden = true;
  rehearsal.classList.remove("is-finale", "is-rush");
  rehNum.hidden = false;
  scene.clearQueue();
  scene.setAutoplay(!reduce);
}

function spawnBubbles(lines) {
  if (reduce) return;
  const layer = document.querySelector("#bubbles");
  for (const text of lines) {
    const bubble = document.createElement("span");
    bubble.className = "bubble";
    bubble.textContent = text;
    bubble.style.setProperty("--x", `${4 + Math.random() * 78}%`);
    bubble.style.setProperty("--bottom", `${4 + Math.random() * 36}%`);
    bubble.style.setProperty("--drift", `${Math.round((Math.random() - 0.5) * 120)}px`);
    bubble.style.setProperty("--dur", `${9 + Math.random() * 6}s`);
    bubble.style.setProperty("--delay", `${Math.random() * 7}s`);
    bubble.addEventListener("animationend", () => bubble.remove());
    layer.append(bubble);
  }
}

function showFinale(who) {
  focused = true;
  showRunning = true;
  document.body.classList.add("is-show");
  rehearsal.hidden = false;
  rehearsal.classList.add("is-finale");
  rehearsal.classList.remove("is-rush");
  rehNum.hidden = true;
  rehSky.hidden = false;
  rehBottom.hidden = false;
  rehKicker.textContent = "新年快乐";
  document.querySelector("#finale-her").textContent = who.herText;
  document.querySelector("#finale-me").textContent = who.meText;
  document.querySelector("#reh-sub").textContent = "这一秒，有你";
  document.querySelector("#reh-note").textContent = newYear.label;
}

function finishFinale() {
  finaleTimer = 0;
  if (focused) endFocus();
}

function celebrate() {
  const who = activeNames();
  const lines = [
    ...celebrationLines,
    ...wishes,
    who.her ? `${who.her}，新年快乐` : "这一秒，有你",
    who.me && who.her ? `${who.me} 与 ${who.her}` : "想和你一起",
  ];
  window.clearTimeout(finaleTimer);
  finaleTimer = window.setTimeout(finishFinale, 11_500);
  showFinale(who);
  scene.setAutoplay(false);
  scene.clearQueue();
  scene.finale();
  spawnBubbles(lines);
}

const presses = new Map();
const LONG_MS = 460;

function trackPress(id, x, y) {
  const press = { x, y, cx: x, cy: y, t: performance.now(), fired: false, timer: 0 };
  press.timer = window.setTimeout(() => {
    const current = presses.get(id);
    if (!current || current.fired) return;
    if (Math.hypot(current.cx - current.x, current.cy - current.y) > gestureSlop().hold) return;
    current.fired = true;
    const point = skyPoint(current.cx, current.cy);
    scene.heartAt(point.x, point.y);
    bump();
  }, LONG_MS);
  presses.set(id, press);
}

function movePress(id, x, y) {
  const press = presses.get(id);
  if (!press) return;
  press.cx = x;
  press.cy = y;
  if (Math.hypot(x - press.x, y - press.y) > gestureSlop().hold) window.clearTimeout(press.timer);
}

function releasePress(id, x, y, cancelled) {
  const press = presses.get(id);
  if (!press) return;
  presses.delete(id);
  window.clearTimeout(press.timer);
  if (press.fired) return;
  const clientX = x ?? press.cx;
  const clientY = y ?? press.cy;
  const moved = Math.hypot(clientX - press.x, clientY - press.y);
  const slop = gestureSlop();
  if (moved > slop.tap) return;
  if (cancelled && moved > slop.hold) return;
  const point = skyPoint(clientX, clientY);
  if (performance.now() - press.t >= LONG_MS && moved <= slop.hold) scene.heartAt(point.x, point.y);
  else scene.launch(point.x, point.y, null, true);
  bump();
}

function bindSky() {
  if (window.PointerEvent) {
    fx.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (event.cancelable) event.preventDefault();
      trackPress(event.pointerId, event.clientX, event.clientY);
      try {
        fx.setPointerCapture(event.pointerId);
      } catch {
        /* older in-app browsers throw here */
      }
    });
    fx.addEventListener("pointermove", (event) => movePress(event.pointerId, event.clientX, event.clientY));
    fx.addEventListener("pointerup", (event) => releasePress(event.pointerId, event.clientX, event.clientY, false));
    fx.addEventListener("pointercancel", (event) => releasePress(event.pointerId, event.clientX, event.clientY, true));
    window.addEventListener("pointerup", (event) => {
      if (presses.has(event.pointerId)) releasePress(event.pointerId, event.clientX, event.clientY, false);
    });
    window.addEventListener("pointercancel", (event) => {
      if (presses.has(event.pointerId)) releasePress(event.pointerId, event.clientX, event.clientY, true);
    });
  } else {
    fx.addEventListener("touchstart", (event) => {
      if (event.cancelable) event.preventDefault();
      for (const touch of event.changedTouches) trackPress(touch.identifier, touch.clientX, touch.clientY);
    }, { passive: false });
    fx.addEventListener("touchmove", (event) => {
      for (const touch of event.changedTouches) movePress(touch.identifier, touch.clientX, touch.clientY);
    }, { passive: true });
    fx.addEventListener("touchend", (event) => {
      if (event.cancelable) event.preventDefault();
      for (const touch of event.changedTouches) releasePress(touch.identifier, touch.clientX, touch.clientY, false);
    }, { passive: false });
    fx.addEventListener("touchcancel", (event) => {
      for (const touch of event.changedTouches) releasePress(touch.identifier, touch.clientX, touch.clientY, true);
    });
    fx.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      trackPress("mouse", event.clientX, event.clientY);
    });
    window.addEventListener("mouseup", (event) => {
      if (presses.has("mouse")) releasePress("mouse", event.clientX, event.clientY, false);
    });
  }
  fx.addEventListener("contextmenu", (event) => event.preventDefault());
  fx.addEventListener("selectstart", (event) => event.preventDefault());
  fx.addEventListener("dragstart", (event) => event.preventDefault());
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) {
    fx.addEventListener(name, (event) => event.preventDefault());
  }
}

document.querySelector("#btn-heart").addEventListener("click", () => {
  scene.heartAt();
  bump();
});

document.querySelector("#btn-letter").addEventListener("click", () => {
  if (!currentLetter) return;
  openSheet(letterSheet);
});
document.querySelector("#btn-wish").addEventListener("click", () => {
  openSheet(wishSheet);
});

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => {
    closeSheet(document.querySelector(`#${button.dataset.close}`));
  });
}

for (const id of sheetIds) {
  const sheet = document.querySelector(`#${id}`);
  let armed = false;
  const arm = (event) => {
    armed = event.target === sheet;
  };
  sheet.addEventListener("pointerdown", arm);
  sheet.addEventListener("mousedown", arm);
  sheet.addEventListener("touchstart", arm, { passive: true });
  sheet.addEventListener("click", (event) => {
    if (event.target === sheet && armed) closeSheet(sheet);
    armed = false;
  });
}

document.querySelector("#wish-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector("#wish-input");
  blurInside(event.currentTarget);
  const text = clipped(input, 24);
  if (!text) return;
  releaseWish(text);
  input.value = "";
});

{
  let lastUnlock = 0;
  let soundPressed = false;
  const recentUnlock = () => lastUnlock && performance.now() - lastUnlock < 700;
  const paintSound = (on) => {
    soundBtn.setAttribute("aria-pressed", String(on));
    soundBtn.setAttribute("aria-label", on ? "关闭声音" : "打开声音");
  };
  const unlockSound = () => {
    lastUnlock = performance.now();
    paintSound(audio.toggle());
  };
  soundBtn.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    soundPressed = true;
  });
  soundBtn.addEventListener("pointerup", (event) => {
    if (!soundPressed) return;
    soundPressed = false;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (recentUnlock()) {
      audio.resume();
      return;
    }
    unlockSound();
  });
  soundBtn.addEventListener("touchend", () => {
    if (recentUnlock()) {
      audio.resume();
      return;
    }
    unlockSound();
  });
  soundBtn.addEventListener("click", () => {
    if (recentUnlock()) {
      audio.resume();
      return;
    }
    unlockSound();
  });
  window.addEventListener("pointerup", (event) => {
    if (soundBtn.contains(event.target)) return;
    soundPressed = false;
  });
  window.addEventListener("pointercancel", () => {
    soundPressed = false;
  });
}

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    for (const id of ["unlock", "compose", "wish", "letter"]) {
      const sheet = document.querySelector(`#${id}`);
      if (sheet && !sheet.hidden) {
        closeSheet(sheet);
        return;
      }
    }
    return;
  }
  if (event.key !== " " || event.repeat) return;
  if (event.target.closest("input, textarea, select, button, [role='dialog']")) return;
  event.preventDefault();
  const point = skyRatio(0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.25);
  scene.launch(point.x, point.y, null, true);
  bump();
});

function restoreLive() {
  if (!liveKey) return;
  const state = liveSocket?.readyState;
  if (state !== WebSocket.OPEN && state !== WebSocket.CONNECTING) connectRoom(liveKey);
}

function bindViewport() {
  const onResize = () => {
    syncViewport();
    const field = document.activeElement;
    if (field instanceof HTMLElement && field.matches("input, textarea")) keepFieldVisible(field);
  };
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", () => {
    onResize();
    window.setTimeout(onResize, 60);
    window.setTimeout(onResize, 320);
  });
  window.addEventListener("pageshow", () => {
    syncViewport();
    restoreLive();
  });
  const portrait = window.matchMedia("(orientation: portrait)");
  if (portrait.addEventListener) {
    portrait.addEventListener("change", () => {
      onResize();
      window.setTimeout(onResize, 280);
    });
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", onResize);
    window.visualViewport.addEventListener("scroll", syncViewport);
  }
}

function resetComposeForm() {
  draftImage = "";
  document.querySelector("#compose-form").reset();
  const preview = document.querySelector("#compose-preview");
  preview.removeAttribute("src");
  preview.classList.remove("is-on");
  showFormError("#compose-error", "");
  document.querySelector("#copy-key").textContent = "复制密钥";
}

document.querySelector("#btn-lock").addEventListener("click", () => {
  document.querySelector("#compose-done").hidden = true;
  document.querySelector("#compose-form").hidden = false;
  showFormError("#compose-error", "");
  openSheet(document.querySelector("#compose"));
});

document.querySelector("#btn-unlock").addEventListener("click", () => {
  showFormError("#unlock-error", "");
  document.querySelector("#unlock-key").value = "";
  openSheet(document.querySelector("#unlock"));
});

document.querySelector("#btn-home").addEventListener("click", leaveLetter);

document.querySelector("#compose-image").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const preview = document.querySelector("#compose-preview");
  try {
    const next = await compressImage(file);
    draftImage = next;
    preview.src = next;
    preview.classList.add("is-on");
    showFormError("#compose-error", "");
  } catch (error) {
    showFormError("#compose-error", error.message);
  }
});

document.querySelector("#compose-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  blurInside(event.currentTarget);
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  showFormError("#compose-error", "");
  try {
    const data = await createLetter({
      title: clipped(document.querySelector("#compose-heading"), 40),
      body: clipped(document.querySelector("#compose-body"), 4000),
      from: clipped(document.querySelector("#compose-from"), 20),
      to: clipped(document.querySelector("#compose-to"), 20),
      image: draftImage,
    });
    applyLetter(data);
    rememberLetterKey(data.key);
    connectRoom(data.key);
    document.querySelector("#compose-key").textContent = data.key;
    resetComposeForm();
    document.querySelector("#compose-form").hidden = true;
    document.querySelector("#compose-done").hidden = false;
  } catch (error) {
    showFormError("#compose-error", error.message || "没有保存成功");
  } finally {
    button.disabled = false;
  }
});

async function copyText(text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through */
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.left = "0";
  area.style.fontSize = "16px";
  area.style.opacity = "0";
  document.body.append(area);
  const selection = document.getSelection();
  const saved = [];
  if (selection) {
    for (let i = 0; i < selection.rangeCount; i += 1) saved.push(selection.getRangeAt(i));
    selection.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(area);
    selection.addRange(range);
  }
  area.setSelectionRange(0, area.value.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  if (selection) {
    selection.removeAllRanges();
    for (const old of saved) selection.addRange(old);
  }
  area.remove();
  return ok;
}

document.querySelector("#copy-key").addEventListener("click", async () => {
  const keyEl = document.querySelector("#compose-key");
  const key = keyEl.textContent.trim();
  const button = document.querySelector("#copy-key");
  if (!key) return;
  if (await copyText(key)) {
    button.textContent = "已复制";
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(keyEl);
  const selection = document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  button.textContent = "请长按密钥复制";
});

document.querySelector("#unlock-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  blurInside(event.currentTarget);
  showFormError("#unlock-error", "");
  const input = document.querySelector("#unlock-key");
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    await openLetterWithKey(input.value);
    input.value = "";
    closeSheet(document.querySelector("#unlock"));
  } catch (error) {
    showFormError("#unlock-error", error.message || "没有打开");
  } finally {
    button.disabled = false;
  }
});

window.addEventListener("popstate", () => {
  if (sheetPopLock) {
    sheetPopLock = false;
    return;
  }
  for (const id of sheetIds) {
    const sheet = document.querySelector(`#${id}`);
    if (sheet && !sheet.hidden) closeSheet(sheet, true);
  }
});

document.addEventListener("pointerdown", () => audio.resume(), { passive: true });
document.addEventListener("touchstart", () => audio.resume(), { passive: true });
document.addEventListener("touchmove", (event) => {
  if (event.target !== fx) return;
  if (event.cancelable) event.preventDefault();
}, { passive: false });
document.addEventListener("focusin", (event) => {
  if (!(event.target instanceof HTMLElement) || !event.target.matches("input, textarea")) return;
  window.setTimeout(() => keepFieldVisible(event.target), 60);
  window.setTimeout(() => keepFieldVisible(event.target), 320);
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) restoreLive();
});

for (const [selector, max] of [
  ["#compose-heading", 40],
  ["#compose-to", 20],
  ["#compose-from", 20],
  ["#compose-body", 4000],
  ["#wish-input", 24],
]) bindTextLimit(selector, max);

bindSky();
bindViewport();
showLocks();
renderLetter();
renderWishes();
renderStat();
syncViewport();
scheduleClock();
rotateWhisper();
