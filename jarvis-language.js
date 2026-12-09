// JARVIS bilingual language layer: English + Kannada (Kannada script and
// common Kannada written in Latin letters). No external AI/API is required.
const KANNADA_SCRIPT = /[\u0C80-\u0CFF]/;

const romanizedAliases = [
  [/\b(yaaru|yaru|yavaru|yavru)\b/g, " who "],
  [/\b(id(d)are|iddare|idare|iddare|iroru|iruvavaru)\b/g, " operators "],
  [/\b(idle|idel|sumne|kelasa madtilla|work madtilla|kelasa illa)\b/g, " idle "],
  [/\b(scanning|scan madta|scan madt|scan maadta|scan maadt|scan madid|scan maadid)\b/g, " scanning "],
  [/\b(typing|type madta|type madt|barita|type maadta)\b/g, " typing "],
  [/\b(ivattu|indu|eega|iga|today)\b/g, " today "],
  [/\b(nenne|ninn(e|eya)|yesterday)\b/g, " yesterday "],
  [/\b(eshtu|estu|yestu|yaavastu|how many)\b/g, " how many "],
  [/\b(heli|helu|tilisi|tilsu|show madi|torisu|thorsi)\b/g, " show "],
  [/\b(hege|hegide|hegideya|yaake|yake|why|how)\b/g, " how "],
  [/\b(enu|yenu|yen|what)\b/g, " what "],
  [/\b(pending|baaki|ulidide|ulidive|balance)\b/g, " pending "],
  [/\b(scanned|scan aagide|scan agide|scan aaytu|scan aytu)\b/g, " scanned "],
  [/\b(problem|samस्या|t samasya|tappu|error|issue)\b/g, " problem "],
  [/\b(jaasti|hecchu|highest|most)\b/g, " most "],
  [/\b(kadime|kammi|less)\b/g, " less "],
  [/\b(connected|connect agide|connection ide|working|kelasa madta)\b/g, " connected "],
  [/\b(illa|alla|not)\b/g, " not "],
  [/\b(nanna|namma|our|my)\b/g, " my "],
  [/\b(mattu|mathe|also|and)\b/g, " and "],
  [/\b(bagge|about)\b/g, " about "],
  [/\b(yavaga|when)\b/g, " when "],
  [/\b(last|latest|koneya)\b/g, " last "]
];

const kannadaScriptAliases = [
  [/ಯಾರು|ಯಾರಿದ್ದಾರೆ|ಯಾರಿದ್ದಾರೆ/g, " who operators "],
  [/ಸ್ಕ್ಯಾನಿಂಗ್|ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಿದ್ದಾರೆ|ಸ್ಕ್ಯಾನ್ ಮಾಡ್ತಿದ್ದಾರೆ|ಸ್ಕ್ಯಾನ್ ಮಾಡ್ತಾ ಇದ್ದಾರೆ/g, " scanning "],
  [/ಟೈಪ್ ಮಾಡುತ್ತಿದ್ದಾರೆ|ಟೈಪ್ ಮಾಡ್ತಿದ್ದಾರೆ/g, " typing "],
  [/ನಿಷ್ಕ್ರಿಯ|ಕೆಲಸ ಮಾಡುತ್ತಿಲ್ಲ|ಕೆಲಸ ಮಾಡ್ತಿಲ್ಲ|ಐಡಲ್/g, " idle "],
  [/ಇವತ್ತು|ಇಂದು|ಈಗ/g, " today "],
  [/ನಿನ್ನೆ/g, " yesterday "],
  [/ಎಷ್ಟು/g, " how many "],
  [/ಹೇಳಿ|ತಿಳಿಸಿ|ತೋರಿಸಿ|ತೋರಿಸು/g, " show "],
  [/ಹೇಗೆ|ಯಾಕೆ|ಏಕೆ/g, " how "],
  [/ಏನು|ಏನಾಗಿದೆ/g, " what "],
  [/ಬಾಕಿ|ಉಳಿದಿದೆ|ಉಳಿದಿವೆ/g, " pending "],
  [/ಸ್ಕ್ಯಾನ್ ಆಗಿದೆ|ಸ್ಕ್ಯಾನ್ ಮಾಡಲಾಗಿದೆ/g, " scanned "],
  [/ಸಮಸ್ಯೆ|ತೊಂದರೆ|ದೋಷ/g, " problem "],
  [/ಹೆಚ್ಚು|ಅತಿ ಹೆಚ್ಚು/g, " most "],
  [/ಕಡಿಮೆ/g, " less "],
  [/ಸಂಪರ್ಕ|ಕನೆಕ್ಷನ್/g, " connection "],
  [/ಕೆಲಸ ಮಾಡುತ್ತಿದೆ|ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತಿದೆ/g, " working "],
  [/ನನ್ನ|ನಮ್ಮ/g, " my "],
  [/ಮತ್ತು|ಹಾಗೂ/g, " and "],
  [/ಬಗ್ಗೆ/g, " about "],
  [/ಕೊನೆಯ|ಇತ್ತೀಚಿನ/g, " last "]
];

