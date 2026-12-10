/**
 * Nạp phần tài khoản / Pro / đồng bộ đám mây khi thật sự cần, để lần tải đầu của
 * trang chủ nhẹ. Bài tự làm 7 bước chạy trọn vẹn kể cả khi file này không nạp được gì
 * (mất mạng, CDN lỗi): app.js không phụ thuộc vào các script bên dưới.
 *
 * Nạp khi: đã đăng nhập (localStorage có khóa "sb-…auth-token"), có bản đồng bộ đám mây,
 * URL có access_token / code= / loadJourney= / ref=, người dùng tới Bước 8,
 * bấm phần tử có data-needs-pro, hoặc trình duyệt rảnh sau khoảng 4 giây.
 */
(function () {
  "use strict";

  var SUPABASE_SRC = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
  var SUPABASE_SRI = "sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV";
  var LOCAL_SCRIPTS = [
    "assets/js/config.js",
    "assets/js/billing-core.js",
    "assets/js/growth-core.js",
    "assets/js/share-card.js",
    "assets/js/analytics.js",
    "assets/js/auth.js",
    "assets/js/pro.js"
  ];
  var IDLE_DELAY_MS = 4000;

  var loadPromise = null;

  function addScript(src, attrs) {
    return new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = src;
      s.async = false;
      if (attrs) {
        Object.keys(attrs).forEach(function (k) { s.setAttribute(k, attrs[k]); });
      }
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
  }

  function load() {
    if (loadPromise) return loadPromise;
    var failed = [];
    var chain = addScript(SUPABASE_SRC, { integrity: SUPABASE_SRI, crossorigin: "anonymous" })
      .then(function (ok) { if (!ok) failed.push("supabase-js"); });
    LOCAL_SCRIPTS.forEach(function (src) {
      chain = chain.then(function () {
        return addScript(src).then(function (ok) { if (!ok) failed.push(src); });
      });
    });
    loadPromise = chain.then(function () {
      return { ok: failed.length === 0, failed: failed };
    });
    return loadPromise;
  }

  window.TGTProLoader = { load: load };

  function hasAuthOrCloudState() {
    try {
      var ls = window.localStorage;
      if (ls.getItem("tim-gia-tri-cloud-id")) return true;
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (k && k.indexOf("sb-") === 0 && k.indexOf("auth-token") >= 0) return true;
      }
    } catch (e) {}
    return false;
  }

  function urlNeedsPro() {
    var s = (window.location.search || "") + "&" + (window.location.hash || "");
    return /access_token|[?&#]code=|loadJourney=|[?&#]ref=/.test(s);
  }

  function currentStep() {
    var App = window.TimGiaTriApp;
    return App && typeof App.getStep === "function" ? App.getStep() : 0;
  }

  if (hasAuthOrCloudState() || urlNeedsPro() || currentStep() === 8) {
    load();
    return;
  }

  window.addEventListener("tgt:step", function onStep(e) {
    if (e && e.detail && e.detail.step === 8) {
      window.removeEventListener("tgt:step", onStep);
      load();
    }
  });

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t && t.closest && t.closest("[data-needs-pro]")) load();
  }, true);

  function whenIdle() {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(function () { load(); }, { timeout: IDLE_DELAY_MS });
    } else {
      load();
    }
  }

  function scheduleIdle() {
    setTimeout(whenIdle, IDLE_DELAY_MS);
  }

  if (document.readyState === "complete") scheduleIdle();
  else window.addEventListener("load", scheduleIdle);
})();
