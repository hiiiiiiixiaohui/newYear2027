import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8787);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const KEY_RE = /^[a-f0-9]{32}$/;
const rooms = new Map();

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET,POST,OPTIONS",
  });
  res.end(data);
}

function readJson(req, limit = 2_500_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too-large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("bad-json"));
      }
    });
    req.on("error", reject);
  });
}

function letterDir(key) {
  return path.join(ROOT, key);
}

async function readLetter(key) {
  try {
    const raw = await readFile(path.join(letterDir(key), "letter.json"), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function readWishes(key) {
  try {
    const raw = await readFile(path.join(letterDir(key), "wishes.json"), "utf8");
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function broadcast(key, message, except) {
  const room = rooms.get(key);
  if (!room) return;
  const data = JSON.stringify(message);
  for (const socket of room) {
    if (socket !== except && socket.readyState === 1) socket.send(data);
  }
}

function publicLetter(key, letter, wishes) {
  return {
    key,
    title: letter.title,
    body: letter.body,
    from: letter.from,
    to: letter.to,
    imageUrl: letter.hasImage ? `/api/media/${key}` : "",
    wishes: wishes.slice(-20),
  };
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    });
    res.end();
    return;
  }

  const url = new URL(req.url || "/", "http://127.0.0.1");
  try {
    if (req.method === "GET" && url.pathname === "/api/health") {
      json(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/letters") {
      const body = await readJson(req);
      const title = String(body.title || "在零点之前").trim().slice(0, 40);
      const text = String(body.body || "").trim().slice(0, 4000);
      const from = String(body.from || "").trim().slice(0, 20);
      const to = String(body.to || "").trim().slice(0, 20);
      if (!text) {
        json(res, 400, { error: "信里还没有字" });
        return;
      }
      const key = randomBytes(16).toString("hex");
      const dir = letterDir(key);
      await mkdir(dir, { recursive: true });
      let hasImage = false;
      if (typeof body.image === "string" && body.image.startsWith("data:image/")) {
        const match = body.image.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
        if (!match) {
          json(res, 400, { error: "图片读不出来" });
          return;
        }
        const bytes = Buffer.from(match[1], "base64");
        if (bytes.length > 1_400_000) {
          json(res, 400, { error: "图片太大了" });
          return;
        }
        await writeFile(path.join(dir, "bg.jpg"), bytes);
        hasImage = true;
      }
      const letter = { title, body: text, from, to, hasImage, createdAt: new Date().toISOString() };
      await writeFile(path.join(dir, "letter.json"), JSON.stringify(letter));
      await writeFile(path.join(dir, "wishes.json"), "[]");
      json(res, 201, publicLetter(key, letter, []));
      return;
    }

    const media = url.pathname.match(/^\/api\/media\/([a-f0-9]{32})$/);
    if (req.method === "GET" && media) {
      const file = path.join(letterDir(media[1]), "bg.jpg");
      try {
        const bytes = await readFile(file);
        res.writeHead(200, {
          "content-type": "image/jpeg",
          "cache-control": "public, max-age=86400",
          "access-control-allow-origin": "*",
        });
        res.end(bytes);
      } catch {
        json(res, 404, { error: "没有这张图" });
      }
      return;
    }

    const letterPath = url.pathname.match(/^\/api\/letters\/([a-f0-9]{32})$/);
    if (req.method === "GET" && letterPath) {
      const key = letterPath[1];
      const letter = await readLetter(key);
      if (!letter) {
        json(res, 404, { error: "这把密钥没有对应的信" });
        return;
      }
      json(res, 200, publicLetter(key, letter, await readWishes(key)));
      return;
    }

    const wishPath = url.pathname.match(/^\/api\/letters\/([a-f0-9]{32})\/wishes$/);
    if (req.method === "POST" && wishPath) {
      const key = wishPath[1];
      if (!(await readLetter(key))) {
        json(res, 404, { error: "这把密钥没有对应的信" });
        return;
      }
      const body = await readJson(req, 20_000);
      const text = String(body.text || "").trim().slice(0, 24);
      const clientId = String(body.clientId || "").trim().slice(0, 80);
      if (!text || !clientId) {
        json(res, 400, { error: "愿望是空的" });
        return;
      }
      const wish = { id: randomBytes(8).toString("hex"), clientId, text, at: Date.now() };
      const wishes = await readWishes(key);
      wishes.push(wish);
      await writeFile(path.join(letterDir(key), "wishes.json"), JSON.stringify(wishes.slice(-80)));
      broadcast(key, { type: "wish", wish });
      json(res, 201, wish);
      return;
    }

    json(res, 404, { error: "没有这个地址" });
  } catch (error) {
    const status = error.message === "too-large" ? 413 : 500;
    json(res, status, { error: status === 413 ? "内容太大了" : "没有保存成功" });
  }
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname !== "/api/live") {
    socket.destroy();
    return;
  }
  const key = url.searchParams.get("key") || "";
  if (!KEY_RE.test(key)) {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, key);
  });
});

wss.on("connection", async (ws, key) => {
  const letter = await readLetter(key);
  if (!letter) {
    ws.close();
    return;
  }
  if (!rooms.has(key)) rooms.set(key, new Set());
  rooms.get(key).add(ws);
  const wishes = await readWishes(key);
  ws.send(JSON.stringify({ type: "hello", wishes: wishes.slice(-20) }));
  ws.on("close", () => {
    rooms.get(key)?.delete(ws);
    if (rooms.get(key)?.size === 0) rooms.delete(key);
  });
});

await mkdir(ROOT, { recursive: true });
const HOST = process.env.HOST || "0.0.0.0";
server.listen(PORT, HOST, () => {
  console.log(`letter server http://${HOST}:${PORT}`);
});
