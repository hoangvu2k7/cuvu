const elements = {
  serviceLabel: document.querySelector("#service-label"),
  text: document.querySelector("#text-input"),
  count: document.querySelector("#character-count"),
  language: document.querySelector("#language-select"),
  voice: document.querySelector("#voice-select"),
  voiceDescription: document.querySelector("#voice-description"),
  speed: document.querySelector("#speed-range"),
  speedValue: document.querySelector("#speed-value"),
  sampleButton: document.querySelector("#sample-button"),
  generateButton: document.querySelector("#generate-button"),
  generateLabel: document.querySelector("#generate-label"),
  configurationNote: document.querySelector("#configuration-note"),
  error: document.querySelector("#error-message"),
  emptyResult: document.querySelector("#empty-result"),
  readyResult: document.querySelector("#ready-result"),
  audio: document.querySelector("#audio-player"),
  download: document.querySelector("#download-link"),
  resultMeta: document.querySelector("#result-meta")
};

const SAMPLE_TEXT = {
  vi: "Xin chào, đây là giọng đọc mẫu. Chúc bạn một ngày thật nhiều cảm hứng.",
  en: "Hello, this is a short voice sample. I hope you have a wonderful day.",
  ja: "こんにちは。これは音声サンプルです。すてきな一日をお過ごしください。",
  ko: "안녕하세요. 음성 샘플입니다. 좋은 하루 보내세요.",
  zh: "你好，这是一段语音示例。祝你今天愉快。",
  fr: "Bonjour, ceci est un exemple de voix. Je vous souhaite une belle journée.",
  de: "Hallo, dies ist eine kurze Sprachprobe. Ich wünsche Ihnen einen schönen Tag.",
  es: "Hola, esta es una muestra de voz. Que tengas un día maravilloso.",
  it: "Ciao, questo è un breve esempio di voce. Ti auguro una splendida giornata.",
  pt: "Olá, esta é uma amostra de voz. Tenha um dia maravilhoso.",
  hi: "नमस्ते, यह आवाज़ का एक छोटा नमूना है। आपका दिन शुभ हो।",
  id: "Halo, ini contoh suara singkat. Semoga hari Anda menyenangkan.",
  th: "สวัสดี นี่คือตัวอย่างเสียง ขอให้วันนี้เป็นวันที่ดี",
  ru: "Здравствуйте, это короткий образец голоса. Хорошего вам дня.",
  ar: "مرحباً، هذا مثال قصير للصوت. أتمنى لك يوماً سعيداً.",
  nl: "Hallo, dit is een kort stemvoorbeeld. Ik wens je een fijne dag."
};

let catalog = { configured: false, languages: [], voices: [] };
let currentAudioUrl = null;
let busy = false;

function setServiceState(state, label) {
  const dot = document.querySelector(".status-dot");
  dot.classList.toggle("is-ready", state === "ready");
  dot.classList.toggle("is-error", state === "error");
  elements.serviceLabel.textContent = label;
}

function languageBase(code) {
  return code.split("-")[0].toLowerCase();
}

function currentVoice() {
  return catalog.voices.find((voice) => voice.name === elements.voice.value);
}

function genderLabel(gender) {
  if (gender === "FEMALE") return "Nữ";
  if (gender === "MALE") return "Nam";
  if (gender === "NEUTRAL") return "Trung tính";
  return "Giọng tự nhiên";
}

function setNotice(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function clearError() {
  setNotice(elements.error, "");
}

function updateCharacterCount() {
  elements.count.textContent = new Intl.NumberFormat("vi-VN").format(elements.text.value.length) + " / 5.000";
  elements.count.classList.toggle("over-limit", elements.text.value.length >= 5000);
}

function updateSpeed() {
  const speed = Number(elements.speed.value);
  elements.speedValue.textContent = speed.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + "×";
  const percent = ((speed - Number(elements.speed.min)) / (Number(elements.speed.max) - Number(elements.speed.min))) * 100;
  elements.speed.style.setProperty("--range-fill", percent + "%");
}

function populateLanguages() {
  const previous = elements.language.value;
  elements.language.replaceChildren();
  for (const language of catalog.languages) {
    const option = document.createElement("option");
    option.value = language.code;
    option.textContent = language.name + " · " + language.code;
    elements.language.append(option);
  }

  if (catalog.languages.some((language) => language.code === previous)) {
    elements.language.value = previous;
  } else if (catalog.languages.some((language) => language.code === "vi-VN")) {
    elements.language.value = "vi-VN";
  }
}

function populateVoices() {
  const languageCode = elements.language.value;
  const voices = catalog.voices.filter((voice) => voice.languageCodes.includes(languageCode));
  const previous = elements.voice.value;
  elements.voice.replaceChildren();

  if (!catalog.configured) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Cần cấu hình dịch vụ";
    elements.voice.append(option);
    elements.voice.disabled = true;
    elements.voiceDescription.textContent = "Danh sách giọng sẽ hiện sau khi cấu hình Google Cloud TTS.";
    return;
  }

  if (!voices.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Chưa có giọng cho ngôn ngữ này";
    elements.voice.append(option);
    elements.voice.disabled = true;
    elements.voiceDescription.textContent = "";
    return;
  }

  voices.sort((a, b) => a.name.localeCompare(b.name));
  for (const voice of voices) {
    const option = document.createElement("option");
    option.value = voice.name;
    option.textContent = voice.name + " · " + genderLabel(voice.gender);
    elements.voice.append(option);
  }
  elements.voice.disabled = false;
  if (voices.some((voice) => voice.name === previous)) elements.voice.value = previous;
  elements.voiceDescription.textContent = voices.length + " giọng khả dụng";
}

