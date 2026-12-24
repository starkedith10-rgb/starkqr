# STARK QR — Telegram device-bound access approval

This feature makes Telegram the approval channel for each operator on each STARK QR browser profile. A shared workstation can therefore have multiple separately approved operators.

## Flow

1. An operator enters their username on login.html.
2. The browser creates and stores a random profile ID in localStorage.
3. Render records a pending request in the existing JARVIS Google Sheets Settings tab.
4. The configured Telegram administrators receive an inline APPROVE / REJECT message.
5. The login page polls the access API and proceeds only after approval.
6. The dashboard and protected static pages re-check approval every 30 seconds.
7. The Google Apps Script scanner backend must also enforce the server-to-server check before serving scanner pages or dashboard data.

## Existing Render settings reused

No new secret is required if the existing JARVIS and Telegram integration is already configured:

- JARVIS_SHEETS_URL — deployed JARVIS Google Apps Script database endpoint.
- JARVIS_SECRET — shared secret already used by Render to write/read JARVIS Sheets.
- BOT_TOKEN — Telegram bot token.
- TELEGRAM_ADMIN_IDS — comma-separated numeric Telegram user IDs allowed to approve.
- TELEGRAM_WEBHOOK_SECRET — existing Telegram webhook secret.
- ALLOWED_ORIGIN — include the exact deployed website origin if it uses a custom domain not already allowed by server.js.

The existing JARVIS spreadsheet must contain its Settings tab. The current JARVIS Apps Script settings handler stores one key/value record per device. Each JSON value is kept below the existing 500-character setting limit.

## Required Google Apps Script integration

The file TELEGRAM_ACCESS_APPS_SCRIPT_PATCH.gs contains the helper functions and the exact doGet(e) integration block. Add it to the currently deployed STARK QR Code.gs, then deploy a new Apps Script web-app version.

Do not replace the existing Code.gs with the patch. The current repository/library copies of Code.gs are older than the user's latest scanner backend, so the patch is deliberately separate.

The Apps Script doGet(e) gate must protect:
- page=scanner, page=r2w-scanner, page=srn-scanner
- action=dashboard, action=r2w-dashboard, action=srn-dashboard
- action=r2w-completed-export

The dashboard now passes user and deviceId to those requests, and scanner launch URLs also carry the browser profile ID.

## Verification

- Render endpoints: /api/access/request, /api/access/status, /api/access/verify.
- /api/access/verify is server-to-server only and requires x-jarvis-secret.
- Telegram webhook now subscribes to both message and callback_query.
- Static protected pages load access-guard.js.

## Device binding note

This binds approval to an operator plus a browser profile's random local-storage ID, not to immutable hardware identity. Clearing browser storage or using another browser/device creates a new request. A user who manually copies the profile ID could transfer it; do not share scanner URLs because they contain that ID.