export function detectJarvisLanguage(value) {
  const text = String(value || "");
  if (KANNADA_SCRIPT.test(text)) return "kn";
  const lower = text.toLowerCase();
  const markers = /\b(yaaru|yaru|yavaru|yavru|iddare|idare|ivattu|indu|eega|iga|eshtu|estu|yestu|heli|helu|tilisi|tilsu|hege|hegide|yaake|yake|enu|yenu|ulidide|ulidive|madta|madt|maadta|maadt|aagide|agide|aytu|aaytu|nanna|namma|bagge|yavaga|nenne|namaskara|dhanyavada|dhanyavadagalu)\b/;
  return markers.test(lower) ? "kn" : "en";
}

export function normalizeJarvisLanguageText(value) {
  let text = String(value || "").toLowerCase();
  for (const [pattern, replacement] of kannadaScriptAliases) text = text.replace(pattern, replacement);
  for (const [pattern, replacement] of romanizedAliases) text = text.replace(pattern, replacement);
  return text.replace(/[^a-z0-9\s-]/g, " ").replace(/\s+/g, " ").trim();
}

const knPhrases = [
  ["JARVIS CAN HELP WITH", "JARVIS ಈ ವಿಷಯಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಬಹುದು"],
  ["CURRENT OPERATOR ACTIVITY", "ಪ್ರಸ್ತುತ ಆಪರೇಟರ್ ಚಟುವಟಿಕೆ"],
  ["IDLE / INACTIVE OPERATORS", "ನಿಷ್ಕ್ರಿಯ ಆಪರೇಟರ್‌ಗಳು"],
  ["PAGE HIDDEN / SWITCHED AWAY", "ಪುಟ ಮರೆಮಾಡಲಾಗಿದೆ / ಬೇರೆ ಪುಟಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ"],
  ["OPERATORS TYPING IN SCANNER PAGES", "ಸ್ಕ್ಯಾನರ್ ಪುಟಗಳಲ್ಲಿ ಟೈಪ್ ಮಾಡುತ್ತಿರುವವರು"],
  ["OPERATOR SCAN RANKING (dashboard-reported totals)", "ಆಪರೇಟರ್ ಸ್ಕ್ಯಾನ್ ಶ್ರೇಯಾಂಕ (ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಒಟ್ಟು)"],
  ["R&R TEAM LIVE PERFORMANCE", "R&R ತಂಡದ ಲೈವ್ ಕಾರ್ಯಕ್ಷಮತೆ"],
  ["R&R TEAM SYSTEM HEALTH", "R&R ತಂಡದ ಸಿಸ್ಟಮ್ ಆರೋಗ್ಯ"],
  ["DASHBOARD RESPONSE CHECK", "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಪ್ರತಿಕ್ರಿಯೆ ಪರಿಶೀಲನೆ"],
  ["TELEGRAM STATUS", "ಟೆಲಿಗ್ರಾಂ ಸ್ಥಿತಿ"],
  ["LAST SUCCESSFUL SCAN EVENT", "ಕೊನೆಯ ಯಶಸ್ವಿ ಸ್ಕ್ಯಾನ್ ಘಟನೆ"],
  ["MONITORING HISTORY IS UNAVAILABLE.", "ಮോണಿಟರಿಂಗ್ ಇತಿಹಾಸ ಲಭ್ಯವಿಲ್ಲ."],
  ["No matching operator telemetry is currently available.", "ಹೊಂದಾಣಿಕೆಯ ಆಪರೇಟರ್ ಚಟುವಟಿಕೆ ಮಾಹಿತಿ ಈಗ ಲಭ್ಯವಿಲ್ಲ."],
  ["No JARVIS monitoring events were recorded for the requested period.", "ಆಯ್ಕೆ ಮಾಡಿದ ಅವಧಿಗೆ ಯಾವುದೇ JARVIS ಮಾನಿಟರಿಂಗ್ ಘಟನೆಗಳು ದಾಖಲಾಗಿಲ್ಲ."],
  ["JARVIS has not received a successful scan event since this monitoring service started.", "ಮಾನಿಟರಿಂಗ್ ಸೇವೆ ಪ್ರಾರಂಭವಾದ ನಂತರ JARVIS ಗೆ ಯಶಸ್ವಿ ಸ್ಕ್ಯಾನ್ ಮಾಹಿತಿ ಬಂದಿಲ್ಲ."],
  ["Tracked operators:", "ಟ್ರ್ಯಾಕ್ ಮಾಡಲಾಗುತ್ತಿರುವ ಆಪರೇಟರ್‌ಗಳು:"],
  ["Modules connected:", "ಸಂಪರ್ಕಗೊಂಡ ಮಾಡ್ಯೂಲ್‌ಗಳು:"],
  ["Modules with errors:", "ದೋಷವಿರುವ ಮಾಡ್ಯೂಲ್‌ಗಳು:"],
  ["Required:", "ಅಗತ್ಯ ಪ್ರಮಾಣ:"],
  ["Scanned:", "ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ಪ್ರಮಾಣ:"],
  ["Today:", "ಇಂದಿನ ಸ್ಕ್ಯಾನ್:"],
  ["Pending:", "ಬಾಕಿ:"],
  ["Achievement:", "ಸಾಧನೆ:"],
  ["Render process:", "Render ಪ್ರಕ್ರಿಯೆ:"],
  ["Telegram bot:", "Telegram ಬಾಟ್:"],
  ["Google Sheets database:", "Google Sheets ಡೇಟಾಬೇಸ್:"],
  ["Dashboard modules:", "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಮಾಡ್ಯೂಲ್‌ಗಳು:"],
  ["Operator telemetry:", "ಆಪರೇಟರ್ ಚಟುವಟಿಕೆ ಮಾಹಿತಿ:"],
  ["CONNECTED", "ಸಂಪರ್ಕಗೊಂಡಿದೆ"],
  ["CONFIGURED, CONNECTION NOT CONFIRMED", "ಸೆಟಪ್ ಆಗಿದೆ, ಸಂಪರ್ಕ ದೃಢಪಟ್ಟಿಲ್ಲ"],
  ["NOT CONFIGURED", "ಸೆಟಪ್ ಆಗಿಲ್ಲ"],
  ["ONLINE", "ಆನ್‌ಲೈನ್"],
  ["ERROR", "ದೋಷ"],
  ["SCANNING", "ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಿದ್ದಾರೆ"],
  ["TYPING", "ಟೈಪ್ ಮಾಡುತ್ತಿದ್ದಾರೆ"],
  ["IDLE", "ನಿಷ್ಕ್ರಿಯ"],
  ["PAGE ACTIVE", "ಪುಟ ಸಕ್ರಿಯವಾಗಿದೆ"],
  ["PAGE HIDDEN", "ಪುಟ ಮರೆಮಾಡಲಾಗಿದೆ"],
  ["Unknown operator", "ಅಪರಿಚಿತ ಆಪರೇಟರ್"],
  ["No dashboard errors were returned in this check.", "ಈ ಪರಿಶೀಲನೆಯಲ್ಲಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ದೋಷಗಳು ಕಂಡುಬಂದಿಲ್ಲ."],
  ["All three dashboard requests returned data.", "ಮೂರು ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗಳಿಂದಲೂ ಮಾಹಿತಿ ಬಂದಿದೆ."],
  ["Only typing activity metadata is monitored. Serial and LPN field contents are not collected.", "ಟೈಪಿಂಗ್ ಚಟುವಟಿಕೆಯ ಮಾಹಿತಿಯನ್ನು ಮಾತ್ರ ಗಮನಿಸಲಾಗುತ್ತದೆ. Serial ಮತ್ತು LPN ಕ್ಷೇತ್ರಗಳ ಮೌಲ್ಯಗಳನ್ನು ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ."],
  ["Idle status is based on the scanner page telemetry received by JARVIS.", "JARVIS ಸ್ವೀಕರಿಸಿದ ಸ್ಕ್ಯಾನರ್ ಪುಟದ ಚಟುವಟಿಕೆ ಆಧರಿಸಿ ನಿಷ್ಕ್ರಿಯ ಸ್ಥಿತಿಯನ್ನು ನಿರ್ಧರಿಸಲಾಗುತ್ತದೆ."]
];