function setBusy(value, action) {
  busy = value;
  elements.generateButton.disabled = value;
  elements.sampleButton.disabled = value;
  elements.generateButton.classList.toggle("is-loading", value && action === "generate");
  elements.generateLabel.textContent = value && action === "generate" ? "Đang tạo audio…" : "Tạo giọng đọc";
  elements.sampleButton.textContent = value && action === "sample" ? "Đang tạo mẫu…" : "Nghe thử giọng";
  if (value && action === "sample") {
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 20 20");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<path d="M6 4.75v10.5L15 10 6 4.75Z" fill="currentColor"/>';
    elements.sampleButton.prepend(icon);
  }
}

async function loadCatalog() {
  setServiceState("", "Đang tải danh sách giọng");
  try {
    const response = await fetch("/api/voices", { headers: { Accept: "application/json" } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Không tải được danh sách giọng đọc.");
    catalog = result;
    populateLanguages();
    populateVoices();
    if (catalog.configured) {
      setServiceState("ready", catalog.voices.length + " giọng · " + catalog.languages.length + " ngôn ngữ");
      setNotice(elements.configurationNote, "");
    } else {
      setServiceState("error", "Cần cấu hình dịch vụ");
      setNotice(elements.configurationNote, "Để tạo và tải MP3, hãy cấu hình GOOGLE_TTS_API_KEY trên máy chủ. Xem hướng dẫn trong README.md.");
    }
  } catch (error) {
    catalog = { configured: false, languages: [], voices: [] };
    elements.language.replaceChildren(new Option("Không tải được danh sách", ""));
    populateVoices();
    setServiceState("error", "Không kết nối được");
    setNotice(elements.configurationNote, error.message + " Hãy kiểm tra máy chủ rồi tải lại trang.");
  }
}

async function requestAudio(text) {
  const voice = currentVoice();
  if (!catalog.configured) {
    throw new Error("Dịch vụ TTS chưa được cấu hình. Hãy thêm GOOGLE_TTS_API_KEY vào máy chủ theo README.md.");
  }
  if (!voice) throw new Error("Hãy chọn một giọng đọc.");
  const response = await fetch("/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "audio/mpeg, application/json" },
    body: JSON.stringify({
      text,
      languageCode: elements.language.value,
      voiceName: voice.name,
      speakingRate: Number(elements.speed.value)
    })
  });
  if (!response.ok) {
    let message = "Không tạo được audio. Vui lòng thử lại.";
    try {
      const result = await response.json();
      if (result.error) message = result.error;
    } catch {}
    throw new Error(message);
  }
  return response.blob();
}

function showAudio(blob, title) {
  if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
  currentAudioUrl = URL.createObjectURL(blob);
  elements.audio.src = currentAudioUrl;
  elements.download.href = currentAudioUrl;
  const language = catalog.languages.find((item) => item.code === elements.language.value);
  const voice = currentVoice();
  elements.resultMeta.textContent = (language ? language.name : elements.language.value) + " · " + (voice ? voice.name : "");
  elements.download.download = "loi-thanh-" + elements.language.value.toLowerCase() + ".mp3";
  elements.emptyResult.hidden = true;
  elements.readyResult.hidden = false;
  elements.readyResult.querySelector("h2").innerHTML = title === "sample"
    ? "Nghe thử giọng<br>đã chọn."
    : "Giọng đọc<br>của bạn đã xong.";
}

async function generate(sample) {
  if (busy) return;
  clearError();
  const text = sample ? SAMPLE_TEXT[languageBase(elements.language.value)] || SAMPLE_TEXT.en : elements.text.value.trim();
  if (!text) {
    elements.text.focus();
    setNotice(elements.error, "Hãy nhập nội dung cần đọc.");
    return;
  }
  if (text.length > 5000) {
    setNotice(elements.error, "Văn bản vượt quá giới hạn 5.000 ký tự.");
    return;
  }

  setBusy(true, sample ? "sample" : "generate");
  try {
    const blob = await requestAudio(text);
    showAudio(blob, sample ? "sample" : "generated");
    if (!sample) elements.readyResult.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    setNotice(elements.error, error.message);
  } finally {
    setBusy(false, sample ? "sample" : "generate");
  }
}

elements.text.addEventListener("input", updateCharacterCount);
elements.language.addEventListener("change", populateVoices);
elements.speed.addEventListener("input", updateSpeed);
elements.generateButton.addEventListener("click", () => generate(false));
elements.sampleButton.addEventListener("click", () => generate(true));
window.addEventListener("beforeunload", () => {
  if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
});

updateCharacterCount();
updateSpeed();
loadCatalog();
