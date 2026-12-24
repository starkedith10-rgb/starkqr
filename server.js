import express from "express";
import sharp from "sharp";
import { timingSafeEqual, createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { detectJarvisLanguage, normalizeJarvisLanguageText, localizeJarvisReply, jarvisSmallTalk } from "./jarvis-language.js";
const app = express();
const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const REPORT_SECRET = process.env.REPORT_SECRET;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const JARVIS_MODEL = process.env.JARVIS_MODEL || "gpt-6.2-sol";
const JARVIS_SPEECH_URL = String(process.env.JARVIS_SPEECH_URL || "").trim().replace(/\/+$/, "");
const JARVIS_SPEECH_SECRET = String(process.env.JARVIS_SPEECH_SECRET || "").trim();
const JARVIS_DASHBOARD_PASSWORD = String(process.env.JARVIS_DASHBOARD_PASSWORD || "");
const JARVIS_DASHBOARD_SECRET = String(process.env.JARVIS_DASHBOARD_SECRET || REPORT_SECRET || "");
const JARVIS_DASHBOARD_SESSION_SECONDS = 8 * 60 * 60;

// Set ALLOWED_ORIGIN in Render to the exact URL of your Render Static Site.
// Apps Script server-to-server requests do not send an Origin header.
const allowedOrigins = (process.env.ALLOWED_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (allowedOrigins.includes(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === "https:" &&
      (url.hostname === "starkqr.netlify.app" ||
       url.hostname === "starkqr-oq7x.onrender.com" ||
       url.hostname === "script.google.com" ||
       /^[a-z0-9-]+\.googleusercontent\.com$/i.test(url.hostname));
  } catch (_error) {
    return false;
  }
}

app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));
// pagehide logout uses a CORS-safelisted text/plain beacon so it can leave during tab close.
app.use(express.text({ type: "text/plain", limit: "64kb" }));

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(origin && isAllowedOrigin(origin) ? 204 : 403);
  }

  if (origin && !isAllowedOrigin(origin)) {
    return res.status(403).json({ success: false, error: "Origin not allowed" });
  }

  next();
});

app.get("/", (_req, res) => {
  res.json({ success: true, service: "R&R Team Telegram API" });
});

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function safeCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => ({
      name: String(item?.name || "Unknown").trim().slice(0, 48) || "Unknown",
      scanned: safeCount(item?.scanned)
    }))
    .filter((item) => item.scanned > 0)
    .sort((a, b) => b.scanned - a.scanned || a.name.localeCompare(b.name));
}

function buildReportSvg(report) {
  const modules = Array.isArray(report.modules) ? report.modules.slice(0, 3) : [];
  const totals = report.totals || {};
  const todayOperators = normalizeItems(report.todayOperators);
  const overall = safeCount(totals.overall);
  const period = String(report.period || "Hourly report").slice(0, 80);
  const width = 1200;
  const moduleHeight = 220;
  const dailyY = 350 + Math.max(1, modules.length) * moduleHeight + 18;
  const shownDaily = todayOperators.slice(0, 12);
  const dailyHeight = 112 + Math.max(1, Math.ceil(shownDaily.length / 2)) * 36;
  const height = dailyY + dailyHeight + 48;
  const totalCards = [
    { label: "W2R SCANS", value: safeCount(totals.W2R) },
    { label: "R2W SCANS", value: safeCount(totals.R2W) },
    { label: "SRN SCANS", value: safeCount(totals.SRN) },
    { label: "THIS HOUR", value: overall }
  ];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#07111f"/><stop offset="1" stop-color="#132b48"/></linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#27a7ff"/><stop offset="1" stop-color="#54dfc2"/></linearGradient>
  </defs>
  <rect width="1200" height="${height}" fill="#f3f6fb"/>
  <rect x="0" y="0" width="1200" height="190" fill="url(#bg)"/>
  <text x="54" y="66" fill="#ffffff" font-family="Arial,sans-serif" font-size="34" font-weight="700">R&amp;R Team</text>
  <text x="54" y="111" fill="#dbeafe" font-family="Arial,sans-serif" font-size="27" font-weight="700">HOURLY PERFORMANCE</text>
  <text x="54" y="151" fill="#a9c1dc" font-family="Arial,sans-serif" font-size="19">${escapeXml(period)}</text>
  <rect x="920" y="48" width="220" height="94" rx="18" fill="#ffffff" opacity="0.10"/>
  <text x="1030" y="82" text-anchor="middle" fill="#b9d4ef" font-family="Arial,sans-serif" font-size="15">THIS HOUR TOTAL</text>
  <text x="1030" y="125" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="36" font-weight="700">${overall}</text>`;
  totalCards.forEach((card, index) => {
    const x = 54 + index * 280;
    svg += `
      <rect x="${x}" y="214" width="252" height="104" rx="16" fill="#ffffff" stroke="#e1e8f0"/>
      <text x="${x + 22}" y="251" fill="#6b7c93" font-family="Arial,sans-serif" font-size="15" font-weight="700">${card.label}</text>
      <text x="${x + 22}" y="295" fill="#10243d" font-family="Arial,sans-serif" font-size="34" font-weight="700">${card.value}</text>`;
  });
  modules.forEach((module, index) => {
    const y = 350 + index * moduleHeight;
    const operators = normalizeItems(module.operators);
    const moduleTotal = safeCount(module.total);
    const shown = operators.slice(0, 5);
    svg += `
      <rect x="54" y="${y}" width="1092" height="202" rx="18" fill="#ffffff" stroke="#dfe7f0"/>
      <rect x="54" y="${y}" width="1092" height="58" rx="18" fill="#eaf2fb"/>
      <path d="M54 ${y + 40} H1146 V${y + 58} H54 Z" fill="#eaf2fb"/>
      <text x="82" y="${y + 38}" fill="#10243d" font-family="Arial,sans-serif" font-size="23" font-weight="700">${escapeXml(module.name || "MODULE")}</text>
      <text x="1110" y="${y + 38}" text-anchor="end" fill="#1477bd" font-family="Arial,sans-serif" font-size="21" font-weight="700">${moduleTotal} SCANS THIS HOUR</text>
      <text x="82" y="${y + 88}" fill="#6b7c93" font-family="Arial,sans-serif" font-size="15" font-weight="700">HOURLY OPERATOR PERFORMANCE</text>`;
    if (!shown.length) {
      svg += `<text x="82" y="${y + 133}" fill="#91a0b2" font-family="Arial,sans-serif" font-size="17">No scans recorded</text>`;
    } else {
      shown.forEach((item, rowIndex) => {
        const x = 82 + rowIndex * 205;
        svg += `
          <text x="${x}" y="${y + 132}" fill="#33465d" font-family="Arial,sans-serif" font-size="15">${escapeXml(item.name.slice(0, 18))}</text>
          <text x="${x}" y="${y + 169}" fill="#10243d" font-family="Arial,sans-serif" font-size="26" font-weight="700">${item.scanned}</text>`;
      });
    }
  });
  svg += `
    <rect x="54" y="${dailyY}" width="1092" height="${dailyHeight}" rx="18" fill="#ffffff" stroke="#dfe7f0"/>
    <rect x="54" y="${dailyY}" width="1092" height="70" rx="18" fill="#eaf2fb"/>
    <path d="M54 ${dailyY + 48} H1146 V${dailyY + 70} H54 Z" fill="#eaf2fb"/>
    <text x="82" y="${dailyY + 31}" fill="#10243d" font-family="Arial,sans-serif" font-size="22" font-weight="700">TODAY'S OVERALL OPERATOR PERFORMANCE</text>
    <text x="82" y="${dailyY + 55}" fill="#6b7c93" font-family="Arial,sans-serif" font-size="14">COMBINED W2R + R2W + SRN • FROM START OF DAY TO REPORT TIME</text>`;
  if (!shownDaily.length) {
    svg += `<text x="82" y="${dailyY + 112}" fill="#91a0b2" font-family="Arial,sans-serif" font-size="17">No scans recorded today</text>`;
  } else {
    shownDaily.forEach((item, index) => {
      const column = Math.floor(index / 6);
      const row = index % 6;
      const x = column === 0 ? 82 : 620;
      const y = dailyY + 102 + row * 36;
      svg += `
        <text x="${x}" y="${y}" fill="#8291a4" font-family="Arial,sans-serif" font-size="14">${index + 1}.</text>
        <text x="${x + 34}" y="${y}" fill="#33465d" font-family="Arial,sans-serif" font-size="16">${escapeXml(item.name.slice(0, 34))}</text>
        <text x="${x + 500}" y="${y}" text-anchor="end" fill="#10243d" font-family="Arial,sans-serif" font-size="17" font-weight="700">${item.scanned}</text>`;
    });
    if (todayOperators.length > 12) {
      svg += `<text x="620" y="${dailyY + dailyHeight - 12}" fill="#8291a4" font-family="Arial,sans-serif" font-size="13">+${todayOperators.length - 12} more operators</text>`;
    }
  }
  svg += `
    <text x="600" y="${height - 16}" text-anchor="middle" fill="#8392a5" font-family="Arial,sans-serif" font-size="13">R&amp;R Team • Automated hourly report</text>
  </svg>`;
  return svg;
}


function dailyPercent(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function buildDailyReportSvg(report) {
  const t = report.totals || {};
  const modules = Array.isArray(report.modules) ? report.modules.slice(0, 3) : [];
  const operators = normalizeItems(report.todayOperators);
  const required = safeCount(t.required);
  const scanned = safeCount(t.scanned);
  const today = safeCount(t.todayScanned);
  const pending = safeCount(t.pending);
  const achievement = dailyPercent(t.achievement);
  const date = escapeXml(String(report.dateLabel || "Daily performance").slice(0, 80));
  const W = 1200, H = 1390;
  const cards = [
    ["QUANTITY REQUIRED", required, "#1688ff", "◎"],
    ["TOTAL SCANNED", scanned, "#12bd68", "✓"],
    ["TODAY SCANNED", today, "#12b9e8", "▦"],
    ["TOTAL PENDING", pending, "#f0a51b", "↻"]
  ];
  let s = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">';
  s += '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#06132f"/><stop offset="1" stop-color="#092b58"/></linearGradient><linearGradient id="green" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#10d94a"/><stop offset="1" stop-color="#16b95a"/></linearGradient></defs>';
  s += '<rect width="1200" height="1390" fill="url(#bg)"/><rect width="1200" height="210" fill="#071a3d"/><path d="M0 207H1200" stroke="#10bce8" stroke-width="5"/>';
  s += '<rect x="30" y="28" width="145" height="145" rx="22" fill="#0b2c58" stroke="#23c7f2" stroke-width="3"/><path d="M55 55H90V65H65V90H55ZM145 55H120V65H135V90H145ZM55 145H65V120H90V110H55ZM145 145H135V120H120V110H145Z" fill="#fff"/><g fill="#fff"><rect x="78" y="78" width="18" height="18"/><rect x="108" y="78" width="12" height="12"/><rect x="128" y="78" width="10" height="18"/><rect x="78" y="108" width="12" height="12"/><rect x="98" y="103" width="18" height="18"/><rect x="126" y="108" width="12" height="12"/></g>';
  s += '<text x="215" y="82" fill="#fff" font-family="Arial" font-size="58" font-weight="800">R&amp;R TEAM</text><text x="215" y="137" fill="#10c6ef" font-family="Arial" font-size="42" font-weight="800">DAILY PERFORMANCE REPORT</text><text x="600" y="183" text-anchor="middle" fill="#e5f1ff" font-family="Arial" font-size="27" font-weight="700">' + date + '</text>';
  cards.forEach((c, i) => {
    const x = 30 + i * 290;
    s += '<rect x="' + x + '" y="235" width="270" height="175" rx="24" fill="#0a2854" stroke="' + c[2] + '" stroke-width="3"/><circle cx="' + (x+135) + '" cy="280" r="24" fill="' + c[2] + '"/><text x="' + (x+135) + '" y="289" text-anchor="middle" fill="#fff" font-family="Arial" font-size="27" font-weight="700">' + c[3] + '</text><text x="' + (x+135) + '" y="337" text-anchor="middle" fill="#dceaff" font-family="Arial" font-size="19" font-weight="700">' + c[0] + '</text><text x="' + (x+135) + '" y="390" text-anchor="middle" fill="#fff" font-family="Arial" font-size="39" font-weight="800">' + Number(c[1]).toLocaleString("en-IN") + '</text>';
  });
  const moduleColors = ["#1688ff", "#12bd68", "#8150e8"];
  modules.forEach((m, i) => {
    const x = 30 + i * 385, color = moduleColors[i];
    const vals = [safeCount(m.required), safeCount(m.scanned), safeCount(m.todayScanned), safeCount(m.pending)];
    const pct = dailyPercent(m.achievement);
    s += '<rect x="' + x + '" y="440" width="370" height="270" rx="22" fill="#081f46" stroke="' + color + '" stroke-width="3"/><path d="M' + (x+2) + ' 462Q' + (x+2) + ' 442 ' + (x+22) + ' 442H' + (x+348) + 'Q' + (x+368) + ' 442 ' + (x+368) + ' 462V505H' + (x+2) + 'Z" fill="' + color + '"/><text x="' + (x+185) + '" y="486" text-anchor="middle" fill="#fff" font-family="Arial" font-size="36" font-weight="800">' + escapeXml(m.name || "MODULE") + '</text>';
    ["Qty Required", "Total Scanned", "Today Scanned", "Pending"].forEach((label, j) => {
      const y = 548 + j * 40;
      s += '<text x="' + (x+22) + '" y="' + y + '" fill="#e5efff" font-family="Arial" font-size="20">' + label + '</text><text x="' + (x+345) + '" y="' + y + '" text-anchor="end" fill="#fff" font-family="Arial" font-size="20" font-weight="700">' + vals[j].toLocaleString("en-IN") + '</text>';
    });
    s += '<path d="M' + (x+20) + ' 680H' + (x+350) + '" stroke="#42648e" stroke-width="2"/><text x="' + (x+22) + '" y="701" fill="#cde0f8" font-family="Arial" font-size="16" font-weight="700">ACHIEVEMENT</text><text x="' + (x+345) + '" y="701" text-anchor="end" fill="' + (pct >= 90 ? "#28ed55" : "#ffd12a") + '" font-family="Arial" font-size="24" font-weight="800">' + pct + '%</text>';
  });
  s += '<rect x="30" y="745" width="720" height="585" rx="24" fill="#081f46" stroke="#1688ff" stroke-width="3"/><path d="M32 770Q32 747 55 747H725Q748 747 748 770V815H32Z" fill="#0b4d9c"/><text x="390" y="794" text-anchor="middle" fill="#fff" font-family="Arial" font-size="29" font-weight="800">OPERATOR PERFORMANCE</text><rect x="48" y="830" width="684" height="52" rx="8" fill="#0c3670"/><text x="72" y="864" fill="#e8f3ff" font-family="Arial" font-size="19" font-weight="700">OPERATOR NAME</text><text x="700" y="864" text-anchor="end" fill="#e8f3ff" font-family="Arial" font-size="19" font-weight="700">TODAY SCANNED</text>';
  const shown = operators.slice(0, 10);
  if (!shown.length) s += '<text x="390" y="955" text-anchor="middle" fill="#b5c8df" font-family="Arial" font-size="24">No scans recorded today</text>';
  shown.forEach((op, i) => {
    const y = 925 + i * 39;
    s += '<rect x="48" y="' + (y-27) + '" width="684" height="38" fill="' + (i%2 ? "#09244d" : "#0a2a59") + '"/><text x="72" y="' + y + '" fill="#f0f6ff" font-family="Arial" font-size="19">' + (i+1) + '. ' + escapeXml(op.name.slice(0,34)) + '</text><text x="700" y="' + y + '" text-anchor="end" fill="#fff" font-family="Arial" font-size="20" font-weight="700">' + op.scanned.toLocaleString("en-IN") + '</text>';
  });
  const operatorTotal = operators.reduce((sum, op) => sum + op.scanned, 0);
  s += '<rect x="48" y="1270" width="684" height="42" rx="8" fill="#0756ad"/><text x="72" y="1299" fill="#fff" font-family="Arial" font-size="21" font-weight="800">TOTAL</text><text x="700" y="1299" text-anchor="end" fill="#35ef62" font-family="Arial" font-size="23" font-weight="800">' + operatorTotal.toLocaleString("en-IN") + '</text>';
  const gaugeLength = 408, gaugeOffset = gaugeLength * (1 - Math.min(100, achievement) / 100);
  s += '<rect x="780" y="745" width="390" height="585" rx="24" fill="#081f46" stroke="#1688ff" stroke-width="3"/><text x="975" y="805" text-anchor="middle" fill="#fff" font-family="Arial" font-size="27" font-weight="800">TOTAL % ACHIEVED</text><path d="M845 1060A130 130 0 0 1 1105 1060" fill="none" stroke="#31496b" stroke-width="30" stroke-linecap="round"/><path d="M845 1060A130 130 0 0 1 1105 1060" fill="none" stroke="#18e83d" stroke-width="30" stroke-linecap="round" stroke-dasharray="' + gaugeLength + '" stroke-dashoffset="' + gaugeOffset + '"/><text x="975" y="1025" text-anchor="middle" fill="#fff" font-family="Arial" font-size="76" font-weight="800">' + achievement + '%</text><rect x="805" y="1110" width="340" height="105" rx="20" fill="url(#green)"/><text x="975" y="1176" text-anchor="middle" fill="#fff" font-family="Arial" font-size="34" font-weight="800">' + (achievement >= 100 ? "TARGET MET" : "IN PROGRESS") + '</text><text x="975" y="1260" text-anchor="middle" fill="#b8d4f4" font-family="Arial" font-size="17">Scanned ÷ Required × 100</text><path d="M30 1355H1170" stroke="#14bfe8" stroke-width="3"/><text x="600" y="1380" text-anchor="middle" fill="#b8d4f4" font-family="Arial" font-size="17">R&amp;R Team • Automated Daily Report • 6:30 PM IST</text></svg>';
  return s;
}

function isValidReportSecret(candidate) {
  if (!REPORT_SECRET || !candidate) return false;
  const expected = Buffer.from(REPORT_SECRET);
  const received = Buffer.from(String(candidate));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

app.post("/api/hourly-report", async (req, res) => {
  try {
    if (!isValidReportSecret(req.headers["x-report-secret"])) {
      return res.status(401).json({ success: false, error: "Unauthorized report request" });
    }

    if (!BOT_TOKEN || !CHAT_ID) {
      return res.status(500).json({ success: false, error: "Telegram environment variables are not configured" });
    }

    const report = req.body || {};
    if (!report.period || !report.totals || !Array.isArray(report.modules) || !Array.isArray(report.todayOperators)) {
      return res.status(400).json({ success: false, error: "Invalid hourly report payload" });
    }

    const svg = buildReportSvg(report);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const caption = `R&R Team • Hourly performance\n${String(report.period).slice(0, 100)}\nTotal scanned: ${safeCount(report.totals.overall)}`;

    const form = new FormData();
    form.append("chat_id", CHAT_ID);
    form.append("caption", caption.slice(0, 1000));
    form.append("photo", new Blob([png], { type: "image/png" }), "rr-team-hourly-performance.png");

    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`,
      { method: "POST", body: form }
    );
    const telegramData = await telegramResponse.json();

    if (!telegramResponse.ok || !telegramData.ok) {
      console.error("Telegram photo delivery failed:", telegramData.description || telegramResponse.status);
      return res.status(502).json({ success: false, error: telegramData.description || "Telegram photo delivery failed" });
    }

    return res.json({ success: true, photo: true });
  } catch (error) {
    console.error("Hourly report photo error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to create or send hourly report photo" });
  }
});


