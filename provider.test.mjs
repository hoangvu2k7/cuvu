import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleProvider, InputError, MAX_TEXT_LENGTH, validateSynthesisRequest } from "../src/provider.mjs";

const voiceFixture = {
  voices: [
    { name: "vi-VN-Standard-A", languageCodes: ["vi-VN"], ssmlGender: "FEMALE", naturalSampleRateHertz: 24000 },
    { name: "vi-VN-Standard-B", languageCodes: ["vi-VN"], ssmlGender: "MALE", naturalSampleRateHertz: 24000 },
    { name: "en-US-Standard-C", languageCodes: ["en-US"], ssmlGender: "FEMALE", naturalSampleRateHertz: 24000 }
  ]
};

test("validation trims text and applies default speaking rate", () => {
  assert.deepEqual(validateSynthesisRequest({
    text: "  Xin chào  ",
    languageCode: "vi-VN",
    voiceName: "vi-VN-Standard-A"
  }), {
    text: "Xin chào",
    languageCode: "vi-VN",
    voiceName: "vi-VN-Standard-A",
    speakingRate: 1
  });
});

test("validation rejects empty and overlong text", () => {
  assert.throws(() => validateSynthesisRequest({ text: " ", languageCode: "vi-VN", voiceName: "vi-VN-Standard-A" }), InputError);
  assert.throws(() => validateSynthesisRequest({
    text: "a".repeat(MAX_TEXT_LENGTH + 1),
    languageCode: "vi-VN",
    voiceName: "vi-VN-Standard-A"
  }), (error) => error instanceof InputError && error.status === 413);
});

test("validation rejects unsupported speeds and malformed locale codes", () => {
  assert.throws(() => validateSynthesisRequest({
    text: "hello", languageCode: "en-US", voiceName: "en-US-Standard-C", speakingRate: 8
  }), InputError);
  assert.throws(() => validateSynthesisRequest({
    text: "hello", languageCode: "../", voiceName: "en-US-Standard-C"
  }), InputError);
});

test("unconfigured provider advertises language choices without exposing credentials", async () => {
  const provider = createGoogleProvider({ apiKey: "" });
  const catalog = await provider.listVoices();
  assert.equal(catalog.configured, false);
  assert.ok(catalog.languages.some((language) => language.code === "vi-VN"));
  assert.deepEqual(catalog.voices, []);
});

test("provider fetches localized voices and synthesizes an MP3 payload", async () => {
  const calls = [];
  const expectedAudio = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
  const provider = createGoogleProvider({
    apiKey: "test-key",
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (String(url).includes("/voices?")) {
        return new Response(JSON.stringify(voiceFixture), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ audioContent: expectedAudio.toString("base64") }), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    }
  });

  const catalog = await provider.listVoices();
  assert.ok(catalog.languages.some((language) => language.code === "vi-VN"));
  assert.equal(catalog.voices.length, 3);

  const audio = await provider.synthesize({
    text: "Xin chào",
    languageCode: "vi-VN",
    voiceName: "vi-VN-Standard-A",
    speakingRate: 1.1
  });
  assert.deepEqual(audio, expectedAudio);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.method, "POST");
  const requestBody = JSON.parse(calls[1].options.body);
  assert.equal(requestBody.audioConfig.audioEncoding, "MP3");
  assert.equal(requestBody.voice.languageCode, "vi-VN");
  assert.equal(requestBody.audioConfig.speakingRate, 1.1);
});

test("provider refuses a voice that does not belong to the selected language", async () => {
  const provider = createGoogleProvider({
    apiKey: "test-key",
    fetchImpl: async (url) => new Response(
      JSON.stringify(String(url).includes("/voices?") ? voiceFixture : {}),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  });
  await assert.rejects(provider.synthesize({
    text: "Hola",
    languageCode: "es-ES",
    voiceName: "en-US-Standard-C"
  }), /không thuộc ngôn ngữ/);
});
