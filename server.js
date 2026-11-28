import express from "express";
import sharp from "sharp";
import { timingSafeEqual } from "node:crypto";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const REPORT_SECRET = process.env.REPORT_SECRET;

// Set ALLOWED_ORIGIN in Render to the exact URL of your Render Static Site.
// Apps Script server-to-server requests do not send an Origin header.
const allowedOrigins = (process.env.ALLOWED_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(origin && allowedOrigins.includes(origin) ? 204 : 403);
  }

  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ success: false, error: "Origin not allowed" });
  }

  next();
});

app.get("/", (_req, res) => {
  res.json({ success: true, service: "STARK QR Telegram API" });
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
  const overall = safeCount(totals.overall);
  const period = String(report.period || "Hourly report").slice(0, 80);

  const width = 1200;
  const moduleHeight = 310;
  const height = 250 + Math.max(1, modules.length) * moduleHeight + 50;

  const totalCards = [
    { label: "W2R SCANS", value: safeCount(totals.W2R) },
    { label: "R2W SCANS", value: safeCount(totals.R2W) },
    { label: "SRN SCANS", value: safeCount(totals.SRN) },
    { label: "TOTAL SCANS", value: overall }
  ];

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#07111f"/>
      <stop offset="1" stop-color="#132b48"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#27a7ff"/>
      <stop offset="1" stop-color="#54dfc2"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="${height}" fill="#f3f6fb"/>
  <rect x="0" y="0" width="1200" height="190" rx="0" fill="url(#bg)"/>
  <text x="54" y="66" fill="#ffffff" font-family="Arial,sans-serif" font-size="34" font-weight="700">STARK QR</text>
  <text x="54" y="111" fill="#dbeafe" font-family="Arial,sans-serif" font-size="27" font-weight="700">HOURLY PERFORMANCE</text>
  <text x="54" y="151" fill="#a9c1dc" font-family="Arial,sans-serif" font-size="19">${escapeXml(period)}</text>
  <rect x="920" y="48" width="220" height="94" rx="18" fill="#ffffff" opacity="0.10"/>
  <text x="1030" y="82" text-anchor="middle" fill="#b9d4ef" font-family="Arial,sans-serif" font-size="15">OVERALL SCANNED</text>
  <text x="1030" y="125" text-anchor="middle" fill="#ffffff" font-family="Arial,sans-serif" font-size="36" font-weight="700">${overall}</text>`;

  totalCards.forEach((card, index) => {
    const x = 54 + index * 280;
    svg += `
      <rect x="${x}" y="214" width="252" height="104" rx="16" fill="#ffffff" stroke="#e1e8f0"/>
      <text x="${x + 22}" y="251" fill="#6b7c93" font-family="Arial,sans-serif" font-size="15" font-weight="700">${card.label}</text>
      <text x="${x + 22}" y="295" fill="#10243d" font-family="Arial,sans-serif" font-size="34" font-weight="700">${card.value}</text>`;
  });

  modules.forEach((module, index) => {
    const y = 345 + index * moduleHeight;
    const teams = normalizeItems(module.teams);
    const operators = normalizeItems(module.operators);
    const moduleTotal = safeCount(module.total);
    const maxTeam = Math.max(1, ...teams.map((item) => item.scanned));
    const maxOperator = Math.max(1, ...operators.map((item) => item.scanned));

    svg += `
      <rect x="54" y="${y}" width="1092" height="286" rx="18" fill="#ffffff" stroke="#dfe7f0"/>
      <rect x="54" y="${y}" width="1092" height="58" rx="18" fill="#eaf2fb"/>
      <path d="M54 ${y + 40} H1146 V${y + 58} H54 Z" fill="#eaf2fb"/>
      <text x="82" y="${y + 38}" fill="#10243d" font-family="Arial,sans-serif" font-size="23" font-weight="700">${escapeXml(module.name || "MODULE")}</text>
      <text x="1110" y="${y + 38}" text-anchor="end" fill="#1477bd" font-family="Arial,sans-serif" font-size="21" font-weight="700">${moduleTotal} SCANS</text>
      <text x="82" y="${y + 94}" fill="#6b7c93" font-family="Arial,sans-serif" font-size="16" font-weight="700">TEAM PERFORMANCE</text>
      <text x="620" y="${y + 94}" fill="#6b7c93" font-family="Arial,sans-serif" font-size="16" font-weight="700">OPERATOR PERFORMANCE</text>`;

    const drawColumn = (items, x, max, labelWidth, barWidth, columnY) => {
      let markup = "";
      const shown = items.slice(0, 5);
      if (!shown.length) {
        markup += `<text x="${x}" y="${columnY + 22}" fill="#91a0b2" font-family="Arial,sans-serif" font-size="17">No scans recorded</text>`;
      }
      shown.forEach((item, rowIndex) => {
        const rowY = columnY + rowIndex * 34;
        const bar = Math.max(5, Math.round((item.scanned / max) * barWidth));
        markup += `
          <text x="${x}" y="${rowY + 18}" fill="#33465d" font-family="Arial,sans-serif" font-size="16">${escapeXml(item.name.slice(0, 25))}</text>
          <rect x="${x + labelWidth}" y="${rowY + 5}" width="${barWidth}" height="15" rx="7" fill="#edf2f7"/>
          <rect x="${x + labelWidth}" y="${rowY + 5}" width="${bar}" height="15" rx="7" fill="url(#accent)"/>
          <text x="${x + labelWidth + barWidth + 12}" y="${rowY + 18}" fill="#10243d" font-family="Arial,sans-serif" font-size="16" font-weight="700">${item.scanned}</text>`;
      });
      if (items.length > 5) {
        markup += `<text x="${x}" y="${columnY + 192}" fill="#8291a4" font-family="Arial,sans-serif" font-size="13">+${items.length - 5} more</text>`;
      }
      return markup;
    };

    svg += drawColumn(teams, 82, maxTeam, 190, 220, y + 112);
    svg += drawColumn(operators, 620, maxOperator, 190, 220, y + 112);
  });

  svg += `
    <text x="600" y="${height - 20}" text-anchor="middle" fill="#8392a5" font-family="Arial,sans-serif" font-size="13">STARK QR • Automated hourly report</text>
  </svg>`;

  return svg;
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
    if (!report.period || !report.totals || !Array.isArray(report.modules)) {
      return res.status(400).json({ success: false, error: "Invalid hourly report payload" });
    }

    const svg = buildReportSvg(report);
    const png = await sharp(Buffer.from(svg)).png().toBuffer();
    const caption = `STARK QR • Hourly performance\n${String(report.period).slice(0, 100)}\nTotal scanned: ${safeCount(report.totals.overall)}`;

    const form = new FormData();
    form.append("chat_id", CHAT_ID);
    form.append("caption", caption.slice(0, 1000));
    form.append("photo", new Blob([png], { type: "image/png" }), "starkqr-hourly-performance.png");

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

app.listen(PORT, "0.0.0.0", () => {
  console.log(`STARK QR Telegram API listening on port ${PORT}`);
});
