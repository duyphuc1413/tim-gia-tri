(function () {
  "use strict";

  var cfg = window.TGT_CONFIG || {};
  var Billing = window.TimGiaTriBilling;
  var configured = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && typeof window.supabase.createClient === "function");

  var client = configured
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      })
    : null;

  var LOCAL_JOURNEY_KEY = "tim-gia-tri-v1";
  var LOCAL_HISTORY_KEY = "tim-gia-tri-history-v1";
  var LOCAL_OWNER_KEY = "tgt-local-owner";
  var PROFILE_COLUMNS = "id, email, phone, display_name, role, trial_ends_at, paid_until, reminder_opt_in, created_at";
  var PROFILE_COLUMNS_NO_ROLE = "id, email, phone, display_name, trial_ends_at, paid_until, reminder_opt_in, created_at";

  function anonEntitlement() {
    return Billing ? Billing.computeEntitlement(null) : { status: "anonymous", isPro: false, daysLeft: 0, hoursLeft: 0, expiresAt: null, label: "" };
  }

  var state = {
    configured: configured,
    user: null,
    profile: null,
    entitlement: anonEntitlement()
  };

  var listeners = [];
  var authEventListeners = [];
  var readyResolve = null;
  var readyPromise = new Promise(function (resolve) { readyResolve = resolve; });
  var isReady = false;
  var recoveryMode = false;
  var refreshSeq = 0;
  var lastProfileFetchAt = 0;
  var lastEntKey = "";

  function track(name, meta) {
    try {
      if (window.TGTAnalytics && typeof window.TGTAnalytics.track === "function") {
        window.TGTAnalytics.track(name, null, meta || {});
      }
    } catch (e) {}
  }

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function lsRemove(k) { try { window.localStorage.removeItem(k); } catch (e) {} }

  function emit() {
    lastEntKey = Billing ? Billing.entitlementKey(state.entitlement) : "";
    updateNavBadge();
    listeners.forEach(function (fn) {
      try { fn(getState()); } catch (e) {}
    });
  }

  /* info: { prevUid, uid } để nơi nhận biết người dùng có thực sự đổi không */
  function emitAuthEvent(event, info) {
    var detail = info || { prevUid: null, uid: state.user ? state.user.id : null };
    authEventListeners.forEach(function (fn) {
      try { fn(event, getState(), detail); } catch (e) {}
    });
  }

  function getState() {
    return {
      configured: state.configured,
      user: state.user,
      profile: state.profile,
      entitlement: state.entitlement
    };
  }

  function updateNavBadge() {
    var link = document.getElementById("accountNavLink");
    if (!link) return;
    var badge = Billing
      ? Billing.navBadge(state.configured, state.user, state.entitlement, new Date())
      : { text: state.user ? "Tài khoản" : "Gói Pro", status: "" };
    if (link.textContent !== badge.text) link.textContent = badge.text;
    if (badge.status) link.setAttribute("data-status", badge.status);
    else link.removeAttribute("data-status");
  }

  /* Tính lại quyền Pro theo giờ hiện tại (hết hạn dùng thử giữa chừng vẫn cập nhật đúng). */
  function recomputeEntitlement() {
    if (!Billing) return;
    state.entitlement = Billing.computeEntitlement(state.profile);
    if (Billing.entitlementKey(state.entitlement) !== lastEntKey) emit();
    else updateNavBadge();
  }

  function maybeTrackTrialStart(profile) {
    if (!profile || !profile.id || !profile.created_at) return;
    var created = new Date(profile.created_at).getTime();
    if (isNaN(created) || Date.now() - created > 3600000) return;
    if (state.entitlement.status !== "trial") return;
    var flag = "tgt-trial-start-sent:" + profile.id;
    if (lsGet(flag)) return;
    lsSet(flag, "1");
    track("trial_start", {});
  }

  function fetchProfileRow(uid) {
    return client
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", uid)
      .maybeSingle()
      .then(function (res) {
        if (res.error && /role/i.test(res.error.message || "")) {
          return client.from("profiles").select(PROFILE_COLUMNS_NO_ROLE).eq("id", uid).maybeSingle();
        }
        return res;
      });
  }

  /*
   * Lấy lại hồ sơ. Nhiều lần gọi song song: chỉ kết quả của lần gọi MỚI NHẤT được dùng,
   * và bỏ qua kết quả nếu người đăng nhập đã đổi trong lúc chờ.
   */
  function refreshProfile() {
    if (!client || !state.user) {
      state.profile = null;
      state.entitlement = anonEntitlement();
      emit();
      return Promise.resolve(null);
    }
    var uid = state.user.id;
    var seq = ++refreshSeq;
    return fetchProfileRow(uid).then(function (res) {
      if (seq !== refreshSeq || !state.user || state.user.id !== uid) return state.profile;
      lastProfileFetchAt = Date.now();
      if (!res.error && res.data && res.data.id === uid) {
        state.profile = res.data;
      } else if (!state.profile || state.profile.id !== uid) {
        state.profile = null;
      }
      state.entitlement = Billing ? Billing.computeEntitlement(state.profile) : state.entitlement;
      maybeTrackTrialStart(state.profile);
      emit();
      return state.profile;
    }, function () {
      if (seq !== refreshSeq || !state.user || state.user.id !== uid) return state.profile;
      if (!state.profile || state.profile.id !== uid) {
        state.profile = null;
        state.entitlement = anonEntitlement();
      }
      emit();
      return state.profile;
    });
  }

  function syncSession(session, event) {
    var nextUser = session && session.user ? session.user : null;
    var prevUid = state.user ? state.user.id : null;
    var nextUid = nextUser ? nextUser.id : null;

    if (!nextUser) {
      refreshSeq++;
      state.user = null;
      state.profile = null;
      state.entitlement = anonEntitlement();
      emit();
      return Promise.resolve();
    }

    state.user = nextUser;
    if (prevUid !== nextUid) {
      // Đổi người: xoá ngay hồ sơ/quyền của người trước, không để lọt sang người mới
      state.profile = null;
      state.entitlement = anonEntitlement();
      if (Billing) state.entitlement = Billing.computeEntitlement(null);
      return refreshProfile();
    }
    if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED" || event === "INITIAL_SESSION") {
      // Cùng người, chỉ làm mới token: không cần tải lại hồ sơ hay vẽ lại giao diện
      return Promise.resolve(state.profile);
    }
    return refreshProfile();
  }

  function onVisible() {
    if (document.visibilityState && document.visibilityState !== "visible") return;
    recomputeEntitlement();
    if (client && state.user && Date.now() - lastProfileFetchAt > 5 * 60 * 1000) refreshProfile();
  }

  function init() {
    updateNavBadge();
    if (!client) {
      isReady = true;
      readyResolve(getState());
      return;
    }

    client.auth.onAuthStateChange(function (event, session) {
      if (event === "PASSWORD_RECOVERY") recoveryMode = true;
      // Không gọi Supabase ngay trong callback (tránh khoá chéo của supabase-js)
      setTimeout(function () {
        var prevUid = state.user ? state.user.id : null;
        Promise.resolve(syncSession(session, event)).then(function () {
          var nextUid = state.user ? state.user.id : null;
          var name = event === "INITIAL_SESSION" && prevUid !== nextUid && nextUid ? "SIGNED_IN" : event;
          emitAuthEvent(name, { prevUid: prevUid, uid: nextUid });
        }, function () {});
      }, 0);
    });

    client.auth.getSession().then(function (res) {
      var session = res && res.data ? res.data.session : null;
      return syncSession(session, "INITIAL_SESSION");
    }).catch(function () {
      return syncSession(null, "INITIAL_SESSION");
    }).finally(function () {
      if (!isReady) {
        isReady = true;
        readyResolve(getState());
      }
    });

    document.addEventListener("visibilitychange", onVisible);
    setInterval(recomputeEntitlement, 5 * 60 * 1000);
  }

  /* ---------- Bài đang làm trên máy này thuộc về ai ---------- */
  function localHasJourney() {
    var raw = lsGet(LOCAL_JOURNEY_KEY);
    if (!raw) return false;
    try {
      var d = JSON.parse(raw);
      return Boolean(d && ((d.exps && Object.keys(d.exps).length) || (Array.isArray(d.selected) && d.selected.length)));
    } catch (e) {
      return false;
    }
  }

  var local = {
    hasJourney: localHasJourney,
    getOwner: function () { return lsGet(LOCAL_OWNER_KEY) || ""; },
    setOwner: function (uid) {
      if (uid) lsSet(LOCAL_OWNER_KEY, uid);
      else lsRemove(LOCAL_OWNER_KEY);
    },
    /** 'empty' | 'claim' | 'mine' | 'foreign' so với người đang đăng nhập */
    ownership: function () {
      var uid = state.user ? state.user.id : "";
      if (!Billing) return uid ? "mine" : "empty";
      return Billing.localOwnership(lsGet(LOCAL_OWNER_KEY) || "", uid, localHasJourney());
    },
    /** Xoá bài đang làm và lịch sử bản đồ trên máy này (không đụng tới đám mây). */
    clearJourney: function () {
      lsRemove(LOCAL_JOURNEY_KEY);
      lsRemove(LOCAL_HISTORY_KEY);
      lsRemove(LOCAL_OWNER_KEY);
    }
  };

  function wipeAllLocalData() {
    try {
      var keys = [];
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && (k.indexOf("tim-gia-tri-") === 0 || k.indexOf("tgt-") === 0)) keys.push(k);
      }
      keys.forEach(function (k) { window.localStorage.removeItem(k); });
    } catch (e) {}
    try {
      var sKeys = [];
      for (var j = 0; j < window.sessionStorage.length; j++) {
        var sk = window.sessionStorage.key(j);
        if (sk && (sk.indexOf("tim-gia-tri-") === 0 || sk.indexOf("tgt-") === 0)) sKeys.push(sk);
      }
      sKeys.forEach(function (k) { window.sessionStorage.removeItem(k); });
    } catch (e) {}
  }

  function clearLocalAuthTokens() {
    try {
      var keys = [];
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && k.indexOf("sb-") === 0 && k.indexOf("auth-token") >= 0) keys.push(k);
      }
      keys.forEach(function (k) { window.localStorage.removeItem(k); });
    } catch (e) {}
  }

  function requireClient() {
    if (!client) {
      return Promise.reject(new Error("Phần tài khoản chưa kết nối với máy chủ Supabase."));
    }
    return Promise.resolve(client);
  }

  function getRedirectUrl() {
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return new URL("account.html", window.location.href).toString();
    }
    return (cfg.siteUrl || "").replace(/\/+$/, "") + "/account.html";
  }

  function signInWithEmail(email, password) {
    return requireClient().then(function (sb) {
      return sb.auth.signInWithPassword({ email: email.trim(), password: password });
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  function signUpWithEmail(email, password, displayName) {
    return requireClient().then(function (sb) {
      return sb.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          emailRedirectTo: getRedirectUrl(),
          data: { full_name: (displayName || "").trim() }
        }
      });
    }).then(function (res) {
      if (res.error) throw res.error;
      track("signup", { confirmed: Boolean(res.data && res.data.session) });
      return res.data;
    });
  }

  function resetPassword(email) {
    return requireClient().then(function (sb) {
      return sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getRedirectUrl()
      });
    }).then(function (res) {
      if (res.error) throw res.error;
      return true;
    });
  }

  function updatePassword(newPassword) {
    return requireClient().then(function (sb) {
      return sb.auth.updateUser({ password: newPassword });
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  function signInWithGoogle() {
    return requireClient().then(function (sb) {
      return sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: getRedirectUrl() }
      });
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  function sendPhoneOtp(phoneInput) {
    var phone = Billing ? Billing.normalizeVnPhoneClient(phoneInput) : null;
    if (!phone) {
      return Promise.reject(new Error("Số điện thoại Việt Nam chưa đúng (ví dụ: 0901234567)."));
    }
    return requireClient().then(function (sb) {
      return sb.auth.signInWithOtp({ phone: phone });
    }).then(function (res) {
      if (res.error) throw res.error;
      return phone;
    });
  }

  function verifyPhoneOtp(phoneInput, token) {
    var phone = Billing ? Billing.normalizeVnPhoneClient(phoneInput) : null;
    if (!phone) {
      return Promise.reject(new Error("Số điện thoại không đúng."));
    }
    return requireClient().then(function (sb) {
      return sb.auth.verifyOtp({
        phone: phone,
        token: String(token || "").trim(),
        type: "sms"
      });
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data;
    });
  }

  /*
   * Đăng xuất trên máy này (scope "local"). Nếu máy chủ báo lỗi, vẫn xoá phiên trên máy
   * rồi báo lại để người dùng biết.
   */
  function signOut() {
    return requireClient().then(function (sb) {
      return sb.auth.signOut({ scope: "local" }).catch(function (err) {
        return { error: err || new Error("signOut failed") };
      });
    }).then(function (res) {
      if (res && res.error) {
        var prevUid = state.user ? state.user.id : null;
        clearLocalAuthTokens();
        syncSession(null, "SIGNED_OUT");
        emitAuthEvent("SIGNED_OUT", { prevUid: prevUid, uid: null });
        var e = new Error("Máy này đã thoát tài khoản, nhưng máy chủ chưa xác nhận (" + (res.error.message || "lỗi kết nối") + ").");
        e.partial = true;
        throw e;
      }
      return true;
    });
  }

  function updateProfile(patch) {
    return requireClient().then(function (sb) {
      if (!state.user) throw new Error("Bạn chưa đăng nhập.");
      var safe = {};
      if (typeof patch.display_name === "string") safe.display_name = patch.display_name.trim().slice(0, 80);
      if (typeof patch.reminder_opt_in === "boolean") safe.reminder_opt_in = patch.reminder_opt_in;
      return sb.from("profiles").update(safe).eq("id", state.user.id);
    }).then(function (res) {
      if (res.error) throw res.error;
      return refreshProfile();
    });
  }

  function invokeEdge(fnName, body) {
    return requireClient().then(function (sb) {
      return sb.auth.getSession().then(function (sRes) {
        var token = sRes && sRes.data && sRes.data.session ? sRes.data.session.access_token : "";
        if (!token) throw new Error("Bạn cần đăng nhập trước.");
        var url = cfg.supabaseUrl.replace(/\/+$/, "") + "/functions/v1/" + fnName;
        return fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
            apikey: cfg.supabaseAnonKey
          },
          body: JSON.stringify(body || {})
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (data) {
            if (!r.ok) {
              var fallback = {
                401: "Phiên đăng nhập đã hết, bạn đăng nhập lại nhé.",
                413: "Dữ liệu gửi đi quá lớn, bạn rút gọn bớt rồi thử lại.",
                429: "Bạn đã dùng hết lượt hôm nay, mai thử lại nhé.",
                503: "Máy chủ đang tạm bận, bạn thử lại sau ít phút."
              };
              var e = new Error((typeof data.error === "string" && data.error) || fallback[r.status] || "Máy chủ báo lỗi, bạn thử lại nhé.");
              e.status = r.status;
              throw e;
            }
            return data;
          });
        });
      });
    });
  }

  function createPayment(plan) {
    if (window.TGTAnalytics) {
      window.TGTAnalytics.track("checkout_start", null, { plan: plan });
    }
    return invokeEdge("create-payment", { plan: plan });
  }

  function requestAiAnalysis(payload) {
    return invokeEdge("ai-analysis", payload);
  }

  function deleteAccount() {
    return invokeEdge("delete-account", {}).then(function (data) {
      wipeAllLocalData();
      if (client) {
        client.auth.signOut({ scope: "local" }).catch(function () {}).then(function () { clearLocalAuthTokens(); });
      }
      return data;
    });
  }

  function getOrder(orderCode) {
    return requireClient().then(function (sb) {
      var code = String(orderCode || "").replace(/\D/g, "");
      if (!code) throw new Error("Mã đơn không hợp lệ.");
      return sb
        .from("orders")
        .select("order_code, plan, amount, status, checkout_url, created_at, paid_at")
        .eq("order_code", code)
        .maybeSingle();
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data || null;
    });
  }

  function listOrders() {
    return requireClient().then(function (sb) {
      return sb
        .from("orders")
        .select("order_code, plan, amount, status, checkout_url, created_at, paid_at")
        .order("created_at", { ascending: false })
        .limit(20);
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data || [];
    });
  }

  function listJourneys() {
    return requireClient().then(function (sb) {
      return sb
        .from("journeys")
        .select("id, title, data, created_at, updated_at, completed_at")
        .order("updated_at", { ascending: false })
        .limit(30);
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data || [];
    });
  }

  function getJourneyMeta(cloudId) {
    return requireClient().then(function (sb) {
      return sb.from("journeys").select("id, updated_at").eq("id", cloudId).maybeSingle();
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data || null;
    });
  }

  function getJourneyCloud(cloudId) {
    return requireClient().then(function (sb) {
      return sb.from("journeys").select("id, title, data, created_at, updated_at, completed_at").eq("id", cloudId).maybeSingle();
    }).then(function (res) {
      if (res.error) throw res.error;
      return res.data || null;
    });
  }

  /*
   * Lưu bài lên đám mây. Có cloudId thì cập nhật; nếu không còn dòng nào khớp (bản đã bị xoá
   * hoặc không phải của tài khoản này) thì bỏ id cũ và tạo bản mới.
   * expectUid: chặn ghi nếu người đăng nhập đã đổi giữa chừng.
   * Trả về { id, updated_at, inserted }.
   */
  function saveJourneyCloud(cloudId, title, data, completed, expectUid) {
    return requireClient().then(function (sb) {
      if (!state.user) throw new Error("Bạn chưa đăng nhập.");
      if (expectUid && state.user.id !== expectUid) throw new Error("Tài khoản vừa đổi, chưa đồng bộ.");
      var payload = {
        title: title || "Hành trình tìm giá trị",
        data: data,
        completed_at: completed ? new Date().toISOString() : null
      };
      function insert() {
        var ins = Object.assign({ user_id: state.user.id }, payload);
        return sb.from("journeys").insert(ins).select("id, updated_at").single().then(function (res) {
          if (res.error) throw res.error;
          return { id: res.data.id, updated_at: res.data.updated_at, inserted: true };
        });
      }
      if (!cloudId) return insert();
      return sb.from("journeys").update(payload).eq("id", cloudId).select("id, updated_at").then(function (res) {
        if (res.error && res.error.code !== "PGRST116") throw res.error;
        var rows = Array.isArray(res.data) ? res.data : (res.data ? [res.data] : []);
        if (!rows.length) return insert();
        return { id: rows[0].id, updated_at: rows[0].updated_at, inserted: false };
      });
    });
  }

  function deleteJourneyCloud(cloudId) {
    return requireClient().then(function (sb) {
      return sb.from("journeys").delete().eq("id", cloudId);
    }).then(function (res) {
      if (res.error) throw res.error;
      return true;
    });
  }

  window.TGTAccount = {
    isConfigured: function () { return state.configured; },
    isAdmin: function () { return Boolean(state.profile && state.profile.role === "admin"); },
    getClient: function () { return client; },
    ready: function () { return readyPromise; },
    getState: getState,
    refreshProfile: refreshProfile,
    onChange: function (fn) {
      if (typeof fn === "function") listeners.push(fn);
    },
    signInWithEmail: signInWithEmail,
    signUpWithEmail: signUpWithEmail,
    resetPassword: resetPassword,
    updatePassword: updatePassword,
    signInWithGoogle: signInWithGoogle,
    sendPhoneOtp: sendPhoneOtp,
    verifyPhoneOtp: verifyPhoneOtp,
    signOut: signOut,
    onAuthEvent: function (fn) {
      if (typeof fn === "function") authEventListeners.push(fn);
    },
    isRecovery: function () { return recoveryMode; },
    clearRecovery: function () { recoveryMode = false; },
    local: local,
    wipeAllLocalData: wipeAllLocalData,
    getOrder: getOrder,
    getJourneyMeta: getJourneyMeta,
    getJourneyCloud: getJourneyCloud,
    updateProfile: updateProfile,
    createPayment: createPayment,
    requestAiAnalysis: requestAiAnalysis,
    deleteAccount: deleteAccount,
    listOrders: listOrders,
    listJourneys: listJourneys,
    saveJourneyCloud: saveJourneyCloud,
    deleteJourneyCloud: deleteJourneyCloud
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
