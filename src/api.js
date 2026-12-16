const savedId = "ny-client-id";
const savedKey = "ny-letter-key";
let memoryId = "";

function randomId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {
      /* http on a phone is not a secure context */
    }
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readStorage(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeStorage(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

export function clientId() {
  const saved = readStorage(savedId);
  if (saved) return saved;
  if (!memoryId) memoryId = randomId();
  writeStorage(savedId, memoryId);
  return memoryId;
}

export function savedLetterKey() {
  return readStorage(savedKey);
}

export function rememberLetterKey(key) {
  writeStorage(savedKey, key || "");
}

export function hueFromId(id) {
  let n = 0;
  for (const char of id) n = (n * 33 + char.charCodeAt(0)) >>> 0;
  return n % 360;
}

export function absoluteUrl(path) {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  return `${apiOrigin()}${path}`;
}

let configuredOrigin = "";
let configReady = null;

function loadConfig() {
  if (!configReady) {
    configReady = fetch(`${import.meta.env.BASE_URL}config.json`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : {}))
      .then((data) => {
        configuredOrigin = String(data.api || "").replace(/\/$/, "");
      })
      .catch(() => {
        configuredOrigin = "";
      });
  }
  return configReady;
}

function apiOrigin() {
  if (configuredOrigin) return configuredOrigin;
  const local = location.hostname === "127.0.0.1" || location.hostname === "localhost";
  if (local && (location.port === "5173" || location.port === "4173")) {
    return "http://127.0.0.1:8080";
  }
  return "";
}

async function request(path, options) {
  await loadConfig();
  const response = await fetch(`${apiOrigin()}${path}`, {
    headers: { "content-type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "没有连上");
  return data;
}

export function createLetter(payload) {
  return request("/api/letters", { method: "POST", body: JSON.stringify(payload) });
}

export function getLetter(key) {
  return request(`/api/letters/${key}`);
}

export function sendWish(key, text) {
  return request(`/api/letters/${key}/wishes`, {
    method: "POST",
    body: JSON.stringify({ text, clientId: clientId() }),
  });
}

export async function connectLive(key, onWish) {
  await loadConfig();
  const origin = apiOrigin();
  if (!origin) return null;
  const socket = new WebSocket(
    origin
      ? `${origin.replace(/^http/, "ws")}/api/live?key=${key}`
      : `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/live?key=${key}`,
  );
  socket.addEventListener("message", (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (message.type === "wish" && message.wish) onWish(message.wish);
    if (message.type === "hello" && Array.isArray(message.wishes)) {
      for (const wish of message.wishes) onWish(wish, true);
    }
  });
  return socket;
}

function drawCompressed(source) {
  const width = source.width || source.naturalWidth || 0;
  const height = source.height || source.naturalHeight || 0;
  if (!width || !height) throw new Error("这张图打不开");
  const scale = Math.min(1, 1600 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { alpha: false }) || canvas.getContext("2d");
  if (!context) throw new Error("这张图打不开");
  context.fillStyle = "#000";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (typeof source.close === "function") source.close();
  const data = canvas.toDataURL("image/jpeg", 0.82);
  canvas.width = 0;
  canvas.height = 0;
  return data;
}

function decodeWithImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("这张图打不开"));
    };
    image.src = url;
  });
}

async function decodeImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      try {
        return await createImageBitmap(file);
      } catch {
        /* Image element understands more formats on older phones */
      }
    }
  }
  return decodeWithImage(file);
}

export async function compressImage(file) {
  if (!file) throw new Error("请选择一张图片");
  if (file.size > 20 * 1024 * 1024) throw new Error("这张图太大了，换一张小一些的");
  if (file.type && !file.type.startsWith("image/")) throw new Error("请选择一张图片");
  try {
    return drawCompressed(await decodeImage(file));
  } catch (error) {
    if (error instanceof Error && error.message) throw error;
    throw new Error("这张图打不开");
  }
}