export function localizeJarvisReply(value, language = "en") {
  let reply = String(value || "");
  if (language !== "kn") return reply;
  for (const [english, kannada] of knPhrases) reply = reply.split(english).join(kannada);
  return reply;
}

export function jarvisSmallTalk(value, language = "en") {
  const q = normalizeJarvisLanguageText(value);
  if (/\b(hi|hello|hey|namaste|namaskara|namaskara jarvis|good morning|good evening)\b/.test(q) || /ನಮಸ್ಕಾರ/.test(String(value || ""))) {
    return language === "kn"
      ? "ನಮಸ್ಕಾರ! ನಾನು JARVIS. R&R ತಂಡದ ಮಾನಿಟರಿಂಗ್, W2R, R2W, SRN ಮತ್ತು ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳಲ್ಲಿ ಸಹಾಯ ಮಾಡಲು ಸಿದ್ಧನಿದ್ದೇನೆ. ಏನು ತಿಳಿದುಕೊಳ್ಳಬೇಕು?"
      : "Hello! I'm JARVIS. I'm here to help with R&R Team monitoring, W2R, R2W, SRN, and general questions. What would you like to know?";
  }
  if (["thank you", "thanks"].some((phrase) => String(value || "").toLowerCase().includes(phrase)) || /ಧನ್ಯವಾದ/.test(String(value || ""))) {
    return language === "kn" ? "ಸ್ವಾಗತ! ಇನ್ನೇನಾದರೂ ಸಹಾಯ ಬೇಕಿದ್ದರೆ ಕೇಳಿ." : "You're welcome! Ask me anything else you need.";
  }
  if (/\b(who are you)\b/.test(String(value || "").toLowerCase()) || /ನೀನು ಯಾರು|ನೀವು ಯಾರು/.test(String(value || ""))) {
    return language === "kn" ? "ನಾನು JARVIS, R&R ತಂಡದ ಖಾಸಗಿ ಮಾನಿಟರಿಂಗ್ ಸಹಾಯಕ." : "I'm JARVIS, the private monitoring assistant for the R&R Team.";
  }
  return null;
}
