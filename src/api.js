const savedId = "ny-client-id";
const savedKey = "ny-letter-key";

export function clientId() {
  let id = localStorage.getItem(savedId);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(savedId, id);
  }
  return id;
}

export function savedLetterKey() {
  return localStorage.getItem(savedKey) || "";
}

export function rememberLetterKey(key) {
  if (key) localStorage.setItem(savedKey, key);
  else localStorage.removeItem(savedKey);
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
    const message = JSON.parse(event.data);
    if (message.type === "wish" && message.wish) onWish(message.wish);
    if (message.type === "hello" && Array.isArray(message.wishes)) {
      for (const wish of message.wishes) onWish(wish, true);
    }
  });
  return socket;
}

export function compressImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("这张图打不开"));
    };
    image.src = url;
  });
}
