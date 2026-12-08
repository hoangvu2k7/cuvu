import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGoogleProvider, InputError, ProviderError } from "./provider.mjs";

const ROOT_DIR = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PUBLIC_DIR = resolve(ROOT_DIR, "public");
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};
const MAX_BODY_BYTES = 256 * 1024;

function loadDotEnv() {
  let content;
  try {
    content = readFileSync(resolve(ROOT_DIR, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (/^[A-Z][A-Z0-9_]*$/.test(key) && process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();

function securityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
  };
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    ...securityHeaders(),
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) throw new InputError("Yêu cầu quá lớn.", 413);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new InputError("Nội dung yêu cầu không phải JSON hợp lệ.");
  }
}

async function serveStatic(pathname, response) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  const relative = (decoded === "/" ? "/index.html" : decoded).replace(/^[/\\]+/, "");
  const target = resolve(PUBLIC_DIR, relative);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + sep)) return false;

  let content;
  try {
    content = await readFile(target);
  } catch {
    return false;
  }
  response.writeHead(200, {
    ...securityHeaders(),
    "Content-Type": MIME_TYPES[extname(target)] || "application/octet-stream",
    "Cache-Control": target.endsWith(".html") ? "no-cache" : "public, max-age=300"
  });
  response.end(content);
  return true;
}

export function createAppServer({ provider = createGoogleProvider({ apiKey: process.env.GOOGLE_TTS_API_KEY || "" }) } = {}) {
  return createServer(async (request, response) => {
    const requestUrl = new URL(request.url || "/", "http://localhost");
    try {
      if (request.method === "GET" && requestUrl.pathname === "/api/health") {
        return sendJson(response, 200, { ok: true });
      }

      if (request.method === "GET" && requestUrl.pathname === "/api/voices") {
        const catalog = await provider.listVoices();
        const language = requestUrl.searchParams.get("language");
        const voices = language
          ? catalog.voices.filter((voice) => voice.languageCodes.includes(language))
          : catalog.voices;
        return sendJson(response, 200, {
          configured: catalog.configured,
          languages: catalog.languages,
          voices
        });
      }

      if (request.method === "POST" && requestUrl.pathname === "/api/tts") {
        const payload = await readJson(request);
        const audio = await provider.synthesize(payload);
        response.writeHead(200, {
          ...securityHeaders(),
          "Content-Type": "audio/mpeg",
          "Content-Length": audio.length,
          "Content-Disposition": 'attachment; filename="loi-thanh.mp3"',
          "Cache-Control": "no-store"
        });
        return response.end(audio);
      }

      if (request.method === "GET" && !requestUrl.pathname.startsWith("/api/")) {
        if (await serveStatic(requestUrl.pathname, response)) return;
      }
      return sendJson(response, 404, { error: "Không tìm thấy đường dẫn." });
    } catch (error) {
      const status = error instanceof InputError || error instanceof ProviderError ? error.status : 500;
      const message = error instanceof InputError || error instanceof ProviderError
        ? error.message
        : "Đã xảy ra lỗi máy chủ. Vui lòng thử lại.";
      return sendJson(response, status, { error: message });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || "0.0.0.0";
  const server = createAppServer();
  server.listen(port, host, () => {
    process.stdout.write("Lời Thanh đang lắng nghe tại http://" + host + ":" + port + "\n");
    if (!process.env.GOOGLE_TTS_API_KEY) {
      process.stdout.write("Chưa có GOOGLE_TTS_API_KEY; xem README.md để cấu hình tạo audio.\n");
    }
  });
}
