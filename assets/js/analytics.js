(function () {
  "use strict";

  var SID_KEY = "tgt-funnel-sid";
  var SENT_ONCE = {};

  function getSessionId() {
    try {
      var sid = window.sessionStorage.getItem(SID_KEY);
      if (sid) return sid;
      sid = "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
      window.sessionStorage.setItem(SID_KEY, sid);
      return sid;
    } catch (e) {
      return "s_" + Date.now().toString(36);
    }
  }

  function track(eventName, step, meta, opts) {
    var cfg = window.TGT_CONFIG || {};
    var url = (cfg.supabaseUrl || "").replace(/\/+$/, "");
    var key = cfg.supabaseAnonKey || "";
    if (!url || !key || !eventName) return;

    if (opts && opts.once) {
      var k = eventName + ":" + (step || "");
      if (SENT_ONCE[k]) return;
      SENT_ONCE[k] = true;
    }

    var payload = {
      p_session_id: getSessionId(),
      p_event_name: String(eventName),
      p_step: typeof step === "number" ? step : null,
      p_meta: meta && typeof meta === "object" ? meta : {}
    };

    try {
      window.fetch(url + "/rest/v1/rpc/log_funnel_event", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          Authorization: "Bearer " + key
        },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  window.TGTAnalytics = {
    track: track
  };

  // Tự ghi nhận lượt xem trang và tiến độ bước hành trình.
  // File này có thể được nạp muộn (pro-loader): đọc bước hiện tại ngay khi nạp và nghe thêm sự kiện "tgt:step".
  var STEP_EVENTS = { 1: "step_1_start", 3: "step_3_filter", 5: "step_5_rank", 8: "step_8_result" };
  function onStep(step) {
    var n = Number(step);
    if (STEP_EVENTS[n]) track(STEP_EVENTS[n], n, {}, { once: true });
  }

  var hooked = false;
  function hookApp() {
    if (hooked) return;
    hooked = true;
    track("page_view", null, { path: window.location.pathname.slice(0, 80) }, { once: true });

    window.addEventListener("tgt:step", function (e) {
      onStep(e && e.detail ? e.detail.step : null);
    });

    var App = window.TimGiaTriApp;
    if (App && typeof App.getStep === "function") {
      try { onStep(App.getStep()); } catch (e) {}
    }
    if (App && typeof App.onStepChange === "function") {
      App.onStepChange(onStep);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hookApp);
  } else {
    hookApp();
  }
})();