app.post("/api/daily-report", async (req, res) => {
  try {
    if (!isValidReportSecret(req.headers["x-report-secret"])) {
      return res.status(401).json({ success: false, error: "Unauthorized report request" });
    }
    if (!BOT_TOKEN || !CHAT_ID) {
      return res.status(500).json({ success: false, error: "Telegram environment variables are not configured" });
    }
    const report = req.body || {};
    if (!report.dateLabel || !report.totals || !Array.isArray(report.modules) || !Array.isArray(report.todayOperators)) {
      return res.status(400).json({ success: false, error: "Invalid daily report payload" });
    }
    const svg = buildDailyReportSvg(report);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const caption = "R&R Team • Daily performance report\n" + String(report.dateLabel).slice(0, 100) + "\nAchievement: " + dailyPercent(report.totals.achievement) + "%";
    const form = new FormData();
    form.append("chat_id", CHAT_ID);
    form.append("caption", caption.slice(0, 1000));
    form.append("photo", new Blob([png], { type: "image/png" }), "rr-team-daily-performance.png");
    const telegramResponse = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendPhoto", { method: "POST", body: form });
    const telegramData = await telegramResponse.json();
    if (!telegramResponse.ok || !telegramData.ok) {
      console.error("Telegram daily photo delivery failed:", telegramData.description || telegramResponse.status);
      return res.status(502).json({ success: false, error: telegramData.description || "Telegram daily photo delivery failed" });
    }
    return res.json({ success: true, photo: true });
  } catch (error) {
    console.error("Daily report photo error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to create or send daily report photo" });
  }
});

// Existing text logging endpoint is retained for current frontend/login tracking.
app.post("/api/log", async (req, res) => {
  try {
    const message = String(req.body?.message || "").trim();

    if (!message) {
      return res.status(400).json({ success: false, error: "No message provided" });
    }

    if (message.length > 4096) {
      return res.status(413).json({
        success: false,
        error: "Telegram message exceeds 4096 characters"
      });
    }

    if (!BOT_TOKEN || !CHAT_ID) {
      return res.status(500).json({
        success: false,
        error: "Telegram environment variables are not configured"
      });
    }

    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: CHAT_ID, text: message })
      }
    );

    const telegramData = await telegramResponse.json();

    if (!telegramResponse.ok || !telegramData.ok) {
      return res.status(502).json({
        success: false,
        error: telegramData.description || "Telegram delivery failed"
      });
    }

    return res.json({ success: true });
  } catch (error) {
    console.error("Telegram log error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to send Telegram message" });
  }
});


/************************************************************
 * TELEGRAM COMMAND CENTRE
 * Incoming commands are private-chat and admin-ID restricted.
 * Existing hourly/daily photo and website logging routes remain.
 ************************************************************/
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL ||
  "https://script.google.com/macros/s/AKfycbwKXUz5jh8Nmmj2euxU0mp9X-_pxZMaXNNEghelnlXIKZg_yLgk16OGGNwew6WAbf_E1g/exec";
const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || "";
const TELEGRAM_ADMIN_IDS = new Set(
  String(process.env.TELEGRAM_ADMIN_IDS || "")
    .split(",").map((value) => value.trim()).filter(Boolean)
);
const processedTelegramUpdates = new Set();
const savyaMessageQueue = [];
let savyaMessageSequence = Date.now() * 1000;
const SAVYA_MESSAGE_TTL_MS = 24 * 60 * 60 * 1000;
const SAVYA_MESSAGE_MAX_QUEUE = 100;

function getSavyaOnlineStatus() {
  const savya = Array.from(monitorState.operators.values())
    .find((item) => String(item.name || "").trim().toUpperCase() === "SAVYA");
  if (!savya || savya.loggedOutAt) return { online: false, operator: savya || null };
  const lastSeen = Number(savya.presenceAt || savya.lastSeenAt || 0);
  const activeState = String(savya.activityState || "").toUpperCase();
  const online = Boolean(lastSeen && Date.now() - lastSeen <= 45000 &&
    activeState !== "PAGE_HIDDEN" && activeState !== "LOGGED_OUT");
  return { online, operator: savya };
}

function queueSavyaMessage(message, senderId) {
  const now = Date.now();
  while (savyaMessageQueue.length && now - savyaMessageQueue[0].createdAt > SAVYA_MESSAGE_TTL_MS) {
    savyaMessageQueue.shift();
  }
  const item = {
    id: ++savyaMessageSequence,
    target: "SAVYA",
    text: String(message || "").trim().slice(0, 1500),
    createdAt: now,
    senderId: String(senderId || "")
  };
  savyaMessageQueue.push(item);
  while (savyaMessageQueue.length > SAVYA_MESSAGE_MAX_QUEUE) savyaMessageQueue.shift();
  return item;
}

app.get("/api/messages/savya", (req, res) => {
  const operator = String(req.query.operator || "").trim().toUpperCase();
  if (operator !== "SAVYA") return res.status(403).json({ success: false, error: "Not authorized for this message stream" });
  // Deliver queued messages whenever SAVYA's authenticated page polls.
  // Do not make delivery depend on JARVIS presence telemetry being current.
  const presence = getSavyaOnlineStatus();
  const since = Math.max(0, Number(req.query.since) || 0);
  const now = Date.now();
  while (savyaMessageQueue.length && now - savyaMessageQueue[0].createdAt > SAVYA_MESSAGE_TTL_MS) {
    savyaMessageQueue.shift();
  }
  const messages = savyaMessageQueue
    .filter((item) => item.id > since && item.target === "SAVYA")
    .map(({ id, text, createdAt }) => ({ id, text, createdAt }));
  return res.json({ success: true, online: true, messages });
});

let monitorIdleMinutes = Math.max(1, Number(process.env.MONITOR_IDLE_MINUTES) || 15);
let monitorErrorThreshold = Math.max(2, Number(process.env.MONITOR_ERROR_THRESHOLD) || 3);
let monitorErrorWindowMinutes = Math.max(1, Number(process.env.MONITOR_ERROR_WINDOW_MINUTES) || 10);
const monitorState = {
  operators: new Map(),
  errors: new Map(),
  lastScanAt: 0,
  lastEventAt: 0,
  eventCounts: { login: 0, scan_success: 0, scan_error: 0, logout: 0, heartbeat: 0, lr_completed: 0 },
  idleAlertSent: false
};
let lastRenderHealthAlertAt = 0;

// PostgreSQL is the durable store for JARVIS monitoring. The service remains
// operational without DATABASE_URL, but monitoring history then stays in memory.
const monitorPool = null;
const monitorDatabaseStatus = {
  configured: Boolean(monitorPool),
  connected: false,
  lastError: null,
  lastConnectedAt: null
};
const persistedPresenceSignatures = new Map();
let lastDatabaseAttemptAt = 0;

const JARVIS_SHEETS_URL = String(process.env.JARVIS_SHEETS_URL || "").trim();
const JARVIS_SECRET = String(process.env.JARVIS_SECRET || "").trim();
const jarvisSheetsStatus = {
  configured: Boolean(JARVIS_SHEETS_URL && JARVIS_SECRET),
  connected: false,
  lastError: null,
  lastConnectedAt: null
};

async function postJarvisSheets(type, fields = {}) {
  if (!jarvisSheetsStatus.configured) return { success: false, error: "Google Sheets connection is not configured" };
  const response = await fetch(JARVIS_SHEETS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...fields, type, secret: JARVIS_SECRET }),
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); }
  catch (_error) { throw new Error("Google Apps Script returned a non-JSON response"); }
  if (!response.ok || !data.success) throw new Error(data.error || ("Google Sheets API HTTP " + response.status));
  jarvisSheetsStatus.connected = true;
  jarvisSheetsStatus.lastError = null;
  jarvisSheetsStatus.lastConnectedAt = new Date().toISOString();
  return data;
}

async function initializeJarvisSheets() {
  if (!jarvisSheetsStatus.configured) return;
  const response = await fetch(JARVIS_SHEETS_URL, { signal: AbortSignal.timeout(12000) });
  const body = await response.json();
  if (!response.ok || body.success !== true || body.status !== "ONLINE") {
    throw new Error("Google Sheets API health check failed");
  }
  jarvisSheetsStatus.connected = true;
  jarvisSheetsStatus.lastError = null;
  jarvisSheetsStatus.lastConnectedAt = new Date().toISOString();
  console.log("JARVIS Google Sheets database API connected.");
}

function indiaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

function dateToMillis(value) {
  return value ? new Date(value).getTime() : 0;
}

