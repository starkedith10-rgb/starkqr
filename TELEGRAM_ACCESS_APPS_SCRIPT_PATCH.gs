/**********************************************************************
 * STARK QR • TELEGRAM ACCESS APPROVAL — GOOGLE APPS SCRIPT PATCH
 *
 * IMPORTANT:
 * 1. Paste the helper functions below into the existing Code.gs.
 * 2. In Apps Script > Project Settings > Script Properties, confirm
 *    JARVIS_SECRET exists and matches the Render JARVIS_SECRET value.
 * 3. In the existing doGet(e), read p.deviceId from the query string.
 * 4. Before returning any protected dashboard JSON or scanner HTML,
 *    run the access gate shown in the integration block below.
 *
 * Do NOT replace your existing Code.gs with this patch. It is an add-on.
 **********************************************************************/

const STARK_ACCESS_VERIFY_URL =
  "https://starkqr-oq7x.onrender.com/api/access/verify";

/**
 * Returns true only when the operator + browser-profile ID has been
 * approved in Telegram. Fail closed if the API cannot be reached.
 */
function isStarkDeviceApproved_(operator, deviceId) {
  operator = String(operator || "").trim().replace(/\s+/g, " ").toUpperCase();
  deviceId = String(deviceId || "").trim();

  if (!operator || !/^[A-Za-z0-9-]{32,64}$/.test(deviceId)) {
    return false;
  }

  const props = PropertiesService.getScriptProperties();
  const secret = String(props.getProperty("JARVIS_SECRET") || "").trim();
  if (!secret) {
    Logger.log("STARK ACCESS BLOCKED: JARVIS_SECRET Script Property is missing.");
    return false;
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = "stark_access_" + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, deviceId)
  ).slice(0, 40);
  const cached = cache.get(cacheKey);
  if (cached === "approved") return true;
  if (cached === "denied") return false;

  try {
    const response = UrlFetchApp.fetch(STARK_ACCESS_VERIFY_URL, {
      method: "post",
      contentType: "application/json",
      headers: { "x-jarvis-secret": secret },
      payload: JSON.stringify({
        operator: operator,
        deviceId: deviceId
      }),
      muteHttpExceptions: true
    });

    const statusCode = response.getResponseCode();
    const data = JSON.parse(response.getContentText() || "{}");
    const approved = statusCode === 200 &&
      data.success === true &&
      data.approved === true;

    cache.put(cacheKey, approved ? "approved" : "denied", approved ? 20 : 5);
    return approved;
  } catch (error) {
    Logger.log("STARK ACCESS VERIFICATION FAILED: " + error.message);
    return false;
  }
}

/**
 * Small, safe denial page returned instead of a protected scanner page.
 */
function starkAccessDeniedPage_() {
  return HtmlService.createHtmlOutput(
    '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>STARK QR Access Required</title></head>' +
    '<body style="margin:0;background:#06111f;color:#eaf7ff;font:16px Arial;display:grid;place-items:center;min-height:100vh;text-align:center">' +
    '<main style="max-width:440px;padding:28px;border:1px solid #168bd0;background:#0b1c30">' +
    '<h2 style="color:#61d9ff">STARK QR ACCESS REQUIRED</h2>' +
    '<p>This browser profile has not been approved by the STARK administrator.</p>' +
    '<p>Return to the STARK QR login page and request approval through Telegram.</p>' +
    '</main></body></html>'
  ).setTitle("STARK QR Access Required");
}

/**********************************************************************
 * INTEGRATION BLOCK — ADD INSIDE YOUR EXISTING doGet(e)
 *
 * Keep your existing parameter extraction. Ensure it includes:
 *
 * const deviceId = String(p.deviceId || "").trim();
 *
 * Then place this block INSIDE the doGet try { ... } section, BEFORE
 * the dashboard action routes and before the scanner page routes:
 *
 * const protectedActions = [
 *   "dashboard",
 *   "r2w-dashboard",
 *   "srn-dashboard",
 *   "r2w-completed-export"
 * ];
 *
 * const requiresAccess = Boolean(page) ||
 *   protectedActions.indexOf(action) !== -1;
 *
 * if (requiresAccess && !isStarkDeviceApproved_(user, deviceId)) {
 *   return starkAccessDeniedPage_();
 * }
 *
 * The existing dashboard and scanner code below this point stays intact.
 **********************************************************************/