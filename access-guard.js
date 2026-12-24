/* STARK QR browser-profile access guard.
   Include this script in the <head> of protected static pages. */
(function () {
  "use strict";
  if (window.__starkAccessGuardStarted) return;
  window.__starkAccessGuardStarted = true;

  const API = "https://starkqr-oq7x.onrender.com/api/access/status";
  const user = String(sessionStorage.getItem("wms_user") || "").trim().toUpperCase();
  const deviceId = String(localStorage.getItem("stark_access_device_id") || "");
  const sessionDeviceId = String(sessionStorage.getItem("wms_device_id") || "");

  document.documentElement.style.visibility = "hidden";

  function deny() {
    sessionStorage.removeItem("wms_user");
    sessionStorage.removeItem("wms_device_id");
    alert("STARK QR access is not approved for this browser profile. Please request approval again.");
    window.location.replace("login.html");
  }

  async function verify() {
    if (!user || !deviceId || sessionDeviceId !== deviceId) return false;
    const response = await fetch(API, {
      method: "POST",
      mode: "cors",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operator: user, deviceId: deviceId })
    });
    const data = await response.json();
    return Boolean(response.ok && data.success && data.approved);
  }

  verify().then(function (approved) {
    if (!approved) return deny();
    document.documentElement.style.visibility = "visible";
    window.setInterval(function () {
      verify().then(function (stillApproved) {
        if (!stillApproved) deny();
      }).catch(deny);
    }, 30000);
  }).catch(deny);
})();