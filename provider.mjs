export const MAX_TEXT_LENGTH = 5000;
export const MIN_SPEAKING_RATE = 0.25;
export const MAX_SPEAKING_RATE = 4;

export const FALLBACK_LANGUAGES = [
  { code: "vi-VN", name: "Tiếng Việt (Việt Nam)" },
  { code: "en-US", name: "Tiếng Anh (Hoa Kỳ)" },
  { code: "en-GB", name: "Tiếng Anh (Vương quốc Anh)" },
  { code: "ja-JP", name: "Tiếng Nhật" },
  { code: "ko-KR", name: "Tiếng Hàn" },
  { code: "zh-CN", name: "Tiếng Trung (Phổ thông)" },
  { code: "zh-TW", name: "Tiếng Trung (Đài Loan)" },
  { code: "fr-FR", name: "Tiếng Pháp" },
  { code: "de-DE", name: "Tiếng Đức" },
  { code: "es-ES", name: "Tiếng Tây Ban Nha" },
  { code: "it-IT", name: "Tiếng Ý" },
  { code: "pt-BR", name: "Tiếng Bồ Đào Nha (Brazil)" },
  { code: "hi-IN", name: "Tiếng Hindi" },
  { code: "id-ID", name: "Tiếng Indonesia" },
  { code: "th-TH", name: "Tiếng Thái" },
  { code: "ru-RU", name: "Tiếng Nga" },
  { code: "ar-XA", name: "Tiếng Ả Rập" },
  { code: "nl-NL", name: "Tiếng Hà Lan" }
];

export class ProviderError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
  }
}

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "InputError";
    this.status = status;
  }
}

function makeLanguages(voices) {
  const codes = new Set();
  for (const voice of voices) {
    for (const code of voice.languageCodes || []) codes.add(code);
  }

  const displayNames = new Intl.DisplayNames(["vi"], { type: "language" });
  const regions = new Intl.DisplayNames(["vi"], { type: "region" });
  return Array.from(codes).sort().map((code) => {
    const parts = code.split("-");
    const language = displayNames.of(parts[0]) || code;
    const region = parts[1] ? regions.of(parts[1].toUpperCase()) : "";
    return { code, name: region ? language + " (" + region + ")" : language };
  });
}

export function validateSynthesisRequest(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new InputError("Dữ liệu gửi lên không hợp lệ.");
  }

  const text = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!text) throw new InputError("Hãy nhập nội dung cần đọc.");
  if (text.length > MAX_TEXT_LENGTH) {
    throw new InputError("Văn bản vượt quá " + MAX_TEXT_LENGTH + " ký tự.", 413);
  }

  const languageCode = typeof payload.languageCode === "string" ? payload.languageCode : "";
  if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(languageCode)) {
    throw new InputError("Mã ngôn ngữ không hợp lệ.");
  }

  const voiceName = typeof payload.voiceName === "string" ? payload.voiceName : "";
  if (!/^[A-Za-z0-9-]{2,128}$/.test(voiceName)) {
    throw new InputError("Giọng đọc không hợp lệ.");
  }

  const speakingRate = Number(payload.speakingRate ?? 1);
  if (!Number.isFinite(speakingRate) || speakingRate < MIN_SPEAKING_RATE || speakingRate > MAX_SPEAKING_RATE) {
    throw new InputError("Tốc độ đọc phải nằm trong khoảng 0,25 đến 4.");
  }

  return { text, languageCode, voiceName, speakingRate };
}

export function createGoogleProvider({ apiKey = "", fetchImpl = globalThis.fetch } = {}) {
  let cachedVoices = null;
  let cacheExpiresAt = 0;

  async function listVoices() {
    if (!apiKey) {
      return { configured: false, languages: FALLBACK_LANGUAGES, voices: [] };
    }

    if (cachedVoices && Date.now() < cacheExpiresAt) return cachedVoices;

    const url = new URL("https://texttospeech.googleapis.com/v1/voices");
    url.searchParams.set("key", apiKey);
    let response;
    try {
      response = await fetchImpl(url, { signal: AbortSignal.timeout(15000) });
    } catch {
      throw new ProviderError("Không thể kết nối Google Cloud Text-to-Speech.", 503);
    }

    if (!response.ok) {
      throw new ProviderError("Không lấy được danh sách giọng đọc. Hãy kiểm tra API key và cấu hình Google Cloud.", 503);
    }

    const body = await response.json();
    const voices = Array.isArray(body.voices)
      ? body.voices.map((voice) => ({
          name: voice.name,
          languageCodes: Array.isArray(voice.languageCodes) ? voice.languageCodes : [],
          gender: voice.ssmlGender || "SSML_VOICE_GENDER_UNSPECIFIED",
          naturalSampleRateHertz: voice.naturalSampleRateHertz || null
        })).filter((voice) => voice.name && voice.languageCodes.length)
      : [];
    cachedVoices = { configured: true, languages: makeLanguages(voices), voices };
    cacheExpiresAt = Date.now() + 15 * 60 * 1000;
    return cachedVoices;
  }

  async function synthesize(payload) {
    if (!apiKey) {
      throw new ProviderError("Chưa cấu hình Google Cloud Text-to-Speech API key trên máy chủ.", 503);
    }

    const input = validateSynthesisRequest(payload);
    const catalog = await listVoices();
    const selectedVoice = catalog.voices.find((voice) =>
      voice.name === input.voiceName && voice.languageCodes.includes(input.languageCode)
    );
    if (!selectedVoice) {
      throw new InputError("Giọng đọc không thuộc ngôn ngữ đã chọn. Hãy tải lại danh sách giọng.");
    }

    const url = new URL("https://texttospeech.googleapis.com/v1/text:synthesize");
    url.searchParams.set("key", apiKey);
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          input: { text: input.text },
          voice: { languageCode: input.languageCode, name: input.voiceName },
          audioConfig: { audioEncoding: "MP3", speakingRate: input.speakingRate }
        })
      });
    } catch {
      throw new ProviderError("Kết nối tới dịch vụ giọng đọc bị gián đoạn.", 503);
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new ProviderError("Dịch vụ đang giới hạn yêu cầu. Vui lòng thử lại sau.", 429);
      }
      throw new ProviderError("Không tạo được audio. Hãy kiểm tra cấu hình dịch vụ và thử lại.", 502);
    }

    const body = await response.json();
    if (typeof body.audioContent !== "string" || !body.audioContent) {
      throw new ProviderError("Dịch vụ không trả về dữ liệu audio hợp lệ.");
    }
    const audio = Buffer.from(body.audioContent, "base64");
    if (!audio.length || audio.length > 10 * 1024 * 1024) {
      throw new ProviderError("Kích thước audio không hợp lệ.");
    }
    return audio;
  }

  return { listVoices, synthesize };
}
