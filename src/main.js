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
  savedLetterKey,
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

function setViewport() {
  const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty("--app-h", `${height}px`);
  const keyboard = window.visualViewport
    ? Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop)
    : 0;
  for (const sheet of document.querySelectorAll(".sheet")) {
    sheet.style.paddingBottom = `${Math.max(12, keyboard)}px`;
  }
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
    if (focused) endFocus();
    arrive();
    if (!celebrated && -diff < AFTERGLOW_MS) {
      celebrated = true;
      celebrate();
    } else {
      celebrated = true;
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
  const normalized = key.trim().toLowerCase();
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
  lastFocus = document.activeElement;
  sheet.hidden = false;
  sheet.querySelector("button, input")?.focus();
}

function closeSheet(sheet) {
  sheet.hidden = true;
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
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
    rehearsal.classList.remove("is-finale");
    rehSky.hidden = true;
    rehBottom.hidden = true;
    rehKicker.textContent = "就这一分钟";
    scene.setAutoplay(false);
  }
  if (sec === lastSecond) return;
  lastSecond = sec;
  showBeat(String(sec), false);
  if (sec <= 10 || sec % 10 === 0) audio.tick();
  if (sec % 5 === 0) {
    const x = sec % 10 === 0 ? window.innerWidth * 0.18 : window.innerWidth * 0.82;
    scene.launch(x, window.innerHeight * 0.3, sec % 10 === 0 ? "chrys" : "peony", false);
  }
}

function endFocus() {
  if (!focused) return;
  focused = false;
  showRunning = false;
  document.body.classList.remove("is-show");
  rehearsal.hidden = true;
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

function celebrate() {
  const who = activeNames();
  const lines = [
    ...celebrationLines,
    ...wishes,
    who.her ? `${who.her}，新年快乐` : "这一秒，有你",
    who.me && who.her ? `${who.me} 与 ${who.her}` : "想和你一起",
  ];
  scene.heartAt(window.innerWidth / 2, window.innerHeight * 0.34);
  scene.barrage();
  spawnBubbles(lines);
  window.setTimeout(() => scene.barrage(), 1800);
}

let pressing = null;

fx.addEventListener("pointerdown", (event) => {
  if (showRunning && event.target !== fx) return;
  pressing = { t: performance.now() };
  fx.setPointerCapture(event.pointerId);
});

fx.addEventListener("pointerup", (event) => {
  if (!pressing) return;
  const held = performance.now() - pressing.t;
  pressing = null;
  if (held > 460) scene.heartAt(event.clientX, event.clientY);
  else scene.launch(event.clientX, event.clientY, null, true);
  bump();
});

fx.addEventListener("pointercancel", () => {
  pressing = null;
});

document.querySelector("#btn-heart").addEventListener("click", () => {
  scene.heartAt(window.innerWidth / 2, window.innerHeight * 0.24);
  bump();
});

document.querySelector("#btn-letter").addEventListener("click", () => {
  if (!currentLetter) return;
  openSheet(letterSheet);
});
document.querySelector("#btn-wish").addEventListener("click", () => {
  openSheet(wishSheet);
  document.querySelector("#wish-input").focus();
});

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => {
    closeSheet(document.querySelector(`#${button.dataset.close}`));
  });
}

for (const sheet of [letterSheet, wishSheet, document.querySelector("#compose"), document.querySelector("#unlock")]) {
  sheet.addEventListener("click", (event) => {
    if (event.target === sheet) closeSheet(sheet);
  });
}

document.querySelector("#wish-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector("#wish-input");
  const text = input.value.trim();
  if (!text) return;
  releaseWish(text);
  input.value = "";
});

soundBtn.addEventListener("click", () => {
  const on = audio.toggle();
  soundBtn.setAttribute("aria-pressed", String(on));
  soundBtn.setAttribute("aria-label", on ? "关闭声音" : "打开声音");
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!letterSheet.hidden) closeSheet(letterSheet);
    else if (!wishSheet.hidden) closeSheet(wishSheet);
    else if (!document.querySelector("#compose").hidden) closeSheet(document.querySelector("#compose"));
    else if (!document.querySelector("#unlock").hidden) closeSheet(document.querySelector("#unlock"));
    return;
  }
  if (event.key !== " " || event.repeat) return;
  if (event.target.closest("input, textarea, button")) return;
  event.preventDefault();
  scene.launch(window.innerWidth * (0.2 + Math.random() * 0.6), window.innerHeight * (0.2 + Math.random() * 0.25), null, true);
  bump();
});

window.addEventListener("resize", () => {
  setViewport();
  scene.resize();
});
window.visualViewport?.addEventListener("resize", setViewport);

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
  const input = document.querySelector("#unlock-key");
  input.value = savedLetterKey();
  openSheet(document.querySelector("#unlock"));
  input.focus();
  input.select();
});

document.querySelector("#btn-home").addEventListener("click", leaveLetter);

document.querySelector("#compose-image").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  const preview = document.querySelector("#compose-preview");
  draftImage = "";
  preview.classList.remove("is-on");
  if (!file) return;
  try {
    draftImage = await compressImage(file);
    preview.src = draftImage;
    preview.classList.add("is-on");
    showFormError("#compose-error", "");
  } catch (error) {
    showFormError("#compose-error", error.message);
  }
});

document.querySelector("#compose-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  showFormError("#compose-error", "");
  try {
    const data = await createLetter({
      title: document.querySelector("#compose-heading").value,
      body: document.querySelector("#compose-body").value,
      from: document.querySelector("#compose-from").value,
      to: document.querySelector("#compose-to").value,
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

document.querySelector("#copy-key").addEventListener("click", async () => {
  const key = document.querySelector("#compose-key").textContent;
  const button = document.querySelector("#copy-key");
  try {
    await navigator.clipboard.writeText(key);
    button.textContent = "已复制";
  } catch {
    button.textContent = "请手动复制";
  }
});

document.querySelector("#unlock-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showFormError("#unlock-error", "");
  const key = document.querySelector("#unlock-key").value;
  const sheet = document.querySelector("#unlock");
  closeSheet(sheet);
  try {
    await openLetterWithKey(key);
  } catch (error) {
    sheet.hidden = false;
    showFormError("#unlock-error", error.message || "没有打开");
  }
});

showLocks();
renderLetter();
renderWishes();
renderStat();
setViewport();
scheduleClock();
rotateWhisper();
