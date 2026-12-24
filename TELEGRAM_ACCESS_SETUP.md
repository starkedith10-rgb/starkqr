# STARK QR — Telegram device-bound access approval

This website update adds Telegram approval for each operator on each STARK QR browser profile. A shared workstation can therefore have multiple separately approved operators.

## Website flow

1. An operator enters their username on login.html.
2. The browser creates and stores a random profile ID in localStorage.
3. The Render API records a pending request in the existing JARVIS Google Sheets Settings tab.
4. Configured Telegram administrators receive an inline APPROVE / REJECT message.
5. The login page polls the access API and proceeds only after approval.
6. The dashboard and protected static website pages re-check approval every 30 seconds.
7. The website sends the operator and browser profile ID with scanner/dashboard requests where supported.

## Scope of this update

This change updates the website repository and its Render backend only. It does not edit, replace, or redeploy the Google Apps Script Code.gs.

Until a separate Apps Script update is requested and completed, direct access to Apps Script scanner URLs or dashboard endpoints is not protected by this website-side approval guard. The website login/dashboard checks are active only for traffic passing through the website.

## Existing Render settings reused

No new secret is required if the existing JARVIS and Telegram integration is already configured:

- JARVIS_SHEETS_URL — deployed JARVIS Google Apps Script database endpoint.
- JARVIS_SECRET — shared secret already used by Render to write/read JARVIS Sheets.
- BOT_TOKEN — Telegram bot token.
- TELEGRAM_ADMIN_IDS — comma-separated numeric Telegram user IDs allowed to approve.
- TELEGRAM_WEBHOOK_SECRET — existing Telegram webhook secret.
- ALLOWED_ORIGIN — include the exact deployed website origin if it uses a custom domain not already allowed by server.js.

The existing JARVIS spreadsheet must contain its Settings tab. The website backend uses the existing JARVIS settings handler to store device approval records.

## Website verification

- Render endpoints: /api/access/request, /api/access/status, /api/access/verify.
- /api/access/verify is server-to-server only and requires x-jarvis-secret.
- Telegram webhook subscribes to both message and callback_query.
- Protected static website pages load access-guard.js.

## Device binding note

This binds approval to an operator plus a browser profile's random local-storage ID, not to immutable hardware identity. Clearing browser storage or using another browser/device creates a new request. A user who manually copies the profile ID could transfer it; do not share scanner URLs because they contain that ID.
