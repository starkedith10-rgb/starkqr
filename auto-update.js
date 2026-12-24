/* STARK QR automatic deployment updater.
   Checks the Netlify deployment version every 30 seconds and reloads only
   after the page has been idle and no form/scanner work is in progress. */
(function () {
  "use strict";
  if (window.__STARK_AUTO_UPDATE_STARTED) return;
  window.__STARK_AUTO_UPDATE_STARTED = true;

  var VERSION_URL = "/.netlify/functions/version";
  var CHECK_INTERVAL = 30000;
  var IDLE_REQUIRED = 120000;
  var isScannerPage = /(?:box-scanner|serial)\.html$/i.test(location.pathname);
  var lastActivityAt = Date.now();
  var inFlightRequests = 0;
  var currentVersion = "";
  var updateAvailable = false;
  var checking = false;

  function markActivity() { lastActivityAt = Date.now(); }
  ["pointerdown", "keydown", "input", "change", "submit"].forEach(function (name) {
    document.addEventListener(name, markActivity, true);
  });

  // Count normal API requests so an update never interrupts an active save/scan.
  if (typeof window.fetch === "function") {
    var originalFetch = window.fetch.bind(window);
    window.fetch = function () {
      inFlightRequests++;
      var result;
      try { result = originalFetch.apply(window, arguments); }
      catch (error) { inFlightRequests = Math.max(0, inFlightRequests - 1); throw error; }
      return Promise.resolve(result).finally(function () {
        inFlightRequests = Math.max(0, inFlightRequests - 1);
      });
    };
  }

  function hasFocusedUnsavedValue() {
    var active = document.activeElement;
    if (!active) return false;
    if (active.isContentEditable) return true;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) {
      if (active.tagName === "SELECT") return false;
      return String(active.value || "").trim().length > 0;
    }
    return false;
  }

  function scannerHasEnteredData() {
    if (!isScannerPage) return false;
    // Scanner pages can hold an unsubmitted batch in memory. If any visible
    // editable field still contains user-entered data, keep the page intact.
    var fields = document.querySelectorAll("input:not([type=hidden]):not([type=button]):not([type=submit]), textarea");
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      if (!field.disabled && !field.readOnly && String(field.value || "").trim()) {
        return true;
      }
    }
    return false;
  }

  function isSafeToReload() {
    if (document.visibilityState !== "visible") return false;
    if (Date.now() - lastActivityAt < IDLE_REQUIRED) return false;
    if (inFlightRequests > 0 || checking) return false;
    if (hasFocusedUnsavedValue()) return false;
    if (scannerHasEnteredData()) return false;
    if (document.querySelector("[aria-busy=true], .loading:not([hidden]), .is-loading")) return false;
    return true;
  }

  async function checkVersion() {
    if (checking || document.visibilityState !== "visible") return;
    checking = true;
    try {
      var response = await fetch(VERSION_URL, {
        method: "GET",
        cache: "no-store",
        headers: { "Accept": "application/json" }
      });
      if (!response.ok) return;
      var data = await response.json();
      if (!data || !data.version) return;
      if (!currentVersion) {
        currentVersion = String(data.version);
        return;
      }
      if (String(data.version) !== currentVersion) updateAvailable = true;
    } catch (_error) {
      // A temporary version-endpoint failure must never affect scanning.
    } finally {
      checking = false;
    }
    if (updateAvailable && isSafeToReload()) {
      // sessionStorage (including the approved operator/device session) survives
      // a same-tab reload. The updater never clears authentication data.
      location.reload();
    }
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") checkVersion();
  });
  window.setInterval(checkVersion, CHECK_INTERVAL);
  checkVersion();
})();