async function initializeMonitoringDatabase() {
  if (!monitorPool) return;
  lastDatabaseAttemptAt = Date.now();
  await monitorPool.query(`
    CREATE TABLE IF NOT EXISTS jarvis_operator_state (
      operator TEXT PRIMARY KEY,
      module TEXT NOT NULL DEFAULT 'UNKNOWN',
      login_at TIMESTAMPTZ,
      last_seen_at TIMESTAMPTZ,
      last_scan_at TIMESTAMPTZ,
      scans_today BIGINT NOT NULL DEFAULT 0,
      scans_date DATE,
      errors INTEGER NOT NULL DEFAULT 0,
      logged_out_at TIMESTAMPTZ,
      presence_at TIMESTAMPTZ,
      activity_state TEXT,
      page TEXT,
      typing_since TIMESTAMPTZ,
      idle_since TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS jarvis_monitor_events (
      id BIGSERIAL PRIMARY KEY,
      event_type TEXT NOT NULL,
      operator TEXT NOT NULL,
      module TEXT NOT NULL DEFAULT 'UNKNOWN',
      state TEXT,
      page TEXT,
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS jarvis_monitor_events_time_idx
      ON jarvis_monitor_events (occurred_at DESC);
    CREATE INDEX IF NOT EXISTS jarvis_monitor_events_operator_idx
      ON jarvis_monitor_events (operator, occurred_at DESC);
    CREATE TABLE IF NOT EXISTS jarvis_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const settings = await monitorPool.query(
    "SELECT setting_key, setting_value FROM jarvis_settings"
  );
  for (const row of settings.rows) {
    if (row.setting_key === "idle_minutes") {
      const value = Number(row.setting_value);
      if (Number.isInteger(value) && value >= 1 && value <= 240) monitorIdleMinutes = value;
    } else if (row.setting_key === "error_threshold") {
      const value = Number(row.setting_value);
      if (Number.isInteger(value) && value >= 2 && value <= 20) monitorErrorThreshold = value;
    } else if (row.setting_key === "error_window_minutes") {
      const value = Number(row.setting_value);
      if (Number.isInteger(value) && value >= 1 && value <= 120) monitorErrorWindowMinutes = value;
    }
  }

  const states = await monitorPool.query("SELECT * FROM jarvis_operator_state");
  const todayKey = indiaDateKey();
  for (const row of states.rows) {
    const sameDay = row.scans_date && String(row.scans_date).slice(0, 10) === todayKey;
    const item = {
      name: row.operator,
      module: row.module || "UNKNOWN",
      loginAt: dateToMillis(row.login_at),
      lastSeenAt: dateToMillis(row.last_seen_at),
      lastScanAt: dateToMillis(row.last_scan_at),
      scansToday: sameDay ? Number(row.scans_today || 0) : 0,
      scansDate: todayKey,
      errors: Number(row.errors || 0),
      loggedOutAt: dateToMillis(row.logged_out_at),
      presenceAt: dateToMillis(row.presence_at),
      activityState: row.activity_state || undefined,
      page: row.page || "Unknown",
      typingSince: dateToMillis(row.typing_since),
      idleSince: dateToMillis(row.idle_since)
    };
    monitorState.operators.set(item.name, item);
    if (item.activityState) {
      persistedPresenceSignatures.set(item.name.toLowerCase(),
        [item.activityState, item.module, item.page].join("|"));
    }
    if (item.lastScanAt > monitorState.lastScanAt) monitorState.lastScanAt = item.lastScanAt;
  }

  const counts = await monitorPool.query(`
    SELECT event_type, COUNT(*)::int AS total
    FROM jarvis_monitor_events
    WHERE occurred_at >= (date_trunc('day', NOW() AT TIME ZONE 'Asia/Kolkata')
                          AT TIME ZONE 'Asia/Kolkata')
    GROUP BY event_type
  `);
  for (const row of counts.rows) {
    if (row.event_type === "scan_success") monitorState.eventCounts.scan_success = row.total;
    else if (row.event_type === "scan_error") monitorState.eventCounts.scan_error = row.total;
    else if (row.event_type === "login") monitorState.eventCounts.login = row.total;
    else if (row.event_type === "logout") monitorState.eventCounts.logout = row.total;
    else if (row.event_type === "lr_completed") monitorState.eventCounts.lr_completed = row.total;
  }

  monitorDatabaseStatus.connected = true;
  monitorDatabaseStatus.lastError = null;
  monitorDatabaseStatus.lastConnectedAt = new Date().toISOString();
  console.log("JARVIS PostgreSQL persistence connected; restored", states.rowCount, "operators.");
}

async function saveJarvisSetting(key, value) {
  if (jarvisSheetsStatus.configured) {
    try {
      await postJarvisSheets("setting", { settingKey: key, settingValue: String(value) });
    } catch (error) {
      jarvisSheetsStatus.connected = false;
      jarvisSheetsStatus.lastError = String(error.message || error).slice(0, 250);
      console.error("JARVIS Google Sheets setting save failed:", jarvisSheetsStatus.lastError);
    }
    return;
  }
  if (!monitorPool || !monitorDatabaseStatus.connected) return;
  try {
    await monitorPool.query(
      `INSERT INTO jarvis_settings (setting_key, setting_value)
       VALUES ($1, $2)
       ON CONFLICT (setting_key) DO UPDATE
       SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`,
      [key, String(value)]
    );
  } catch (error) {
    monitorDatabaseStatus.connected = false;
    monitorDatabaseStatus.lastError = String(error.message || error).slice(0, 250);
    console.error("JARVIS setting persistence failed:", monitorDatabaseStatus.lastError);
  }
}

async function persistMonitoringEvent(event, result) {
  if (!result.accepted) return;
  if (jarvisSheetsStatus.configured) {
    const operator = cleanOperator(event.operator || event.user || event.name);
    const current = monitorState.operators.get(operator);
    if (!current) return;
    const type = String(event.type || event.action || "").toLowerCase().replace(/[ -]/g, "_");
    const isLogout = ["logout", "user_logout", "session_end"].includes(type);
    const presence = type === "presence" || isLogout;
    const signature = [event.state || "", event.module || "", event.page || ""].join("|");
    let eventType = null;
    if (["scan", "scan_success", "submission_success", "scan_submitted"].includes(type)) eventType = "scan_success";
    else if (["scan_error", "submission_error", "error"].includes(type)) eventType = "scan_error";
    else if (["login", "user_login", "session_start"].includes(type)) eventType = "login";
    else if (["logout", "user_logout", "session_end"].includes(type)) eventType = "logout";
    else if (["lr_completed", "lr_complete", "completed_lr"].includes(type)) eventType = "lr_completed";
    else if (type === "serial_entry") eventType = String(event.entryMode || "").toLowerCase() === "scanner" ? "serial_scanner" : "serial_manual";
    else if (presence && persistedPresenceSignatures.get(operator.toLowerCase()) !== signature) {
      eventType = "presence_" + String(event.state || "focused").toLowerCase();
      persistedPresenceSignatures.set(operator.toLowerCase(), signature);
    }
    const fields = {
      operator: current.name,
      module: current.module || "UNKNOWN",
      page: current.page || "Unknown",
      state: current.activityState || event.state || "",
      dailyScanCount: Number(current.scansToday || 0),
      errorCount: Number(current.errors || 0),
      idleSeconds: current.idleSince ? Math.floor((Date.now() - current.idleSince) / 1000) : 0,
      eventType: eventType || type || "monitor_event",
      details: type === "serial_entry" ? ("durationMs=" + Math.max(0, Math.min(60000, Number(event.durationMs) || 0)) + ";charCount=" + Math.max(0, Math.min(100, Number(event.charCount) || 0))) : ""
    };
    try {
      if (presence) await postJarvisSheets("presence", fields);
      if (eventType) await postJarvisSheets("event", fields);
    } catch (error) {
      jarvisSheetsStatus.connected = false;
      jarvisSheetsStatus.lastError = String(error.message || error).slice(0, 250);
      console.error("JARVIS Google Sheets persistence failed:", jarvisSheetsStatus.lastError);
      throw new Error("Google Sheets save failed: " + jarvisSheetsStatus.lastError);
    }
    return;
  }
  if (!monitorPool || !monitorDatabaseStatus.connected) return;
  const operator = cleanOperator(event.operator || event.user || event.name);
  const current = monitorState.operators.get(operator);
  if (!current) return;
  const toDate = (value) => value ? new Date(value) : null;
  const scanDate = current.scansDate || indiaDateKey();
  await monitorPool.query(`
    INSERT INTO jarvis_operator_state
      (operator, module, login_at, last_seen_at, last_scan_at, scans_today, scans_date,
       errors, logged_out_at, presence_at, activity_state, page, typing_since, idle_since, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8,$9,$10,$11,$12,$13,$14,NOW())
    ON CONFLICT (operator) DO UPDATE SET
      module=EXCLUDED.module, login_at=EXCLUDED.login_at, last_seen_at=EXCLUDED.last_seen_at,
      last_scan_at=EXCLUDED.last_scan_at, scans_today=EXCLUDED.scans_today,
      scans_date=EXCLUDED.scans_date, errors=EXCLUDED.errors, logged_out_at=EXCLUDED.logged_out_at,
      presence_at=EXCLUDED.presence_at, activity_state=EXCLUDED.activity_state,
      page=EXCLUDED.page, typing_since=EXCLUDED.typing_since, idle_since=EXCLUDED.idle_since,
      updated_at=NOW()
  `, [
    current.name, current.module || "UNKNOWN", toDate(current.loginAt), toDate(current.lastSeenAt),
    toDate(current.lastScanAt), Number(current.scansToday || 0), scanDate, Number(current.errors || 0),
    toDate(current.loggedOutAt), toDate(current.presenceAt), current.activityState || null,
    current.page || null, toDate(current.typingSince), toDate(current.idleSince)
  ]);

  const type = String(event.type || event.action || "").toLowerCase().replace(/[ -]/g, "_");
  let eventType = null;
  if (["scan", "scan_success", "submission_success", "scan_submitted"].includes(type)) eventType = "scan_success";
  else if (["scan_error", "submission_error", "error"].includes(type)) eventType = "scan_error";
  else if (["login", "user_login", "session_start"].includes(type)) eventType = "login";
  else if (["logout", "user_logout", "session_end"].includes(type)) eventType = "logout";
  else if (["lr_completed", "lr_complete", "completed_lr"].includes(type)) eventType = "lr_completed";
  else if (type === "presence") {
    const signature = [event.state || "", event.module || "", event.page || ""].join("|");
    const key = operator.toLowerCase();
    if (persistedPresenceSignatures.get(key) !== signature) {
      eventType = "presence_" + String(event.state || "focused").toLowerCase();
      persistedPresenceSignatures.set(key, signature);
    }
  }
  // Heartbeats are deliberately not written to the history table. They still
  // refresh the operator's durable last-seen state above.
  if (eventType) {
    await monitorPool.query(
      `INSERT INTO jarvis_monitor_events (event_type, operator, module, state, page)
       VALUES ($1,$2,$3,$4,$5)`,
      [eventType, operator, current.module || "UNKNOWN",
       event.state ? String(event.state).toUpperCase() : null, current.page || null]
    );
  }
}

function formatNumber(value) {
  return safeCount(value).toLocaleString("en-IN");
}


function jarvisSpeechConfigured() {
  return Boolean(JARVIS_SPEECH_URL && JARVIS_SPEECH_SECRET);
}

async function fetchTelegramVoiceFile(fileId) {
  const metaResponse = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/getFile?file_id=" + encodeURIComponent(fileId), { signal: AbortSignal.timeout(15000) });
  const meta = await metaResponse.json();
  if (!metaResponse.ok || !meta.ok || !meta.result?.file_path) throw new Error(meta.description || "Telegram could not locate the voice message");
  if (Number(meta.result.file_size || 0) > 20 * 1024 * 1024) throw new Error("Voice message is larger than 20 MB.");
  const fileResponse = await fetch("https://api.telegram.org/file/bot" + BOT_TOKEN + "/" + meta.result.file_path, { signal: AbortSignal.timeout(30000) });
  if (!fileResponse.ok) throw new Error("Unable to download the Telegram voice message");
  const audio = Buffer.from(await fileResponse.arrayBuffer());
  if (!audio.length || audio.length > 20 * 1024 * 1024) throw new Error("Voice message is empty or too large.");
  return audio;
}

async function transcribeJarvisVoice(audioBuffer) {
  if (!jarvisSpeechConfigured()) throw new Error("The free JARVIS speech service is not connected.");
  const form = new FormData();
  form.append("file", new Blob([audioBuffer], { type: "audio/ogg" }), "telegram-voice.ogg");
  const response = await fetch(JARVIS_SPEECH_URL + "/transcribe", {
    method: "POST", headers: { "x-jarvis-speech-secret": JARVIS_SPEECH_SECRET }, body: form,
    signal: AbortSignal.timeout(300000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || data.error || "Speech recognition failed (HTTP " + response.status + ")");
  return String(data.text || "").trim();
}

async function sendJarvisVoice(chatId, text, language) {
  if (!jarvisSpeechConfigured()) throw new Error("The free JARVIS speech service is not connected.");
  const response = await fetch(JARVIS_SPEECH_URL + "/synthesize", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-jarvis-speech-secret": JARVIS_SPEECH_SECRET },
    body: JSON.stringify({ text: String(text).slice(0, 1000), language: language === "kn" ? "kn" : "en" }),
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error("Free voice generation failed (HTTP " + response.status + "): " + (await response.text().catch(() => "")).slice(0, 200));
  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length) throw new Error("Speech service returned empty audio.");
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("voice", new Blob([audio], { type: "audio/ogg" }), "jarvis-reply.ogg");
  const sent = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendVoice", { method: "POST", body: form, signal: AbortSignal.timeout(30000) });
  const data = await sent.json().catch(() => ({}));
  if (!sent.ok || !data.ok) throw new Error(data.description || "Telegram voice delivery failed");
}

async function sendJarvisReply(chatId, message, language, voiceReply) {
  const reply = String(message || "").trim().slice(0, 3900);
  if (reply) await sendTelegramText(chatId, "🤖 JARVIS\n\n" + reply);
  if (voiceReply && reply && jarvisSpeechConfigured()) {
    try { await sendJarvisVoice(chatId, reply, language); }
    catch (error) {
      console.error("JARVIS voice reply failed:", String(error.message || error).slice(0, 300));
      await sendTelegramText(chatId, (language === "kn" ? "ಧ್ವನಿ ಉತ್ತರ ವಿಫಲವಾಗಿದೆ: " : "Voice reply failed: ") + String(error.message || error).slice(0, 500));
    }
  }
}

async function handleTelegramVoiceMessage(message, chatId) {
  if (!jarvisSpeechConfigured()) {
    await sendTelegramText(chatId, "🎙️ Free JARVIS voice service is not connected yet. Text chat is still available.");
    return;
  }
  const voice = message.voice;
  if (!voice?.file_id) return;
  if (Number(voice.duration || 0) > 120) {
    await sendTelegramText(chatId, "Please send a voice message shorter than 2 minutes.");
    return;
  }
  await sendTelegramText(chatId, "🎙️ JARVIS is listening...");
  try {
    const audio = await fetchTelegramVoiceFile(voice.file_id);
    const transcript = await transcribeJarvisVoice(audio);
    if (!transcript) {
      await sendTelegramText(chatId, "I couldn't hear clear speech. Please try again, closer to the microphone.");
      return;
    }
    await sendTelegramText(chatId, "📝 I heard: " + transcript.slice(0, 3000));
    await answerJarvisQuestion(chatId, message.from.id, transcript, { voiceReply: true });
  } catch (error) {
    console.error("JARVIS voice input failed:", String(error.message || error).slice(0, 300));
    await sendTelegramText(chatId, "Voice recognition is temporarily unavailable. You can still type your question. " + String(error.message || error).slice(0, 180));
  }
}

async function sendTelegramText(chatId, message) {
  const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: String(message).slice(0, 4000),
      disable_web_page_preview: true
    })
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.description || "Telegram message delivery failed");
}


function monitoringAdminChatId() {
  return CHAT_ID;
}

async function sendMonitorAlert(message) {
  if (!BOT_TOKEN || !monitoringAdminChatId()) return;
  try {
    await sendTelegramText(monitoringAdminChatId(), "🚨 R&R TEAM MONITORING ALERT\n" + message);
  } catch (error) {
    console.error("Monitoring alert delivery failed:", error.message);
  }
}

function cleanOperator(value) {
  return String(value || "Unknown").trim().slice(0, 64) || "Unknown";
}

async function recordMonitoringEventInMemory(event) {
  const type = String(event.type || event.action || "").toLowerCase().replace(/[ -]/g, "_");
  const operator = cleanOperator(event.operator || event.user || event.name);
  const moduleName = String(event.module || "UNKNOWN").toUpperCase().slice(0, 8);
  const now = Date.now();
  monitorState.lastEventAt = now;
  const eventBucket = ["scan", "scan_success", "submission_success", "scan_submitted"].includes(type) ? "scan_success"
    : (["scan_error", "submission_error", "error"].includes(type) ? "scan_error"
    : (["login", "user_login", "session_start"].includes(type) ? "login"
    : (["logout", "user_logout", "session_end"].includes(type) ? "logout"
    : (["heartbeat", "activity"].includes(type) ? "heartbeat"
    : (["lr_completed", "lr_complete", "completed_lr"].includes(type) ? "lr_completed" : null)))));
  if (eventBucket) monitorState.eventCounts[eventBucket] = (monitorState.eventCounts[eventBucket] || 0) + 1;

  if (type === "login" || type === "user_login" || type === "session_start") {
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: now, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    current.loginAt = now;
    current.loggedOutAt = 0;
    current.lastSeenAt = now;
    current.module = moduleName;
    monitorState.operators.set(operator, current);
    return { accepted: true, type: "login" };
  }

  if (["scan", "scan_success", "submission_success", "scan_submitted"].includes(type)) {
    monitorState.lastScanAt = now;
    monitorState.idleAlertSent = false;
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: now, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    current.lastSeenAt = now;
    current.lastScanAt = now;
    if (current.scansDate !== indiaDateKey()) { current.scansToday = 0; current.scansDate = indiaDateKey(); }
    current.scansToday += Math.max(1, safeCount(event.count) || 1);
    current.module = moduleName;
    current.errors = 0;
    monitorState.operators.set(operator, current);
    return { accepted: true, type: "scan_success" };
  }

  if (["scan_error", "submission_error", "error"].includes(type)) {
    const key = operator.toLowerCase();
    const cutoff = now - monitorErrorWindowMinutes * 60000;
    const previous = (monitorState.errors.get(key) || []).filter((time) => time >= cutoff);
    previous.push(now);
    monitorState.errors.set(key, previous);
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: now, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    current.lastSeenAt = now;
    current.errors = previous.length;
    current.module = moduleName;
    monitorState.operators.set(operator, current);
    if (previous.length === monitorErrorThreshold) {
      await sendMonitorAlert("Repeated scanner errors detected.\nOperator: " + operator +
        "\nModule: " + moduleName + "\nErrors: " + previous.length + " within " +
        monitorErrorWindowMinutes + " minutes" +
        (event.message ? "\nLast error: " + String(event.message).slice(0, 250) : ""));
    }
    return { accepted: true, type: "scan_error", errorCount: previous.length };
  }

  if (["lr_completed", "lr_complete", "completed_lr"].includes(type)) {
    await sendMonitorAlert("LR COMPLETED\nLR Number: " +
      String(event.lr || event.lrNumber || "Unknown").slice(0, 80) +
      "\nModule: " + moduleName +
      (event.item ? "\nItem: " + String(event.item).slice(0, 60) : "") +
      (event.operator ? "\nReported by: " + operator : ""));
    return { accepted: true, type: "lr_completed" };
  }

  if (type === "logout" || type === "user_logout" || type === "session_end") {
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: 0, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    current.loggedOutAt = now;
    current.lastSeenAt = now;
    current.presenceAt = now;
    current.activityState = "LOGGED_OUT";
    current.module = moduleName;
    current.page = String(event.page || "Unknown").slice(0, 40);
    current.idleSince = 0;
    current.typingSince = 0;
    monitorState.operators.set(operator, current);
    return { accepted: true, type: "logout" };
  }

  if (type === "presence") {
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: now, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    const state = ["TYPING", "FOCUSED", "SCANNING", "IDLE", "PAGE_HIDDEN"].includes(String(event.state || "").toUpperCase())
      ? String(event.state).toUpperCase() : "FOCUSED";
    if (current.loggedOutAt) current.loginAt = now;
    current.loggedOutAt = 0;
    current.lastSeenAt = now;
    current.presenceAt = now;
    current.activityState = state;
    current.module = moduleName;
    current.page = String(event.page || "Scanner").slice(0, 40);
    if (state === "TYPING") current.typingSince = current.typingSince || now;
    else current.typingSince = 0;
    if (state === "IDLE" || state === "PAGE_HIDDEN") current.idleSince = current.idleSince || now;
    else current.idleSince = 0;
    monitorState.operators.set(operator, current);
    return { accepted: true, type: "presence", state };
  }

  if (type === "serial_entry") {
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: now, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    current.lastSeenAt = now;
    current.module = moduleName;
    current.activityState = String(event.entryMode || "").toLowerCase() === "scanner" ? "SCANNING" : "TYPING";
    current.presenceAt = now;
    current.page = String(event.page || "Scanner").slice(0, 40);
    monitorState.operators.set(operator, current);
    return { accepted: true, type: "serial_entry", entryMode: String(event.entryMode || "manual").toLowerCase() };
  }

  if (type === "heartbeat" || type === "activity") {
    const current = monitorState.operators.get(operator) || { name: operator, loginAt: now, lastSeenAt: now, lastScanAt: 0, scansToday: 0, module: moduleName, errors: 0 };
    current.lastSeenAt = now;
    current.module = moduleName;
    monitorState.operators.set(operator, current);
    return { accepted: true, type: "heartbeat" };
  }

  return { accepted: false, error: "Unsupported monitoring event type" };
}

async function recordMonitoringEvent(event) {
  const result = await recordMonitoringEventInMemory(event);
  if (result && result.accepted && (monitorPool || jarvisSheetsStatus.configured)) {
    try {
      await persistMonitoringEvent(event, result);
    } catch (error) {
      const message = String(error.message || error).slice(0, 250);
      if (jarvisSheetsStatus.configured) {
        jarvisSheetsStatus.connected = false;
        jarvisSheetsStatus.lastError = message;
      } else {
        monitorDatabaseStatus.connected = false;
        monitorDatabaseStatus.lastError = message;
      }
      console.error("JARVIS monitoring persistence failed:", message);
      throw error;
    }
  }
  return result;
}

async function getJarvisOperatorActivityFromSheets() {
  const stored = await postJarvisSheets("read", { view: "state" });
  const rows = Array.isArray(stored.operators) ? stored.operators : [];
  const now = Date.now();

  // A session is LOGGED OUT only when an explicit logout was recorded.
  // Missing heartbeats or old last-seen timestamps do not force logout.
  return rows
    .filter((row) => String(row.operator || "").trim())
    .map((row) => {
      const timestamp = dateToMillis(row.lastSeen || row.updatedAt);
      const ageSeconds = timestamp ? Math.max(0, Math.floor((now - timestamp) / 1000)) : null;
      const rawState = String(row.state || "UNKNOWN").toUpperCase();
      let status = "UNKNOWN";

      if (rawState === "LOGGED_OUT") status = "LOGGED OUT";
      else if (rawState === "IDLE") status = "IDLE";
      else if (rawState === "PAGE_HIDDEN") status = "PAGE HIDDEN";
      else if (rawState === "TYPING") status = "TYPING";
      else if (rawState === "SCANNING") status = "SCANNING";
      else if (rawState === "FOCUSED") status = "PAGE ACTIVE";
      else if (rawState === "ACTIVE") status = "PAGE ACTIVE";
      else if (rawState !== "UNKNOWN") status = rawState;

      return {
        name: String(row.operator).trim(),
        module: String(row.module || "UNKNOWN").toUpperCase(),
        page: row.page || "Unknown",
        status,
        activityState: rawState,
        idleSeconds: status === "IDLE" ? (Number(row.idleSeconds) || ageSeconds || 0) : 0,
        typingSeconds: 0,
        scansToday: Number(row.dailyScanCount) || 0,
        errors: Number(row.errorCount) || 0,
        lastActivityAt: row.lastSeen || row.updatedAt || null,
        minutesSinceActivity: ageSeconds === null ? null : Math.floor(ageSeconds / 60)      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function getOperatorActivity() {
  const now = Date.now();
  return Array.from(monitorState.operators.values()).map((item) => {
    const last = item.lastSeenAt || item.lastScanAt || item.loginAt;
    const ageMs = last ? Math.max(0, now - last) : null;
    let status = "IDLE";
    if (item.loggedOutAt) status = "LOGGED OUT";
    else if (item.activityState === "TYPING") status = "TYPING";
    else if (item.activityState === "SCANNING") status = "SCANNING";
    else if (item.activityState === "FOCUSED") status = "PAGE ACTIVE";
    else if (item.activityState === "IDLE") status = "IDLE";
    else if (item.activityState === "PAGE_HIDDEN") status = "PAGE HIDDEN";
    else if (item.lastScanAt) status = "SCANNING";
    else if (item.loginAt) status = "PAGE OPEN";
    return {
      name: item.name,
      module: item.module,
      page: item.page || "Unknown",
      scansToday: item.scansToday,
      errors: item.errors,
      status,
      activityState: item.activityState || "UNKNOWN",
      lastActivityAt: last ? new Date(last).toISOString() : null,
      idleSeconds: item.idleSince ? Math.floor((now - item.idleSince) / 1000) : (ageMs === null ? null : Math.floor(ageMs / 1000)),
      typingSeconds: item.typingSince ? Math.floor((now - item.typingSince) / 1000) : 0,
      minutesSinceActivity: ageMs === null ? null : Math.floor(ageMs / 60000)
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

async function runMonitoringChecks() {
  const now = Date.now();
  if (monitorPool && !monitorDatabaseStatus.connected && now - lastDatabaseAttemptAt >= 60000) {
    try { await initializeMonitoringDatabase(); }
    catch (error) {
      monitorDatabaseStatus.lastError = String(error.message || error).slice(0, 250);
      console.error("JARVIS PostgreSQL reconnect failed:", monitorDatabaseStatus.lastError);
    }
  }
  if (monitorState.lastScanAt &&
      now - monitorState.lastScanAt >= monitorIdleMinutes * 60000 &&
      !monitorState.idleAlertSent) {
    monitorState.idleAlertSent = true;
    await sendMonitorAlert("NO SCANNING ACTIVITY for at least " + monitorIdleMinutes +
      " minutes.\nLast successful scan: " +
      new Date(monitorState.lastScanAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }));
  }

  const publicUrl = process.env.RENDER_EXTERNAL_URL || "https://starkqr-oq7x.onrender.com";
  try {
    const response = await fetch(String(publicUrl).replace(/\/+$/, "") + "/healthz", {
      signal: AbortSignal.timeout(8000),
      headers: { "Cache-Control": "no-cache" }
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    lastRenderHealthAlertAt = 0;
  } catch (error) {
    if (!lastRenderHealthAlertAt || now - lastRenderHealthAlertAt > 10 * 60000) {
      lastRenderHealthAlertAt = now;
      await sendMonitorAlert("Render service health check failed: " + String(error.message || error).slice(0, 200));
    }
  }
}

async function getAppsScriptModule(action) {
  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set("action", action);
  url.searchParams.set("telegram", "1");
  url.searchParams.set("nocache", String(Date.now()));
  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("Apps Script timed out after 15 seconds (" + action + ").");
    }
    throw new Error("Apps Script connection failed (" + action + "): " + String(error.message || error).slice(0, 160));
  }
  if (!response.ok) throw new Error("Apps Script returned HTTP " + response.status + " (" + action + ").");
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); }
  catch (_error) { throw new Error("Apps Script did not return JSON (" + action + "). Check its web-app deployment."); }
  if (!data || data.success !== true) throw new Error(data && data.error ? data.error : "Apps Script dashboard data is unavailable (" + action + ").");
  return data;
}

function combineTelegramOperators(modules) {
  const totals = new Map();
  for (const module of modules) {
    const names = module && module.nameWise ? module.nameWise : {};
    for (const [rawName, rawCount] of Object.entries(names)) {
      const name = String(rawName || "Unknown").trim() || "Unknown";
      const key = name.toLowerCase();
      const existing = totals.get(key) || { name: name, scanned: 0 };
      existing.scanned += safeCount(rawCount);
      if (name.length > existing.name.length) existing.name = name;
      totals.set(key, existing);
    }
  }
  return Array.from(totals.values()).sort((a, b) =>
    b.scanned - a.scanned || a.name.localeCompare(b.name)
  );
}

function formatModuleMessage(name, data) {
  const required = safeCount(data.totalRequired);
  const scanned = safeCount(data.totalScanned);
  const pending = safeCount(data.totalPending);
  const today = safeCount(data.totalTodayScanned);
  const achievement = required ? (scanned / required * 100).toFixed(1) : "0.0";
  const operators = Object.entries(data.nameWise || {})
    .map(([operator, count]) => ({ operator: operator, count: safeCount(count) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
  const operatorText = operators.length
    ? operators.map((item, index) => (index + 1) + ". " + item.operator + ": " + formatNumber(item.count)).join("\n")
    : "No scans recorded today";
  return [
    "R&R TEAM • " + name + " PERFORMANCE",
    "Quantity required: " + formatNumber(required),
    "Total scanned: " + formatNumber(scanned),
    "Today scanned: " + formatNumber(today),
    "Pending: " + formatNumber(pending),
    "Achievement: " + achievement + "%",
    "",
    "TODAY'S OPERATORS",
    operatorText
  ].join("\n");
}

function jarvisFormatModule(module) {
  if (module.status !== "ONLINE") return module.module + ": ERROR — " + (module.error || "Dashboard data unavailable");
  const required = safeCount(module.required);
  const scanned = safeCount(module.scanned);
  const pending = safeCount(module.pending);
  const today = safeCount(module.today);
  const pct = required ? (scanned / required * 100).toFixed(1) : "0.0";
  return module.module + " — Scanned " + formatNumber(scanned) +
    " / Required " + formatNumber(required) + " (" + pct + "%), Pending " +
    formatNumber(pending) + ", Today " + formatNumber(today);
}

const jarvisConversationContexts = new Map();

function jarvisNormalizeQuestion(value) {
  let q = normalizeJarvisLanguageText(String(value || "").replace(/[’']/g, ""));
  const corrections = {
    "scannng": "scanning", "scaning": "scanning", "scannning": "scanning",
    "opreator": "operator", "operater": "operator", "opertor": "operator",
    "performnce": "performance", "perfromance": "performance",
    "pendng": "pending", "pendig": "pending", "actve": "active",
    "idel": "idle", "inactve": "inactive", "dashbord": "dashboard",
    "heath": "health", "sttaus": "status"
  };
  return q.split(" ").map((word) => corrections[word] || word).join(" ");
}

function jarvisHas(q, patterns) {
  return patterns.some((pattern) => pattern.test(q));
}

function classifyJarvisIntent(question, previous = {}) {
  const q = jarvisNormalizeQuestion(question);
  const moduleMatch = q.match(/\b(w2r|r2w|srn)\b/i);
  const module = moduleMatch ? moduleMatch[1].toUpperCase() : (previous.module || null);

  let intent = null;
  if (jarvisHas(q, [/\b(help|what can you do|how to ask|examples|capabilities)\b/])) intent = "help";
  else if (jarvisHas(q, [/\b(history|yesterday|previous|earlier|past events|event log|activity log|last hour|last 24 hours|last 7 days|this week)\b/])) intent = "history";
  else if (jarvisHas(q, [/\b(last scan|latest scan|most recent scan|when.*scan|recent scan)\b/])) intent = "last_scan";
  else if (jarvisHas(q, [/\b(typing|type|keying|entering|inputting)\b/])) intent = "typing";
  else if (jarvisHas(q, [/\b(logged out|logout|logged off|signed out|signed off|closed the tab|closed tab|left the system)\b/])) intent = "logged_out";
  else if (jarvisHas(q, [/\b(idle|inactive|away|not working|not active|no activity|stopped working|not scanning)\b/])) intent = "idle";
  else if (jarvisHas(q, [/\b(who|which|anyone|operators|operator|staff|team members|users)\b/]) &&
      jarvisHas(q, [/\b(active|working|online|scanning|busy|present|available)\b/])) intent = "active";
  else if (jarvisHas(q, [/\b(top operator|best operator|most scans|highest scans|operator ranking|operator performance|who scanned|scanned the most|operator wise|operator-wise)\b/])) intent = "operator_ranking";
  else if (jarvisHas(q, [/\b(slow|loading|latency|delay|taking time|takes long)\b/])) intent = "speed";
  else if (jarvisHas(q, [/\b(telegram|bot|message delivery|report delivery|webhook)\b/])) intent = "telegram";
  else if (jarvisHas(q, [/\b(website|site|server|render|health|database|google sheets|connection|connected|online|offline|down|system status|system working|not working|error|failed|problem|issue)\b/])) intent = "health";
  else if (jarvisHas(q, [/\b(pending|scanned|scan count|required|quantity|progress|performance|achievement|completion|report|dashboard|today total|overall|how many)\b/])) intent = "performance";

  // Short follow-up questions inherit the previous subject, while an explicit
  // new subject always wins.
  if (!intent && module && previous.intent) intent = previous.intent;
  if (!intent && previous.intent && /^(and|what about|how about|also|then|there|that|those)\b/.test(q)) {
    intent = previous.intent;
  }
  if (!intent && module) intent = "performance";
  return { intent: intent || "unknown", module, normalized: q };
}

function answerJarvisFromSnapshot(question, snapshot, previousContext = {}) {
  const classified = classifyJarvisIntent(question, previousContext);
  const intent = classified.intent;
  const moduleName = classified.module;
  const modules = snapshot.modules || [];
  const operators = snapshot.operatorPresence || [];
  const selected = moduleName && modules.find((m) => String(m.module).toUpperCase() === moduleName);
  const online = modules.filter((m) => m.status === "ONLINE").length;
  const failed = modules.filter((m) => m.status !== "ONLINE");
  const stateOf = (o) => String(o.status || o.activityState || "UNKNOWN").toUpperCase();
  const active = operators.filter((o) => ["SCANNING", "TYPING", "PAGE ACTIVE", "PAGE OPEN", "FOCUSED"].includes(stateOf(o)));
  const idle = operators.filter((o) => stateOf(o) === "IDLE");
  const loggedOut = operators.filter((o) => ["LOGGED OUT", "LOGGED_OUT"].includes(stateOf(o)));
  const typing = operators.filter((o) => stateOf(o) === "TYPING");
  const hidden = operators.filter((o) => ["PAGE HIDDEN", "PAGE_HIDDEN"].includes(stateOf(o)));

  const fmtPeople = (items) => items.length ? items.slice(0, 25).map((o) => {
    const state = stateOf(o);
    const seconds = state === "IDLE" ? Number(o.idleSeconds || 0) :
      (state === "TYPING" ? Number(o.typingSeconds || 0) : Number(o.minutesSinceActivity || 0) * 60);
    const duration = seconds > 0 ? " (" + Math.floor(seconds / 60) + "m " + (seconds % 60) + "s)" : "";
    return "• " + (o.name || "Unknown operator") + " — " + (o.module || "Unknown module") + " — " + state + duration;
  }).join("\n") : "No matching operator telemetry is currently available.";

  if (intent === "help") {
    return "JARVIS CAN HELP WITH\n\n" +
      "• Operator activity: who is active, idle, typing or away\n" +
      "• Scanning performance: W2R, R2W, SRN or combined totals\n" +
      "• Operator ranking: who scanned the most\n" +
      "• Monitoring history: recent events and yesterday's activity\n" +
      "• System health: Render, Google Sheets and dashboard connections\n" +
      "• Dashboard speed: checks module availability (not detailed timing yet)\n\n" +
      "You can ask naturally, for example: “Is anyone working in W2R?” or “How much is pending in R2W?”";
  }

  if (intent === "history") {
    if (!snapshot.historyConnected) return "MONITORING HISTORY IS UNAVAILABLE. The Google Sheets history read did not succeed. Check the JARVIS Sheets connection and Apps Script read permissions.";
    const history = snapshot.history || [];
    if (!history.length) return "No JARVIS monitoring events were recorded for the requested period.";
    return "JARVIS MONITORING HISTORY (latest first)\n\n" +
      history.slice(0, 25).map((item) =>
        "• " + item.at + " — " + item.operator + " — " + item.module +
        " — " + String(item.event || "").replace(/_/g, " ") +
        (item.state ? " (" + item.state + ")" : "") +
        (item.page ? " — " + item.page : "")
      ).join("\n");
  }

  if (intent === "active") {
    return "CURRENT OPERATOR ACTIVITY\n\n" + fmtPeople(active) +
      "\n\nTracked operators: " + operators.length +
      "\nNote: active means recent scanner-page activity, not necessarily a successful scan.";
  }
  if (intent === "logged_out") {
    if (snapshot.operatorPresenceReadError) {
      return "GOOGLE SHEETS OPERATOR STATUS UNAVAILABLE\\n\\nJARVIS could not read the Operator_State tab.\\nReason: " +
        snapshot.operatorPresenceReadError;
    }
    return "LOGGED-OUT OPERATORS\\n\\n" +
      (loggedOut.length ? fmtPeople(loggedOut) : (operators.length ? "No logged-out operators found in Google Sheets." : "No operator records found in Operator_State.")) +
      "\\n\\nTracked operator sessions: " + operators.length +
      "\\nSource: Google Sheets • Operator_State";
  }
  if (intent === "idle") {
    if (snapshot.operatorPresenceReadError) {
      return "GOOGLE SHEETS OPERATOR STATUS UNAVAILABLE\n\nJARVIS could not read the Operator_State tab.\nReason: " +
        snapshot.operatorPresenceReadError;
    }
    const idleText = idle.length
      ? fmtPeople(idle)
      : (operators.length ? "No idle operators found in Google Sheets." : "No operator records found in Operator_State.");
    return "IDLE / INACTIVE OPERATORS\n\n" + idleText +
      (hidden.length ? "\n\nPAGE HIDDEN / SWITCHED AWAY\n" + fmtPeople(hidden) : "") +
      "\n\nTracked operators: " + operators.length +
      "\nSource: Google Sheets • Operator_State" +
      "\nFreshness rule: no presence update for more than 45 seconds is reported as IDLE.";
  }
  if (intent === "last_scan") {
    const lastScan = snapshot.telemetry && snapshot.telemetry.lastScanAt;
    return lastScan
      ? "LAST SUCCESSFUL SCAN EVENT\n\n" + new Date(lastScan).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
      : "JARVIS has not received a successful scan event since this monitoring service started.";
  }
  if (intent === "typing") {
    return "OPERATORS TYPING IN SCANNER PAGES\n\n" + fmtPeople(typing) +
      "\n\nOnly typing activity metadata is monitored. Serial and LPN field contents are not collected.";
  }
  if (intent === "operator_ranking") {
    const totals = new Map();
    for (const mod of modules.filter((m) => m.status === "ONLINE")) {
      const entries = mod.operators && typeof mod.operators === "object" ? Object.entries(mod.operators) : [];
      for (const [name, qty] of entries) totals.set(name, (totals.get(name) || 0) + safeCount(qty));
    }
    const ranking = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 20);
    return ranking.length
      ? "OPERATOR SCAN RANKING (dashboard-reported totals)\n\n" + ranking.map((item, i) => (i + 1) + ". " + item[0] + " — " + formatNumber(item[1])).join("\n")
      : "Operator scan ranking is not available because the live dashboards returned no operator-wise totals.";
  }
  if (intent === "performance" && selected) return jarvisFormatModule(selected);
  if (intent === "performance" || intent === "unknown") {
    if (intent === "unknown") {
      return "I couldn't confidently identify what you want to know. You can ask about operator activity, idle time, typing, W2R/R2W/SRN performance, pending quantity, operator ranking, monitoring history or system health. Try rephrasing in one sentence.";
    }
    const totals = modules.filter((m) => m.status === "ONLINE");
    const required = totals.reduce((n, m) => n + safeCount(m.required), 0);
    const scanned = totals.reduce((n, m) => n + safeCount(m.scanned), 0);
    const pending = totals.reduce((n, m) => n + safeCount(m.pending), 0);
    const today = totals.reduce((n, m) => n + safeCount(m.today), 0);
    const pct = required ? (scanned / required * 100).toFixed(1) : "0.0";
    return "R&R TEAM LIVE PERFORMANCE\n\n" +
      "Modules connected: " + online + "/3" + (failed.length ? "\nModules with errors: " + failed.map((m) => m.module).join(", ") : "") +
      "\nRequired: " + formatNumber(required) + "\nScanned: " + formatNumber(scanned) +
      "\nToday: " + formatNumber(today) + "\nPending: " + formatNumber(pending) +
      "\nAchievement: " + pct + "%\n\n" + modules.map(jarvisFormatModule).join("\n\n");
  }
  if (intent === "health") {
    const db = snapshot.database || {};
    return "R&R TEAM SYSTEM HEALTH\n\nRender process: ONLINE (uptime " +
      Math.floor((snapshot.render && snapshot.render.uptimeSeconds || 0) / 60) + " minutes)\nTelegram bot: " +
      (snapshot.telegram && snapshot.telegram.configured ? "Configured" : "Not fully configured") +
      "\nGoogle Sheets database: " + (db.connected ? "CONNECTED" : (db.configured ? "CONFIGURED, CONNECTION NOT CONFIRMED" : "NOT CONFIGURED")) +
      "\nDashboard modules: " + online + "/3 connected" +
      (failed.length ? "\nErrors: " + failed.map((m) => m.module + " — " + m.error).join("\n") : "\nNo dashboard errors were returned in this check.") +
      "\nOperator telemetry: " + operators.length + " tracked.";
  }
  if (intent === "speed") {
    return "DASHBOARD RESPONSE CHECK\n\nRender process: ONLINE\nDashboard modules responding: " + online + "/3." +
      (failed.length ? "\nFailed modules: " + failed.map((m) => m.module + " — " + m.error).join("\n") :
        "\nAll three dashboard requests returned data.") +
      "\nExact page-load timings are not yet recorded, so this check cannot identify which individual page element is slow.";
  }
  if (intent === "telegram") {
    return "TELEGRAM STATUS\n\nBot configuration: " +
      (snapshot.telegram && snapshot.telegram.configured ? "Configured" : "Not fully configured") +
      "\nWebhook secret configured: " + (snapshot.telegram && snapshot.telegram.webhookConfigured ? "Yes" : "No") +
      "\nThis live check confirms configuration only; it does not prove a previous report was delivered.";
  }
  return "I couldn't confidently identify that request. Ask about operators, scanner performance, monitoring history or system health, and I'll check the available live data.";
}
async function answerJarvisQuestion(chatId, fromId, question, options = {}) {
  const language = detectJarvisLanguage(question);
  const smallTalk = jarvisSmallTalk(question, language);
  if (smallTalk) {
    await sendJarvisReply(chatId, smallTalk, language, Boolean(options.voiceReply));
    return;
  }
  await sendTelegramText(chatId, language === "kn"
    ? "🤖 JARVIS ಲೈವ್ R&R ತಂಡದ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದೆ..."
    : "🤖 JARVIS is checking live R&R Team systems...");
  const previousContext = jarvisConversationContexts.get(String(chatId)) || {};
  const classifiedQuestion = classifyJarvisIntent(question, previousContext);
  jarvisConversationContexts.set(String(chatId), {
    intent: classifiedQuestion.intent,
    module: classifiedQuestion.module
  });
  if (jarvisConversationContexts.size > 500) {
    const oldestKey = jarvisConversationContexts.keys().next().value;
    if (oldestKey !== undefined) jarvisConversationContexts.delete(oldestKey);
  }
  const labels = ["W2R", "R2W", "SRN"];
  const actions = ["dashboard", "r2w-dashboard", "srn-dashboard"];
  const settled = await Promise.allSettled(actions.map((action) => getAppsScriptModule(action)));
  const modules = settled.map((item, index) => item.status === "fulfilled"
    ? { module: labels[index], status: "ONLINE", required: safeCount(item.value.totalRequired),
        scanned: safeCount(item.value.totalScanned), pending: safeCount(item.value.totalPending),
        today: safeCount(item.value.totalTodayScanned), operators: item.value.nameWise || {} }
    : { module: labels[index], status: "ERROR", error: String(item.reason && item.reason.message || item.reason).slice(0, 180) });
  let operatorPresenceReadError = null;
  let operators = getOperatorActivity().map((item) => ({
    name: item.name, module: item.module, page: item.page, status: item.status,
    activityState: item.activityState, idleSeconds: item.idleSeconds, typingSeconds: item.typingSeconds,
    scansToday: item.scansToday, errors: item.errors,
    lastActivityAt: item.lastActivityAt, minutesSinceActivity: item.minutesSinceActivity
  }));

  // Idle questions must use the durable Google Sheets Operator_State records,
  // not Render's temporary in-memory operator map.
  if (["idle", "logged_out"].includes(classifiedQuestion.intent)) {
    try {
      if (!jarvisSheetsStatus.configured) {
        throw new Error("Google Sheets database is not configured on the Render service.");
      }
      operators = await getJarvisOperatorActivityFromSheets();
    } catch (error) {
      operatorPresenceReadError = String(error.message || error).slice(0, 250);
      operators = [];
      jarvisSheetsStatus.connected = false;
      jarvisSheetsStatus.lastError = operatorPresenceReadError;
    }
  }

  const liveSnapshot = {
    checkedAt: new Date().toISOString(),
    render: { status: "ONLINE", uptimeSeconds: Math.floor(process.uptime()) },
    telegram: { configured: Boolean(BOT_TOKEN && CHAT_ID), webhookConfigured: Boolean(TELEGRAM_WEBHOOK_SECRET) },
    modules,
    operatorPresence: operators,
    operatorPresenceReadError,
    operatorPresenceSource: ["idle", "logged_out"].includes(classifiedQuestion.intent) ? "Google Sheets Operator_State" : "Render memory",
    telemetry: {
      lastScanAt: monitorState.lastScanAt ? new Date(monitorState.lastScanAt).toISOString() : null,
      eventCounts: monitorState.eventCounts,
      idleAlertThresholdMinutes: monitorIdleMinutes
    },
    database: {
      configured: Boolean(jarvisSheetsStatus.configured),
      connected: Boolean(jarvisSheetsStatus.connected)
    }
  };
  if (jarvisSheetsStatus.configured && classifiedQuestion.intent === "history") {
    try {
      const normalizedQuestion = jarvisNormalizeQuestion(question);
      const period = /\byesterday\b/.test(normalizedQuestion) ? "yesterday"
        : (/\blast hour\b/.test(normalizedQuestion) ? "last_hour"
        : (/\blast 24 hours|today\b/.test(normalizedQuestion) ? "last_24_hours" : "7_days"));
      const stored = await postJarvisSheets("read", { view: "history", period, limit: 40 });
      liveSnapshot.history = Array.isArray(stored.history) ? stored.history.map((row) => ({
        event: row.eventType || row.event || "monitor_event",
        operator: row.operator || "Unknown",
        module: row.module || "UNKNOWN",
        state: row.state || "",
        page: row.page || "",
        at: row.timestamp || row.at || ""
      })) : [];
      liveSnapshot.historyConnected = true;
    } catch (error) {
      liveSnapshot.history = [];
      liveSnapshot.historyConnected = false;
      jarvisSheetsStatus.connected = false;
      jarvisSheetsStatus.lastError = String(error.message || error).slice(0, 250);
    }
  }
  const answer = localizeJarvisReply(answerJarvisFromSnapshot(question, liveSnapshot, previousContext), language);
  await sendJarvisReply(chatId, answer, language, Boolean(options.voiceReply));
}



/* =========================================================
   STARK QR TELEGRAM DEVICE-BOUND ACCESS APPROVAL
   Durable records are stored in the existing JARVIS Settings tab.
========================================================= */
const ACCESS_REQUEST_RATE = new Map();
const ACCESS_RECORD_CACHE = new Map();
const TELEGRAM_APPROVAL_EXEMPT_OPERATORS = new Set(["SAVYA", "SRT", "STARK", "SHARATH"]);

function accessDeviceHash(deviceId, operator) {
  if (!JARVIS_SECRET) throw new Error("JARVIS_SECRET is not configured");
  const identity = String(deviceId) + "|" + normalizeAccessOperator(operator);
  return createHmac("sha256", JARVIS_SECRET).update(identity).digest("hex");
}

function accessSettingName(deviceHash) {
  return "STARK_ACCESS_DEVICE_" + deviceHash;
}

function accessOperatorSettingName(operator) {
  if (!JARVIS_SECRET) throw new Error("JARVIS_SECRET is not configured");
  const normalized = normalizeAccessOperator(operator);
  const digest = createHmac("sha256", JARVIS_SECRET).update(normalized).digest("hex");
  return "STARK_ACCESS_OPERATOR_" + digest;
}

async function readAccessSettings() {
  const result = await postJarvisSheets("read", { view: "settings" });
  return result.settings || {};
}

async function readAccessRecord(deviceHash) {
  const cached = ACCESS_RECORD_CACHE.get(deviceHash);
  if (cached && cached.expiresAt > Date.now()) return cached.record;
  const settings = await readAccessSettings();
  const raw = settings[accessSettingName(deviceHash)]?.value || "";
  let record = null;
  if (raw) {
    try { record = JSON.parse(raw); } catch (_error) { record = null; }
  }
  ACCESS_RECORD_CACHE.set(deviceHash, { record, expiresAt: Date.now() + 4000 });
  return record;
}

async function readAccessOperatorPolicy(operator, settings = null) {
  const allSettings = settings || await readAccessSettings();
  const raw = allSettings[accessOperatorSettingName(operator)]?.value || "";
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (_error) { return null; }
}

async function revokeAccessOperatorDevices(operator, adminId) {
  const normalized = normalizeAccessOperator(operator);
  const settings = await readAccessSettings();
  let revoked = 0;
  for (const [key, setting] of Object.entries(settings)) {
    if (!key.startsWith("STARK_ACCESS_DEVICE_") || !setting?.value) continue;
    try {
      const record = JSON.parse(setting.value);
      if (normalizeAccessOperator(record.operator) !== normalized) continue;
      if (record.status !== "revoked") {
        record.status = "revoked";
        record.decidedAt = new Date().toISOString();
        record.decidedBy = String(adminId);
        await postJarvisSheets("setting", { setting: key, value: JSON.stringify(record) });
        revoked += 1;
      }
      if (record.deviceHash) ACCESS_RECORD_CACHE.delete(record.deviceHash);
    } catch (error) {
      throw new Error("Unable to revoke a device approval for " + normalized + ": " + String(error.message || error).slice(0, 120));
    }
  }
  return revoked;
}

async function writeAccessOperatorPolicy(operator, status, adminId) {
  const normalized = normalizeAccessOperator(operator);
  // Unblocking restores request access but never silently restores old browser approvals.
  if (status === "active") await revokeAccessOperatorDevices(normalized, adminId);
  await postJarvisSheets("setting", {
    setting: accessOperatorSettingName(normalized),
    value: JSON.stringify({ operator: normalized, status, updatedAt: new Date().toISOString(), updatedBy: String(adminId) })
  });
}

async function listManagedAccessUsers() {
  const settings = await readAccessSettings();
  const users = new Map();
  for (const [key, setting] of Object.entries(settings)) {
    if (!key.startsWith("STARK_ACCESS_DEVICE_") || !setting?.value) continue;
    try {
      const record = JSON.parse(setting.value);
      const operator = normalizeAccessOperator(record.operator);
      if (!operator) continue;
      const item = users.get(operator) || { operator, devices: 0, latestAt: "", latestStatus: "unknown" };
      item.devices += 1;
      if (!item.latestAt || String(record.createdAt || "") > item.latestAt) {
        item.latestAt = String(record.createdAt || "");
        item.latestStatus = String(record.status || "unknown").toLowerCase();
      }
      users.set(operator, item);
    } catch (_error) {}
  }
  for (const [key, setting] of Object.entries(settings)) {
    if (!key.startsWith("STARK_ACCESS_OPERATOR_") || !setting?.value) continue;
    try {
      const policy = JSON.parse(setting.value);
      const operator = normalizeAccessOperator(policy.operator);
      if (!operator) continue;
      const item = users.get(operator) || { operator, devices: 0, latestAt: "", latestStatus: "not requested" };
      item.policy = String(policy.status || "").toLowerCase();
      users.set(operator, item);
    } catch (_error) {}
  }
  return Array.from(users.values()).map((item) => ({
    ...item,
    status: item.policy === "blocked" ? "BLOCKED" : item.policy === "removed" ? "REMOVED" : item.latestStatus.toUpperCase()
  })).sort((a, b) => a.operator.localeCompare(b.operator));
}

async function writeAccessRecord(record) {
  await postJarvisSheets("setting", {
    setting: accessSettingName(record.deviceHash),
    value: JSON.stringify(record)
  });
  ACCESS_RECORD_CACHE.delete(record.deviceHash);
}

function normalizeAccessOperator(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toUpperCase().slice(0, 40);
}

function isTelegramApprovalExempt(operator) {
  return TELEGRAM_APPROVAL_EXEMPT_OPERATORS.has(normalizeAccessOperator(operator));
}

function validAccessDeviceId(value) {
  return /^[A-Za-z0-9-]{32,64}$/.test(String(value || ""));
}

async function sendAccessApprovalRequest(record) {
  if (!BOT_TOKEN || TELEGRAM_ADMIN_IDS.size === 0) {
    throw new Error("Telegram bot or TELEGRAM_ADMIN_IDS is not configured");
  }
  const text = [
    "🔐 STARK QR • NEW ACCESS REQUEST",
    "",
    "Operator: " + record.operator,
    "Request ID: " + record.requestId.slice(0, 8).toUpperCase(),
    "Device: Existing or new browser profile (fresh login approval required)",
    "Requested: " + new Date(record.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    "",
    "Approve only if you recognize this operator."
  ].join("\n");
  const reply_markup = {
    inline_keyboard: [[
      { text: "✅ APPROVE", callback_data: "stark_access|approve|" + record.requestId },
      { text: "❌ REJECT", callback_data: "stark_access|reject|" + record.requestId }
    ]]
  };
  const failures = [];
  for (const adminId of TELEGRAM_ADMIN_IDS) {
    try {
      const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: adminId, text, reply_markup }),
        signal: AbortSignal.timeout(12000)
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.description || "Telegram send failed");
    } catch (error) {
      failures.push(String(error.message || error));
    }
  }
  if (failures.length === TELEGRAM_ADMIN_IDS.size) {
    throw new Error("Could not notify any Telegram administrator: " + failures[0]);
  }
}

async function handleAccessApprovalCallback(callback) {
  const fromId = callback?.from?.id;
  const chatId = callback?.message?.chat?.id;
  const callbackId = callback?.id;
  const data = String(callback?.data || "");
  if (!callbackId) return;

  if (!TELEGRAM_ADMIN_IDS.has(String(fromId)) || callback?.message?.chat?.type !== "private") {
    await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/answerCallbackQuery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: callbackId, text: "Not authorized.", show_alert: true })
    });
    return;
  }

  const parts = data.split("|");
  if (parts.length !== 3 || parts[0] !== "stark_access" || !["approve", "reject"].includes(parts[1])) return;
  const decision = parts[1] === "approve" ? "approved" : "rejected";
  const requestId = parts[2];

  try {
    const settings = await readAccessSettings();
    let record = null;
    for (const item of Object.values(settings)) {
      if (!item?.value) continue;
      try {
        const candidate = JSON.parse(item.value);
        if (candidate.requestId === requestId) { record = candidate; break; }
      } catch (_error) {}
    }

    if (!record) throw new Error("This access request no longer exists.");
    if (record.status !== "pending") {
      await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/answerCallbackQuery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: callbackId, text: "Already " + record.status + ".", show_alert: true })
      });
      return;
    }

    record.status = decision;
    record.decidedAt = new Date().toISOString();
    record.decidedBy = String(fromId);
    await writeAccessRecord(record);

    const finalText = [
      decision === "approved" ? "✅ ACCESS APPROVED" : "❌ ACCESS REJECTED",
      "",
      "Operator: " + record.operator,
      "Request ID: " + requestId.slice(0, 8).toUpperCase(),
      "Device-bound approval: " + (decision === "approved" ? "Active on requesting browser profile" : "Not authorized")
    ].join("\n");

    await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/editMessageText", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, message_id: callback.message.message_id, text: finalText })
    });
    await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/answerCallbackQuery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: callbackId, text: "Access " + decision + "." })
    });
  } catch (error) {
    await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/answerCallbackQuery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: callbackId, text: String(error.message || error).slice(0, 180), show_alert: true })
    });
  }
}


async function handleTelegramCommand(message) {
  const chatId = message && message.chat && message.chat.id;
  const fromId = message && message.from && message.from.id;
  const chatType = message && message.chat && message.chat.type;
  const rawText = String(message && message.text || "").trim();
  if (!chatId || !fromId) return;
  const command = rawText ? rawText.split(/\s+/)[0].split("@")[0].toLowerCase() : "";

  // Safe setup command: reveals only the sender's own ID in a private chat.
  if (rawText && (command === "/id" || command === "/whoami" || command === "/start")) {
    if (chatType !== "private") {
      await sendTelegramText(chatId, "Please open a private chat with this bot and send /id.");
      return;
    }
    await sendTelegramText(chatId,
      "R&R Team Telegram Bot\nYour Telegram user ID: " + fromId +
      "\n\nSend this ID to the system administrator to enable admin commands."
    );
    return;
  }

  if (chatType !== "private") {
    await sendTelegramText(chatId, "For privacy, use the bot in a private chat.");
    return;
  }
  if (!TELEGRAM_ADMIN_IDS.has(String(fromId))) {
    await sendTelegramText(chatId, "Access restricted. Your Telegram account is not an authorized R&R Team admin.");
    return;
  }

  if (message.voice) {
    await handleTelegramVoiceMessage(message, chatId);
    return;
  }

  if (!rawText) return;
  if (command === "/savya") {
    const messageText = rawText.replace(/^\/savya(?:@\w+)?\s*/i, "").trim();
    if (!messageText) {
      await sendTelegramText(chatId, "Usage: /savya Your message for SAVYA");
      return;
    }
    const presence = getSavyaOnlineStatus();
    const queued = queueSavyaMessage(messageText, fromId);
    const deliveryStatus = presence.online
      ? "SAVYA is active. The message will appear in her STARK QR session shortly."
      : "SAVYA is currently offline. Your message is queued and will appear when she next opens STARK QR.";
    await sendTelegramText(chatId, "✓ Message queued for SAVYA.\n" + deliveryStatus + "\nMessage ID: " + queued.id);
    return;
  }
  if (!rawText.startsWith("/")) {
    await answerJarvisQuestion(chatId, fromId, rawText, { voiceReply: true });
    return;
  }

  if (command === "/users") {
    if (!jarvisSheetsStatus.configured || !JARVIS_SECRET) {
      await sendTelegramText(chatId, "❌ User management is unavailable. Check the existing JARVIS Google Sheets connection and JARVIS_SECRET in Render.");
      return;
    }
    const users = await listManagedAccessUsers();
    const lines = users.length
      ? users.slice(0, 45).map((user) => "• " + user.operator + " — " + user.status + " — " + user.devices + " device(s)" +
          (user.latestAt ? " — " + new Date(user.latestAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""))
      : ["No login users have requested access yet."];
    await sendTelegramText(chatId, "🔐 STARK QR • LOGIN USERS\n\n" + lines.join("\n") +
      (users.length > 45 ? "\n\nShowing first 45 of " + users.length + " users." : "") +
      "\n\nCommands: /logout NAME • /block NAME • /unblock NAME • /remove NAME");
    return;
  }

  if (["/block", "/unblock", "/remove", "/logout"].includes(command)) {
    if (!jarvisSheetsStatus.configured || !JARVIS_SECRET) {
      await sendTelegramText(chatId, "❌ User management is unavailable. Check the existing JARVIS Google Sheets connection and JARVIS_SECRET in Render.");
      return;
    }
    const operator = normalizeAccessOperator(rawText.includes(" ") ? rawText.slice(rawText.indexOf(" ") + 1) : "");
    if (!operator || operator.length < 2) {
      await sendTelegramText(chatId, "Usage: " + command + " OPERATOR NAME\nExample: " + command + " SAVYA");
      return;
    }
    if (command === "/logout") {
      const revoked = await revokeAccessOperatorDevices(operator, fromId);
      await sendTelegramText(chatId, "🚪 " + operator + " has been logged out of all registered browser sessions (" + revoked + " approval record(s) revoked). Their account remains active. They can log in again by submitting a new request and receiving fresh Telegram approval.");
      return;
    }
    const status = command === "/block" ? "blocked" : command === "/remove" ? "removed" : "active";
    await writeAccessOperatorPolicy(operator, status, fromId);
    const response = command === "/block"
      ? "⛔ " + operator + " is blocked. Existing approved sessions will fail their next access check, and new login requests will be denied."
      : command === "/remove"
      ? "🗑 " + operator + " has been removed from active access. Login requests and existing sessions are denied until an admin unblocks them."
      : "✅ " + operator + " is unblocked. They must submit a fresh login request and receive Telegram approval.";
    await sendTelegramText(chatId, response);
    return;
  }

  if (command === "/help") {
    await sendTelegramText(chatId, [
      "R&R TEAM • TELEGRAM COMMAND CENTRE",
      "",
      "/today — Combined W2R + R2W + SRN performance",
      "/w2r — W2R performance",
      "/r2w — R2W performance",
      "/srn — SRN performance",
      "/operators — Combined operator ranking today",
      "/health — Render and dashboard health",
      "/activity — Live operator activity and idle status",
      "/savya message — Send a floating message to SAVYA in STARK QR",
      "/users — List STARK QR login users and access status",
      "/block NAME — Block an operator from logging in",
      "/unblock NAME — Restore an operator's ability to request access",
      "/logout NAME — Log out all active browser sessions; account can request access again",
      "/remove NAME — Revoke an operator's access",
      "/monitor — Monitoring thresholds and last scan status",
      "/setidle 15 — Set no-scanning alert threshold",
      "/seterrors 3 10 — Set repeated-error threshold and window",
      "Send a voice note in English or Kannada — JARVIS replies with text and voice",
      "/help — Show commands"
    ].join("\n"));
    return;
  }
  if (command === "/today") {
    await sendTelegramText(chatId, "⏳ Fetching the live W2R + R2W + SRN report...");
    const labels = ["W2R", "R2W", "SRN"];
    const actions = ["dashboard", "r2w-dashboard", "srn-dashboard"];
    const settled = await Promise.allSettled(actions.map(getAppsScriptModule));
    const good = settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
    if (!good.length) {
      const errors = settled.map((item, index) => labels[index] + ": " + item.reason.message);
      await sendTelegramText(chatId, "❌ LIVE REPORT UNAVAILABLE\n\n" + errors.join("\n"));
      return;
    }
    const required = good.reduce((sum, item) => sum + safeCount(item.totalRequired), 0);
    const scanned = good.reduce((sum, item) => sum + safeCount(item.totalScanned), 0);
    const today = good.reduce((sum, item) => sum + safeCount(item.totalTodayScanned), 0);
    const pending = good.reduce((sum, item) => sum + safeCount(item.totalPending), 0);
    const achievement = required ? (scanned / required * 100).toFixed(1) : "0.0";
    const lines = [
      "R&R TEAM • LIVE OVERALL PERFORMANCE",
      settled.every((item) => item.status === "fulfilled") ? "Data status: All modules connected" : "⚠️ PARTIAL REPORT — one or more modules failed",
      "",
      "Quantity required: " + formatNumber(required),
      "Total scanned: " + formatNumber(scanned),
      "Today scanned: " + formatNumber(today),
      "Total pending: " + formatNumber(pending),
      "Achievement: " + achievement + "%",
      "",
      "MODULE BREAKDOWN"
    ];
    settled.forEach((item, index) => {
      lines.push(item.status === "fulfilled"
        ? labels[index] + ": " + formatNumber(item.value.totalScanned) + " scanned • " + formatNumber(item.value.totalPending) + " pending • Today " + formatNumber(item.value.totalTodayScanned)
        : labels[index] + ": ERROR — " + item.reason.message);
    });
    await sendTelegramText(chatId, lines.join("\n"));
    return;
  }

  if (command === "/w2r" || command === "/r2w" || command === "/srn") {
    const actions = { "/w2r": "dashboard", "/r2w": "r2w-dashboard", "/srn": "srn-dashboard" };
    const moduleName = command.slice(1).toUpperCase();
    await sendTelegramText(chatId, "⏳ Fetching live " + moduleName + " performance...");
    const data = await getAppsScriptModule(actions[command]);
    await sendTelegramText(chatId, formatModuleMessage(moduleName, data));
    return;
  }

  if (command === "/operators") {
    await sendTelegramText(chatId, "⏳ Fetching today's combined operator ranking...");
    const labels = ["W2R", "R2W", "SRN"];
    const actions = ["dashboard", "r2w-dashboard", "srn-dashboard"];
    const settled = await Promise.allSettled(actions.map(getAppsScriptModule));
    const modules = settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
    if (!modules.length) {
      await sendTelegramText(chatId, "❌ Operator report unavailable. All three dashboard requests failed:\n" +
        settled.map((item, index) => labels[index] + ": " + item.reason.message).join("\n"));
      return;
    }
    const operators = combineTelegramOperators(modules);
    const body = operators.length
      ? operators.slice(0, 20).map((item, index) =>
          (index + 1) + ". " + item.name + ": " + formatNumber(item.scanned)
        ).join("\n")
      : "No scans recorded today.";
    const failures = settled.map((item, index) => item.status === "rejected" ? labels[index] + ": " + item.reason.message : null).filter(Boolean);
    await sendTelegramText(chatId, "R&R TEAM • TODAY'S COMBINED OPERATOR RANKING\n" +
      (failures.length ? "⚠️ Partial data — " + failures.join(" | ") + "\n\n" : "\n") + body);
    return;
  }


  if (command === "/setidle") {
    const minutes = Number(rawText.split(/\s+/)[1]);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
      await sendTelegramText(chatId, "Usage: /setidle 15 (choose 1–240 minutes)");
      return;
    }
    monitorIdleMinutes = minutes;
    monitorState.idleAlertSent = false;
    await saveJarvisSetting("idle_minutes", minutes);
    await sendTelegramText(chatId, "No-scanning alert threshold is now " + minutes + " minutes. This setting lasts until Render restarts.");
    return;
  }

  if (command === "/seterrors") {
    const parts = rawText.split(/\s+/);
    const threshold = Number(parts[1]);
    const windowMinutes = Number(parts[2]);
    if (!Number.isInteger(threshold) || threshold < 2 || threshold > 20 ||
        !Number.isInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 120) {
      await sendTelegramText(chatId, "Usage: /seterrors 3 10 (2–20 errors within 1–120 minutes)");
      return;
    }
    monitorErrorThreshold = threshold;
    monitorErrorWindowMinutes = windowMinutes;
    monitorState.errors.clear();
    await saveJarvisSetting("error_threshold", threshold);
    await saveJarvisSetting("error_window_minutes", windowMinutes);
    await sendTelegramText(chatId, "Repeated-error alert set to " + threshold + " errors within " + windowMinutes + " minutes. This setting lasts until Render restarts.");
    return;
  }

  if (command === "/activity") {
    await sendTelegramText(chatId, "⏳ Checking operator activity and today's scan totals...");
    const labels = ["W2R", "R2W", "SRN"];
    const actions = ["dashboard", "r2w-dashboard", "srn-dashboard"];
    const settled = await Promise.allSettled(actions.map(getAppsScriptModule));
    const good = settled.filter((item) => item.status === "fulfilled").map((item) => item.value);
    const liveCounts = new Map(combineTelegramOperators(good).map((item) => [item.name.toLowerCase(), item.scanned]));
    const tracked = getOperatorActivity();
    const known = new Set(tracked.map((item) => item.name.toLowerCase()));
    const operators = tracked.map((item) => ({
      ...item,
      scansToday: liveCounts.get(item.name.toLowerCase()) ?? item.scansToday
    }));
    for (const [key, count] of liveCounts.entries()) {
      if (!known.has(key)) {
        const name = good.flatMap((module) => Object.entries(module.nameWise || {}))
          .find(([operator]) => String(operator).toLowerCase() === key)?.[0] || key;
        operators.push({ name, module: "TODAY", scansToday: count, errors: 0, status: "STATUS UNKNOWN", minutesSinceActivity: null });
      }
    }
    operators.sort((a, b) => b.scansToday - a.scansToday || a.name.localeCompare(b.name));
    const scanning = operators.filter((item) => item.status === "SCANNING");
    const idle = operators.filter((item) => item.status !== "SCANNING");
    const failed = settled.map((item, index) => item.status === "rejected" ? labels[index] + ": " + item.reason.message : null).filter(Boolean);
    const lines = [
      "R&R TEAM • OPERATOR ACTIVITY",
      "Scanning now (telemetry): " + scanning.length,
      "Logged in idle/stopped or status unknown: " + idle.length,
      failed.length ? "⚠️ Live totals partial: " + failed.join(" | ") : "Live totals: all modules connected",
      ""
    ];
    if (!operators.length) lines.push("No operator telemetry received yet.");
    operators.forEach((item) => {
      lines.push((item.status === "SCANNING" ? "🟢 " : "⚪ ") + item.name +
        " • " + item.module + " • Today's scans: " + formatNumber(item.scansToday) +
        " • " + item.status + (item.minutesSinceActivity === null ? "" : " (" + item.minutesSinceActivity + " min ago)") +
        (item.errors ? " • Errors: " + item.errors : ""));
    });
    await sendTelegramText(chatId, lines.join("\n"));
    return;
  }

  if (command === "/monitor") {
    const lastScan = monitorState.lastScanAt
      ? new Date(monitorState.lastScanAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
      : "No scan telemetry received since service start";
    await sendTelegramText(chatId, [
      "R&R TEAM • MONITORING STATUS",
      "No-activity alert threshold: " + monitorIdleMinutes + " minutes",
      "Repeated-error threshold: " + monitorErrorThreshold + " errors / " + monitorErrorWindowMinutes + " minutes",
      "Tracked operators: " + monitorState.operators.size,
      "Database persistence: " + (jarvisSheetsStatus.configured
        ? (jarvisSheetsStatus.connected ? "GOOGLE SHEETS CONNECTED" : "GOOGLE SHEETS DISCONNECTED")
        : (!monitorPool ? "NOT CONFIGURED" : (monitorDatabaseStatus.connected ? "POSTGRESQL CONNECTED" : "POSTGRESQL DISCONNECTED"))),
      "Last successful scan event: " + lastScan,
      "Telemetry endpoint: /api/monitor/presence + /api/monitor/event",
      "Render health checks: every 60 seconds while service is running"
    ].join("\n"));
    return;
  }

  if (command === "/health" || command === "/status") {
    await sendTelegramText(chatId, "⏳ Checking Render and all three dashboard connections...");
    const renderUrl = process.env.RENDER_EXTERNAL_URL || "https://starkqr-oq7x.onrender.com";
    const renderCheck = await fetch(String(renderUrl).replace(/\/+$/, "") + "/healthz", { signal: AbortSignal.timeout(8000) }).then((response) => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then((data) => {
      const db = data && data.monitoringDatabase;
      if (!db || !db.configured) return "ONLINE • PostgreSQL not configured";
      return db.connected ? "ONLINE • PostgreSQL connected" : "ONLINE • PostgreSQL disconnected";
    }).catch((error) => "ERROR — " + String(error.message || error).slice(0, 100));
    const checks = await Promise.allSettled([
      getAppsScriptModule("dashboard"),
      getAppsScriptModule("r2w-dashboard"),
      getAppsScriptModule("srn-dashboard")
    ]);
    const labels = ["W2R dashboard", "R2W dashboard", "SRN dashboard"];
    const lines = checks.map((result, index) =>
      (result.status === "fulfilled" ? "OK" : "ERROR — " + String(result.reason.message || result.reason).slice(0, 120)) + " • " + labels[index]
    );
    const allOk = checks.every((result) => result.status === "fulfilled");
    await sendTelegramText(chatId, [
      "R&R TEAM • SYSTEM HEALTH",
      "Render API: " + renderCheck,
      ...lines,
      "",
      allOk ? "All dashboard connections responded." : "One or more dashboard connections need attention."
    ].join("\n"));
    return;
  }

  await sendTelegramText(chatId, "Unknown command. Send /help to see available commands.");
}


/************************************************************
 * PRIVATE JARVIS OPERATOR DASHBOARD
 ************************************************************/
const JARVIS_DASHBOARD_COOKIE = "jarvis_dash_session";

function dashboardSignature(expiresAt) {
  return createHmac("sha256", JARVIS_DASHBOARD_SECRET)
    .update("jarvis-dashboard:" + String(expiresAt))
    .digest("hex");
}

function safeEqualText(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  return left.length === right.length && timingSafeEqual(left, right);
}

function readDashboardCookie(req) {
  const raw = String(req.headers.cookie || "");
  const pair = raw.split(";").map((x) => x.trim())
    .find((x) => x.startsWith(JARVIS_DASHBOARD_COOKIE + "="));
  return pair ? decodeURIComponent(pair.slice(JARVIS_DASHBOARD_COOKIE.length + 1)) : "";
}

function dashboardSessionValid(req) {
  if (!JARVIS_DASHBOARD_PASSWORD || !JARVIS_DASHBOARD_SECRET) return false;
  const token = readDashboardCookie(req);
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const expiresAt = Number(parts[0]);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
  return safeEqualText(parts[1], dashboardSignature(expiresAt));
}

function requireDashboard(req, res, next) {
  if (!dashboardSessionValid(req)) {
    return res.status(401).json({ success: false, error: "Dashboard session expired. Please sign in again." });
  }
  next();
}

app.get("/jarvis-dashboard", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const page = await readFile(new URL("./jarvis-dashboard.html", import.meta.url), "utf8");
    res.type("html").send(page);
  } catch (error) {
    console.error("JARVIS dashboard file could not be loaded:", error.message);
    res.status(500).send("JARVIS dashboard file is unavailable.");
  }
});

app.post("/api/jarvis-dashboard/login", (req, res) => {
  if (!JARVIS_DASHBOARD_PASSWORD || !JARVIS_DASHBOARD_SECRET) {
    return res.status(503).json({
      success: false,
      error: "Dashboard security is not configured. Set JARVIS_DASHBOARD_PASSWORD and JARVIS_DASHBOARD_SECRET in Render."
    });
  }
  const supplied = String(req.body && req.body.password || "");
  if (!safeEqualText(supplied, JARVIS_DASHBOARD_PASSWORD)) {
    return res.status(401).json({ success: false, error: "Incorrect dashboard password." });
  }
  const expiresAt = Date.now() + JARVIS_DASHBOARD_SESSION_SECONDS * 1000;
  const token = String(expiresAt) + "." + dashboardSignature(expiresAt);
  res.setHeader("Set-Cookie",
    JARVIS_DASHBOARD_COOKIE + "=" + encodeURIComponent(token) +
    "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + JARVIS_DASHBOARD_SESSION_SECONDS);
  return res.json({ success: true, expiresAt: new Date(expiresAt).toISOString() });
});

app.get("/api/jarvis-dashboard/session", requireDashboard, (_req, res) => {
  res.json({ success: true, authenticated: true });
});

app.post("/api/jarvis-dashboard/logout", (_req, res) => {
  res.setHeader("Set-Cookie",
    JARVIS_DASHBOARD_COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
  res.json({ success: true });
});

app.get("/api/jarvis-dashboard/data", requireDashboard, async (req, res) => {
  try {
    if (!jarvisSheetsStatus.configured) {
      return res.status(503).json({ success: false, error: "Google Sheets database is not configured." });
    }
    const period = String(req.query.period || "all_time").toLowerCase() === "today" ? "today" : "all_time";
    const actions = ["dashboard", "r2w-dashboard", "srn-dashboard"];
    const labels = ["W2R", "R2W", "SRN"];
    const moduleResults = await Promise.allSettled(actions.map((action) => getAppsScriptModule(action)));
    const modules = moduleResults.map((item, index) => {
      if (item.status !== "fulfilled") {
        return { module: labels[index], status: "ERROR", error: String(item.reason && item.reason.message || item.reason).slice(0, 180), required: 0, scanned: 0, today: 0, pending: 0, achievement: 0, nameWise: {} };
      }
      const value = item.value || {};
      // Apps Script modules do not all use the same dashboard field names.
      // W2R returns required/scanned/today/pending; R2W/SRN may return total* fields.
      const pickCount = (...values) => {
        for (const candidate of values) {
          if (candidate !== undefined && candidate !== null && candidate !== "") return safeCount(candidate);
        }
        return 0;
      };
      const required = pickCount(value.totalRequired, value.required, value.quantityRequired);
      const scanned = pickCount(value.totalScanned, value.scanned, value.totalScannedQuantity);
      const today = pickCount(value.totalTodayScanned, value.today, value.todayScanned);
      const pending = pickCount(value.totalPending, value.pending, value.pendingQuantity);
      return {
        module: labels[index],
        status: "ONLINE",
        required,
        scanned,
        today,
        pending: pending || Math.max(0, required - scanned),
        achievement: required ? Math.round(scanned / required * 1000) / 10 : 0,
        nameWise: value.nameWise && typeof value.nameWise === "object" ? value.nameWise : {}
      };
    });

    const [stateResult, historyResult] = await Promise.all([
      postJarvisSheets("read", { view: "state" }),
      postJarvisSheets("read", { view: "history", period, limit: 500 })
    ]);
    const rawOperators = Array.isArray(stateResult.operators) ? stateResult.operators : [];
    const operators = rawOperators.map((row) => {
      const updated = row.lastSeen || row.updatedAt || null;
      const raw = String(row.state || "UNKNOWN").toUpperCase();
      let status = raw === "LOGGED_OUT" ? "LOGGED OUT"
        : raw === "IDLE" ? "IDLE"
        : raw === "TYPING" ? "TYPING"
        : raw === "SCANNING" ? "SCANNING"
        : raw === "PAGE_HIDDEN" ? "PAGE HIDDEN"
        : raw === "FOCUSED" || raw === "ACTIVE" ? "PAGE ACTIVE" : raw;
      return {
        name: String(row.operator || "").trim(),
        module: String(row.module || "UNKNOWN").toUpperCase(),
        page: row.page || "Unknown",
        status,
        idleSeconds: status === "IDLE" ? Number(row.idleSeconds) || 0 : 0,
        scansToday: Number(row.dailyScanCount) || 0,
        errors: Number(row.errorCount) || 0,
        lastActivityAt: updated
      };
    }).filter((row) => row.name);

    const rankMap = new Map();
    for (const mod of modules) {
      for (const [name, qty] of Object.entries(mod.nameWise || {})) {
        const key = String(name).trim().toLowerCase();
        if (!key) continue;
        const item = rankMap.get(key) || { name: String(name).trim(), total: 0, modules: {} };
        const count = safeCount(qty);
        item.total += count;
        item.modules[mod.module] = count;
        rankMap.set(key, item);
      }
    }
    let rankings = Array.from(rankMap.values()).sort((a, b) => b.total - a.total);
    if (period === "today") {
      const todayMap = new Map();
      for (const row of operators) {
        const key = row.name.toLowerCase();
        const item = todayMap.get(key) || { name: row.name, total: 0, modules: {} };
        item.total += safeCount(row.scansToday);
        item.modules[row.module] = safeCount(row.scansToday);
        todayMap.set(key, item);
      }
      rankings = Array.from(todayMap.values()).sort((a, b) => b.total - a.total);
    }

    const history = Array.isArray(historyResult.history) ? historyResult.history : [];
    const statsMap = new Map();
    const idleByHourMap = new Map();
    for (const event of history) {
      const name = String(event.operator || "").trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const stat = statsMap.get(key) || { name, manualTyping: 0, scannerLike: 0, idleEvents: 0, errors: 0, lifetimeScans: 0 };
      const type = String(event.eventType || "").toLowerCase();
      if (type === "serial_manual") stat.manualTyping += 1;
      if (type === "presence_typing" || type === "typing") stat.manualTyping += 1;
      if (type === "serial_scanner" || type === "scanner_like") stat.scannerLike += 1;
      if (type === "presence_idle" || type === "idle") {
        stat.idleEvents += 1;
        const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date(event.timestamp)));
        if (Number.isFinite(hour)) idleByHourMap.set(hour, (idleByHourMap.get(hour) || 0) + 1);
      }
      if (type === "scan_error") stat.errors += 1;
      if (type === "scan_success") stat.lifetimeScans += 1;
      statsMap.set(key, stat);
    }
    for (const rank of rankings) {
      const key = rank.name.toLowerCase();
      const stat = statsMap.get(key) || { name: rank.name, manualTyping: 0, scannerLike: 0, idleEvents: 0, errors: 0, lifetimeScans: 0 };
      stat.lifetimeScans = rank.total;
      statsMap.set(key, stat);
    }

    const operatorStats = Array.from(statsMap.values()).map((stat) => {
      const state = operators.find((row) => row.name.toLowerCase() === stat.name.toLowerCase());
      return { ...stat, module: state ? state.module : "ALL" };
    });
    const idleByHour = Array.from(idleByHourMap.entries())
      .map(([hour, count]) => ({ hour, count }))
      .sort((a, b) => a.hour - b.hour);
    const totalRequired = modules.reduce((n, m) => n + m.required, 0);
    const totalScanned = modules.reduce((n, m) => n + m.scanned, 0);

    res.json({
      success: true,
      generatedAt: new Date().toISOString(),
      period,
      operators,
      modules,
      rankings,
      operatorStats,
      idleByHour,
      totals: { required: totalRequired, scanned: totalScanned, pending: modules.reduce((n, m) => n + m.pending, 0), achievement: totalRequired ? Math.round(totalScanned / totalRequired * 1000) / 10 : 0 },
      coverage: "All-time scan rankings use the live module dashboard operator totals. Typing/idle details use the most recent " + history.length + " Event_History records (" + period + "). Typing-state events are not yet reliably separated from barcode scanner input; serial values are not collected."
    });
  } catch (error) {
    console.error("JARVIS dashboard data error:", String(error.message || error).slice(0, 300));
    res.status(502).json({ success: false, error: String(error.message || error).slice(0, 250) });
  }
});


app.get("/healthz", (_req, res) => {
  res.json({
    success: true,
    service: "R&R Team Telegram API",
    uptimeSeconds: Math.floor(process.uptime()),
    monitoringDatabase: {
      provider: jarvisSheetsStatus.configured ? "google_sheets" : (monitorPool ? "postgresql" : "memory"),
      configured: jarvisSheetsStatus.configured || monitorDatabaseStatus.configured,
      connected: jarvisSheetsStatus.configured ? jarvisSheetsStatus.connected : monitorDatabaseStatus.connected,
      lastConnectedAt: jarvisSheetsStatus.configured ? jarvisSheetsStatus.lastConnectedAt : monitorDatabaseStatus.lastConnectedAt,
      lastError: jarvisSheetsStatus.configured ? jarvisSheetsStatus.lastError : monitorDatabaseStatus.lastError
    }
  });
});



/* =========================================================
   STARK QR ACCESS REQUEST / STATUS / SERVER VERIFICATION
========================================================= */
app.post("/api/access/request", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const now = Date.now();
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const recent = (ACCESS_REQUEST_RATE.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 8) return res.status(429).json({ success: false, error: "Too many access requests. Try again later." });
  recent.push(now);
  ACCESS_REQUEST_RATE.set(ip, recent);

  const operator = normalizeAccessOperator(req.body?.operator);
  const deviceId = String(req.body?.deviceId || "");
  if (!operator || !validAccessDeviceId(deviceId)) {
    return res.status(400).json({ success: false, error: "A valid operator name and browser device ID are required." });
  }
  if (isTelegramApprovalExempt(operator)) {
    if (!jarvisSheetsStatus.configured || !JARVIS_SECRET) {
      return res.status(503).json({ success: false, error: "Access policy storage is not configured. Check JARVIS Google Sheets connection." });
    }
    try {
      const policy = await readAccessOperatorPolicy(operator);
      if (policy && ["blocked", "removed"].includes(String(policy.status).toLowerCase())) {
        return res.status(403).json({ success: false, status: policy.status, error: "This operator's STARK QR access is " + policy.status + ". Contact a Telegram administrator." });
      }
      return res.json({ success: true, status: "approved", approved: true, telegramApprovalRequired: false });
    } catch (error) {
      console.error("STARK QR exempt access policy error:", error.message);
      return res.status(502).json({ success: false, error: "Access policy is temporarily unavailable." });
    }
  }
  if (!jarvisSheetsStatus.configured || !JARVIS_SECRET) {
    return res.status(503).json({ success: false, error: "Access approval storage is not configured. Check JARVIS Google Sheets connection." });
  }
  if (!BOT_TOKEN || TELEGRAM_ADMIN_IDS.size === 0) {
    return res.status(503).json({ success: false, error: "Telegram administrators are not configured." });
  }

  try {
    const policy = await readAccessOperatorPolicy(operator);
    if (policy && ["blocked", "removed"].includes(String(policy.status).toLowerCase())) {
      return res.status(403).json({ success: false, status: policy.status, error: "This operator's STARK QR access is " + policy.status + ". Contact a Telegram administrator." });
    }
    const deviceHash = accessDeviceHash(deviceId, operator);

    // Every explicit login creates a new approval request, even when this
    // operator/browser profile was approved during an earlier session.
    const record = {
      requestId: randomUUID(),
      deviceHash,
      operator,
      status: "pending",
      createdAt: new Date().toISOString(),
      decidedAt: null,
      decidedBy: null
    };
    await writeAccessRecord(record);
    try {
      await sendAccessApprovalRequest(record);
    } catch (notifyError) {
      console.error("STARK QR access notification error:", notifyError.message);
      return res.status(502).json({ success: false, error: "Request was saved, but Telegram notification failed. Contact the administrator." });
    }
    return res.json({ success: true, status: "pending", message: "Request sent to the STARK QR administrator on Telegram." });
  } catch (error) {
    console.error("STARK QR access request error:", error.message);
    return res.status(502).json({ success: false, error: "Unable to submit access request. " + String(error.message || error).slice(0, 160) });
  }
});

app.post("/api/access/status", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const operator = normalizeAccessOperator(req.body?.operator);
  const deviceId = String(req.body?.deviceId || "");
  if (!operator || !validAccessDeviceId(deviceId)) {
    return res.status(400).json({ success: false, error: "Invalid operator or browser device ID." });
  }
  try {
    const policy = await readAccessOperatorPolicy(operator);
    if (policy && ["blocked", "removed"].includes(String(policy.status).toLowerCase())) {
      return res.json({ success: true, status: policy.status, approved: false });
    }
    if (isTelegramApprovalExempt(operator)) {
      return res.json({ success: true, status: "approved", approved: true, telegramApprovalRequired: false });
    }
    const record = await readAccessRecord(accessDeviceHash(deviceId, operator));
    if (!record || record.operator !== operator) return res.json({ success: true, status: "not_requested", approved: false });
    return res.json({ success: true, status: record.status, approved: record.status === "approved" });
  } catch (error) {
    console.error("STARK QR access status error:", error.message);
    return res.status(502).json({ success: false, error: "Access status is temporarily unavailable." });
  }
});

// Server-to-server check used by the Google Apps Script scanner backend.
app.post("/api/access/verify", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const supplied = String(req.headers["x-jarvis-secret"] || "");
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(JARVIS_SECRET || "");
  if (!JARVIS_SECRET || suppliedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(suppliedBuffer, expectedBuffer)) {
    return res.status(401).json({ success: false, approved: false, error: "Unauthorized verification request." });
  }
  const operator = normalizeAccessOperator(req.body?.operator);
  const deviceId = String(req.body?.deviceId || "");
  if (!operator || !validAccessDeviceId(deviceId)) {
    return res.status(400).json({ success: false, approved: false, error: "Invalid verification details." });
  }
  try {
    const policy = await readAccessOperatorPolicy(operator);
    if (policy && ["blocked", "removed"].includes(String(policy.status).toLowerCase())) {
      return res.json({ success: true, approved: false, status: policy.status });
    }
    if (isTelegramApprovalExempt(operator)) {
      return res.json({ success: true, approved: true, status: "approved", telegramApprovalRequired: false });
    }
    const record = await readAccessRecord(accessDeviceHash(deviceId, operator));
    const approved = Boolean(record && record.operator === operator && record.status === "approved");
    return res.json({ success: true, approved, status: record?.status || "not_requested" });
  } catch (error) {
    console.error("STARK QR access verification error:", error.message);
    return res.status(502).json({ success: false, approved: false, error: "Verification unavailable." });
  }
});


// Low-sensitivity scanner presence telemetry. Never accepts or stores serial-number values.
const presenceRate = new Map();
app.post("/api/monitor/logout", async (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (presenceRate.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 30) return res.status(429).json({ success: false, error: "Logout rate limit exceeded" });
  recent.push(now);
  presenceRate.set(ip, recent);
  let body = req.body || {};
  // sendBeacon sends text/plain to avoid a CORS preflight during page shutdown.
  if (typeof body === "string") {
    try { body = JSON.parse(body); }
    catch (_error) { return res.status(400).json({ success: false, error: "Invalid logout payload" }); }
  }
  const operator = cleanOperator(body.operator);
  const moduleName = String(body.module || "UNKNOWN").toUpperCase().slice(0, 8);
  if (!operator || operator === "Unknown") return res.status(400).json({ success: false, error: "Operator is required" });
  try {
    const result = await recordMonitoringEvent({
      type: "logout", operator, module: moduleName,
      page: String(body.page || "Unknown").slice(0, 40)
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Logout telemetry error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to record operator logout" });
  }
});

app.post("/api/monitor/entry", async (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (presenceRate.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 30) return res.status(429).json({ success: false, error: "Entry telemetry rate limit exceeded" });
  recent.push(now);
  presenceRate.set(ip, recent);
  const body = req.body || {};
  const operator = cleanOperator(body.operator);
  const moduleName = String(body.module || "UNKNOWN").toUpperCase().slice(0, 8);
  const entryMode = String(body.entryMode || "").toLowerCase();
  if (!operator || operator === "Unknown" || !["manual", "scanner"].includes(entryMode)) {
    return res.status(400).json({ success: false, error: "Invalid serial-entry telemetry" });
  }
  try {
    const result = await recordMonitoringEvent({
      type: "serial_entry", operator, module: moduleName,
      entryMode,
      durationMs: Math.max(0, Math.min(60000, Number(body.durationMs) || 0)),
      charCount: Math.max(0, Math.min(100, Number(body.charCount) || 0)),
      page: String(body.page || "Scanner").slice(0, 40)
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Serial-entry telemetry error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to record serial-entry telemetry" });
  }
});

app.post("/api/monitor/presence", async (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const now = Date.now();
  const recent = (presenceRate.get(ip) || []).filter((time) => now - time < 60000);
  if (recent.length >= 30) return res.status(429).json({ success: false, error: "Presence rate limit exceeded" });
  recent.push(now);
  presenceRate.set(ip, recent);
  const body = req.body || {};
  const operator = cleanOperator(body.operator);
  const moduleName = String(body.module || "UNKNOWN").toUpperCase().slice(0, 8);
  const state = String(body.state || "").toUpperCase();
  if (!operator || operator === "Unknown" || !["TYPING", "FOCUSED", "SCANNING", "IDLE", "PAGE_HIDDEN"].includes(state)) {
    return res.status(400).json({ success: false, error: "Invalid presence payload" });
  }
  try {
    const result = await recordMonitoringEvent({
      type: "presence", operator, module: moduleName, state,
      page: String(body.page || "Scanner").slice(0, 40)
    });
    return res.json({ success: true, ...result });
  } catch (error) {
    console.error("Presence telemetry error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to record scanner presence" });
  }
});

// Apps Script/scanner telemetry authenticated with the existing REPORT_SECRET.
app.post("/api/monitor/event", async (req, res) => {
  if (!isValidReportSecret(req.headers["x-report-secret"])) {
    return res.status(401).json({ success: false, error: "Unauthorized monitoring event" });
  }
  try {
    const events = Array.isArray(req.body && req.body.events)
      ? req.body.events.slice(0, 100)
      : [req.body || {}];
    const results = [];
    for (const event of events) results.push(await recordMonitoringEvent(event));
    const rejected = results.filter((item) => !item.accepted);
    return res.status(rejected.length ? 400 : 200).json({
      success: rejected.length === 0,
      accepted: results.length - rejected.length,
      rejected: rejected.length,
      results: results.slice(0, 100)
    });
  } catch (error) {
    console.error("Monitoring event error:", error.message);
    return res.status(500).json({ success: false, error: "Unable to process monitoring event" });
  }
});

app.post("/api/telegram/webhook", async (req, res) => {
  if (!TELEGRAM_WEBHOOK_SECRET ||
      req.headers["x-telegram-bot-api-secret-token"] !== TELEGRAM_WEBHOOK_SECRET) {
    return res.sendStatus(401);
  }
  const updateId = req.body && req.body.update_id;
  if (Number.isInteger(updateId)) {
    if (processedTelegramUpdates.has(updateId)) return res.sendStatus(200);
    processedTelegramUpdates.add(updateId);
    if (processedTelegramUpdates.size > 1000) {
      processedTelegramUpdates.delete(processedTelegramUpdates.values().next().value);
    }
  }
  res.sendStatus(200);
  try {
    if (req.body && req.body.callback_query) await handleAccessApprovalCallback(req.body.callback_query);
    else if (req.body && req.body.message) await handleTelegramCommand(req.body.message);
  } catch (error) {
    console.error("Telegram command error:", error.message);
    const chatId = req.body && req.body.message && req.body.message.chat && req.body.message.chat.id;
    if (chatId) {
      try { await sendTelegramText(chatId, "❌ Command failed: " + String(error.message || error).slice(0, 700)); }
      catch (sendError) { console.error("Telegram error reply failed:", sendError.message); }
    }
  }
});

async function configureTelegramWebhook() {
  if (!BOT_TOKEN || !TELEGRAM_WEBHOOK_SECRET) {
    console.log("Telegram command webhook not configured. Set TELEGRAM_WEBHOOK_SECRET in Render.");
    return;
  }
  const baseUrl = String(process.env.RENDER_EXTERNAL_URL || "https://starkqr-oq7x.onrender.com").replace(/\/+$/, "");
  const webhookUrl = baseUrl + "/api/telegram/webhook";
  try {
    const response = await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/setWebhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query"]
      })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.description || "setWebhook failed");
    console.log("Telegram command webhook configured:", webhookUrl);
    await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/setMyCommands", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commands: [
          { command: "today", description: "Combined live performance" },
          { command: "w2r", description: "W2R performance" },
          { command: "r2w", description: "R2W performance" },
          { command: "srn", description: "SRN performance" },
          { command: "operators", description: "Today's operator ranking" },
          { command: "health", description: "Check system health" },
          { command: "activity", description: "Live operator activity" },
          { command: "savya", description: "Send a private floating message to SAVYA" },
          { command: "users", description: "List STARK QR login users" },
          { command: "block", description: "Block a STARK QR operator" },
          { command: "unblock", description: "Unblock a STARK QR operator" },
          { command: "remove", description: "Revoke a STARK QR operator's access" },
          { command: "logout", description: "Log out all browser sessions for an operator" },
          { command: "monitor", description: "Monitoring configuration/status" },
          { command: "setidle", description: "Set inactivity alert minutes" },
          { command: "seterrors", description: "Set repeated error threshold" },
          { command: "help", description: "Show available commands" },
          { command: "id", description: "Show your Telegram user ID" }
        ]
      })
    });
  } catch (error) {
    console.error("Telegram webhook setup failed:", error.message);
  }
}


process.on("unhandledRejection", (reason) => {
  const message = String(reason && reason.message || reason || "Unknown rejection").slice(0, 300);
  console.error("Unhandled promise rejection:", message);
  sendMonitorAlert("Unhandled server promise rejection: " + message);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught server exception:", error);
  const shutdown = sendMonitorAlert("Uncaught server exception. " + String(error && error.stack || error).slice(0, 700));
  Promise.resolve(shutdown).finally(() => process.exit(1));
  setTimeout(() => process.exit(1), 5000).unref();
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`R&R Team Telegram API listening on port ${PORT}`);
  // Register the Telegram webhook and publish the bot command menu on every server start.
  configureTelegramWebhook();
  if (jarvisSheetsStatus.configured) {
    initializeJarvisSheets().catch((error) => {
      jarvisSheetsStatus.connected = false;
      jarvisSheetsStatus.lastError = String(error.message || error).slice(0, 250);
      console.error("JARVIS Google Sheets initialization failed:", jarvisSheetsStatus.lastError);
    });
  } else if (monitorPool) {
    initializeMonitoringDatabase().catch((error) => {
      monitorDatabaseStatus.connected = false;
      monitorDatabaseStatus.lastError = String(error.message || error).slice(0, 250);
      console.error("Monitoring database initialization failed:", monitorDatabaseStatus.lastError);
    });
  }
});
