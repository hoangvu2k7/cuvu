import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server.mjs";

async function withServer(provider, run) {
  const server = createAppServer({ provider });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run("http://127.0.0.1:" + address.port);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("health endpoint and static application are served with security headers", async () => {
  const provider = {
    listVoices: async () => ({ configured: false, languages: [], voices: [] }),
    synthesize: async () => Buffer.from("mp3")
  };
  await withServer(provider, async (baseUrl) => {
    const health = await fetch(baseUrl + "/api/health");
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { ok: true });

    const page = await fetch(baseUrl + "/");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.match(await page.text(), /Lời Thanh/);
  });
});

test("voice route filters the catalog for a selected language", async () => {
  const provider = {
    listVoices: async () => ({
      configured: true,
      languages: [{ code: "vi-VN", name: "Tiếng Việt" }, { code: "en-US", name: "Tiếng Anh" }],
      voices: [
        { name: "vi-VN-Standard-A", languageCodes: ["vi-VN"], gender: "FEMALE" },
        { name: "en-US-Standard-C", languageCodes: ["en-US"], gender: "FEMALE" }
      ]
    }),
    synthesize: async () => Buffer.from("mp3")
  };
  await withServer(provider, async (baseUrl) => {
    const response = await fetch(baseUrl + "/api/voices?language=vi-VN");
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.voices.length, 1);
    assert.equal(body.voices[0].name, "vi-VN-Standard-A");
  });
});

test("synthesis route serves downloadable MP3 bytes", async () => {
  const expected = Buffer.from([0, 1, 2, 3, 4]);
  let receivedRequest;
  const provider = {
    listVoices: async () => ({ configured: true, languages: [], voices: [] }),
    synthesize: async (payload) => {
      receivedRequest = payload;
      return expected;
    }
  };
  await withServer(provider, async (baseUrl) => {
    const response = await fetch(baseUrl + "/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Xin chào", languageCode: "vi-VN", voiceName: "vi-VN-Standard-A", speakingRate: 1 })
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "audio/mpeg");
    assert.match(response.headers.get("content-disposition"), /attachment; filename="loi-thanh\.mp3"/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
    assert.equal(receivedRequest.text, "Xin chào");
  });
});

test("synthesis errors return JSON without leaking server details", async () => {
  const provider = {
    listVoices: async () => ({ configured: false, languages: [], voices: [] }),
    synthesize: async () => { throw new Error("private provider detail"); }
  };
  await withServer(provider, async (baseUrl) => {
    const response = await fetch(baseUrl + "/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Xin chào" })
    });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: "Đã xảy ra lỗi máy chủ. Vui lòng thử lại." });
  });
});
