(function () {
  "use strict";

  var LEGACY_CLOUD_ID_KEY = "tim-gia-tri-cloud-id";
  var CLOUD_MAP_PREFIX = "tgt-cloud:";
  var SYNC_LOCK_PREFIX = "tgt-sync-lock:";
  var PENDING_COMPARE_KEY = "tgt-pending-compare";
  var SYNC_LOCK_TTL_MS = 15000;

  var syncTimer = null;
  var syncPromise = null;
  var syncDirty = false;
  var conflict = null; // { uid, jid, id, cloudUpdatedAt }
  var lastStatus = { kind: "idle", text: "", action: null };
  var activeProTab = "ai";
  var lastRenderSig = "";
  var lastJourneyId = "";
  var lastKnownUid = null;
  var tabTag = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "className") node.className = attrs[k];
        else if (k === "textContent") node.textContent = attrs[k];
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function lsRemove(k) { try { window.localStorage.removeItem(k); } catch (e) {} }

  /* ---------- Bản đồ cloud id: mỗi tài khoản, mỗi bài (journeyId) một id riêng ---------- */
  function readCloudMap(uid) {
    if (!uid) return {};
    try {
      var m = JSON.parse(lsGet(CLOUD_MAP_PREFIX + uid) || "{}");
      return m && typeof m === "object" ? m : {};
    } catch (e) {
      return {};
    }
  }
  function writeCloudMap(uid, map) {
    if (!uid) return;
    lsSet(CLOUD_MAP_PREFIX + uid, JSON.stringify(map || {}));
  }
  function getCloudEntry(uid, jid) {
    if (!uid || !jid) return null;
    var e = readCloudMap(uid)[jid];
    if (typeof e === "string") return { id: e, syncedAt: "" };
    return e && e.id ? e : null;
  }
  function setCloudEntry(uid, jid, entry) {
    if (!uid || !jid) return;
    var map = readCloudMap(uid);
    map[jid] = { id: entry.id, syncedAt: entry.syncedAt || "" };
    writeCloudMap(uid, map);
  }
  function removeCloudEntry(uid, jid) {
    if (!uid || !jid) return;
    var map = readCloudMap(uid);
    if (map[jid]) {
      delete map[jid];
      writeCloudMap(uid, map);
    }
  }

  function currentJourneyId() {
    var App = window.TimGiaTriApp;
    if (!App) return "";
    try { return App.getState().journeyId || ""; } catch (e) { return ""; }
  }

  /* Khoá cloud id cũ (một id chung cho cả máy): chỉ nhận lại nếu đúng bài đang làm của tài khoản này. */
  var legacyChecked = false;
  function migrateLegacyCloudId(uid, jid) {
    var Account = window.TGTAccount;
    var legacy = lsGet(LEGACY_CLOUD_ID_KEY);
    if (legacyChecked || !legacy || !Account || typeof Account.getJourneyCloud !== "function") {
      legacyChecked = true;
      return Promise.resolve();
    }
    legacyChecked = true;
    if (getCloudEntry(uid, jid)) {
      lsRemove(LEGACY_CLOUD_ID_KEY);
      return Promise.resolve();
    }
    return Account.getJourneyCloud(legacy).then(function (row) {
      if (row && row.data && row.data.journeyId && row.data.journeyId === jid) {
        setCloudEntry(uid, jid, { id: row.id, syncedAt: row.updated_at });
      }
      lsRemove(LEGACY_CLOUD_ID_KEY);
    }).catch(function () {
      // Lỗi mạng: thử lại lần sau
      legacyChecked = false;
    });
  }

  function formatDateVi(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  }

  function buildJourneyTitle(snapshot) {
    var rank = Array.isArray(snapshot.ranking) ? snapshot.ranking : [];
    var d = new Date();
    var monthYear = (d.getMonth() + 1) + "/" + d.getFullYear();
    if (rank.length >= 2) {
      return "Bản đồ " + monthYear + " · " + rank.slice(0, 3).join(", ");
    }
    return "Hành trình " + monthYear;
  }

  /* ---------- Trạng thái đồng bộ có màu: ok / saving / error / conflict / idle ---------- */
  function paintStatus(node) {
    if (!node) return;
    node.textContent = "";
    node.setAttribute("data-sync-state", lastStatus.kind);
    if (!lastStatus.text) return;
    node.appendChild(el("span", { className: "sync-dot", "aria-hidden": "true" }));
    node.appendChild(el("span", null, lastStatus.text));
    var a = lastStatus.action;
    if (a && a.href) {
      node.appendChild(document.createTextNode(" "));
      node.appendChild(el("a", { className: "sync-action", href: a.href }, a.label));
    } else if (a && typeof a.run === "function") {
      node.appendChild(document.createTextNode(" "));
      var b = el("button", { type: "button", className: "btn-link sync-action" }, a.label);
      b.addEventListener("click", a.run);
      node.appendChild(b);
    }
  }

  function setSyncStatus(kind, text, action) {
    lastStatus = { kind: kind, text: text || "", action: action || null };
    paintStatus(document.getElementById("cloudSyncNote"));
    paintStatus(document.getElementById("proCloudStatus"));
  }

  function timeNow() {
    return new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  }

  function snapshotHasData(snap) {
    return Object.keys(snap.exps || {}).length > 0 || (snap.selected && snap.selected.length > 0);
  }

  /* Có được đồng bộ không. Trả về { ok, uid, reason, action } */
  function syncEligibility() {
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    if (!Account || !App) return { ok: false, reason: "Phần tài khoản chưa tải xong." };
    var accState = Account.getState();
    if (!accState.configured) return { ok: false, reason: "Trang chưa kết nối máy chủ, bài chỉ lưu trên máy này." };
    if (!accState.user) return { ok: false, reason: "Bạn chưa đăng nhập nên bài chỉ lưu trên máy này.", action: { href: "account.html", label: "Đăng nhập" } };
    if (!accState.entitlement.isPro) {
      return { ok: false, reason: "Gói Pro đã hết hạn, gia hạn để đồng bộ.", action: { href: "account.html?plan=yearly&return=step8", label: "Gia hạn" } };
    }
    var uid = accState.user.id;
    var local = Account.local;
    if (local) {
      var own = local.ownership();
      if (own === "foreign") {
        return { ok: false, uid: uid, reason: "Bài trên máy này đang thuộc tài khoản khác nên chưa đồng bộ lên tài khoản của bạn." };
      }
      if (own === "claim") local.setOwner(uid);
    }
    return { ok: true, uid: uid };
  }

  function isRlsError(err) {
    if (!err) return false;
    return err.code === "42501" || /row-level security|violates row level/i.test(err.message || "");
  }

  function syncNow(manual) {
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    var Billing = window.TimGiaTriBilling;
    var elig = syncEligibility();
    if (!elig.ok) {
      if (manual) setSyncStatus("error", elig.reason, elig.action);
      return Promise.resolve();
    }
    var uid = elig.uid;
    var snap = App.getState();
    var jid = snap.journeyId || "";

    if (conflict && conflict.uid === uid && conflict.jid === jid) {
      showConflictBanner();
      if (manual) setSyncStatus("conflict", "Có bản mới hơn từ thiết bị khác. Chọn bản muốn giữ ở khung phía trên.");
      return Promise.resolve();
    }

    if (syncPromise) {
      syncDirty = true;
      if (manual) setSyncStatus("saving", "Đang lưu, phần bạn vừa sửa sẽ được lưu tiếp ngay sau đó.");
      return syncPromise;
    }

    if (!snapshotHasData(snap)) {
      if (manual) setSyncStatus("idle", "Bài còn trống, chưa có gì để lưu.");
      return Promise.resolve();
    }

    var lockKey = SYNC_LOCK_PREFIX + uid + ":" + jid;
    if (Billing && !Billing.canTakeSyncLock(lsGet(lockKey), tabTag, new Date(), SYNC_LOCK_TTL_MS)) {
      if (manual) setSyncStatus("saving", "Một tab khác đang lưu bài này, trang sẽ thử lại sau vài giây.");
      scheduleCloudSync(4000);
      return Promise.resolve();
    }
    lsSet(lockKey, Date.now() + "|" + tabTag);

    syncDirty = false;
    setSyncStatus("saving", "Đang lưu lên đám mây…");

    function save(cloudId) {
      // Lấy bản mới nhất ngay lúc ghi
      var data = App.getState();
      return Account.saveJourneyCloud(cloudId, buildJourneyTitle(data), data, data.step === 8, uid);
    }

    syncPromise = migrateLegacyCloudId(uid, jid).then(function () {
      var entry = getCloudEntry(uid, jid);
      if (!entry) return save(null);
      return Account.getJourneyMeta(entry.id).then(function (meta) {
        if (!meta) {
          removeCloudEntry(uid, jid);
          return save(null);
        }
        if (Billing && Billing.compareCloudVersion(meta.updated_at, entry.syncedAt) === "cloud-newer") {
          var c = new Error("conflict");
          c.conflict = { uid: uid, jid: jid, id: entry.id, cloudUpdatedAt: meta.updated_at };
          throw c;
        }
        return save(entry.id);
      });
    }).then(function (row) {
      if (row && row.id) {
        var curUid = Account.getState().user ? Account.getState().user.id : null;
        if (curUid === uid) setCloudEntry(uid, jid, { id: row.id, syncedAt: row.updated_at });
      }
      setSyncStatus("ok", "Đã lưu lên đám mây lúc " + timeNow() + ".");
    }).catch(function (err) {
      if (err && err.conflict) {
        conflict = err.conflict;
        syncDirty = false;
        setSyncStatus("conflict", "Có bản mới hơn từ thiết bị khác. Chọn bản muốn giữ ở khung phía trên.");
        showConflictBanner();
        return;
      }
      if (isRlsError(err)) {
        syncDirty = false;
        setSyncStatus("error", "Gói Pro đã hết hạn, gia hạn để đồng bộ.", { href: "account.html?plan=yearly&return=step8", label: "Gia hạn" });
        if (Account.refreshProfile) Account.refreshProfile();
        return;
      }
      setSyncStatus("error",
        "Chưa lưu lên đám mây được" + (err && err.message ? " (" + err.message + ")" : "") + ". Bài vẫn nằm an toàn trên máy này.",
        { label: "Thử lại", run: function () { syncNow(true); } });
    }).then(finish, finish);

    function finish() {
      var cur = lsGet(lockKey);
      if (cur && cur.split("|")[1] === tabTag) lsRemove(lockKey);
      syncPromise = null;
      if (syncDirty) {
        syncDirty = false;
        scheduleCloudSync(600);
      }
    }
    return syncPromise;
  }

  function scheduleCloudSync(delay) {
    var elig = syncEligibility();
    if (!elig.ok) return;
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      syncTimer = null;
      syncNow(false);
    }, typeof delay === "number" ? delay : 1800);
  }

  /* ---------- Khung thông báo phía trên bài (xung đột, bài của tài khoản khác…) ---------- */
  function noticeMount() {
    var existing = document.getElementById("tgtSyncNotice");
    if (existing) return existing;
    var anchor = document.getElementById("cloudRestoreBanner") || document.getElementById("cloudSyncNote");
    if (!anchor || !anchor.parentNode) return null;
    var box = el("div", { id: "tgtSyncNotice", className: "cloud-restore-banner tgt-notice", role: "status", "aria-live": "polite" });
    box.hidden = true;
    anchor.parentNode.insertBefore(box, anchor);
    return box;
  }

  function hideNotice() {
    var box = document.getElementById("tgtSyncNotice");
    if (box) { box.hidden = true; box.textContent = ""; }
  }

  function showNotice(text, buttons) {
    var box = noticeMount();
    if (!box) return;
    box.textContent = "";
    box.appendChild(el("span", null, text));
    var acts = el("span", { className: "tgt-notice-actions" });
    buttons.forEach(function (b) {
      var btn = el("button", { type: "button", className: "btn btn-small " + (b.primary ? "btn-primary" : "btn-ghost") }, b.label);
      btn.addEventListener("click", b.run);
      acts.appendChild(btn);
    });
    box.appendChild(acts);
    box.hidden = false;
  }

  function showConflictBanner() {
    if (!conflict) return;
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    var c = conflict;
    showNotice(
      "Có bản mới hơn từ thiết bị khác (lưu lúc " + formatDateVi(c.cloudUpdatedAt) + "). Bạn muốn giữ bản nào?",
      [
        {
          label: "Tải bản mới về máy này",
          primary: true,
          run: function () {
            setSyncStatus("saving", "Đang tải bản mới từ đám mây…");
            Account.getJourneyCloud(c.id).then(function (row) {
              if (!row || !row.data) throw new Error("Không tìm thấy bản trên đám mây.");
              conflict = null;
              hideNotice();
              App.loadState(row.data, { noScroll: true });
              setCloudEntry(c.uid, currentJourneyId() || c.jid, { id: row.id, syncedAt: row.updated_at });
              setSyncStatus("ok", "Đã tải bản mới từ đám mây lúc " + timeNow() + ".");
              if (App.getStep() === 8) renderProSection(true);
            }).catch(function (err) {
              setSyncStatus("error", "Chưa tải được bản mới" + (err && err.message ? " (" + err.message + ")" : "") + ".",
                { label: "Thử lại", run: showConflictBanner });
            });
          }
        },
        {
          label: "Giữ bản trên máy này",
          run: function () {
            setCloudEntry(c.uid, c.jid, { id: c.id, syncedAt: c.cloudUpdatedAt });
            conflict = null;
            hideNotice();
            syncNow(true);
          }
        }
      ]
    );
  }

  function clearLocalJourneyAndReload() {
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    if (App && typeof App.clearLocal === "function") {
      App.clearLocal();
      return;
    }
    if (Account && Account.local) Account.local.clearJourney();
    window.location.reload();
  }

  /* Đăng xuất: hỏi có xoá bài trên máy này không (mặc định giữ). */
  function promptAfterSignOut(prevUid) {
    var Account = window.TGTAccount;
    if (!Account || !Account.local || !Account.local.hasJourney()) return;
    if (Account.local.getOwner() !== prevUid) return;
    showNotice("Bạn đã đăng xuất. Bài đang làm vẫn nằm trên máy này. Nếu đây là máy dùng chung, bạn nên xoá bài khỏi máy.", [
      {
        label: "Xoá bài khỏi máy này",
        run: function () {
          if (!window.confirm("Xoá bài đang làm và lịch sử bản đồ trên máy này? Bản đã lưu trên đám mây vẫn còn.")) return;
          clearLocalJourneyAndReload();
        }
      },
      { label: "Giữ lại", primary: true, run: hideNotice }
    ]);
  }

  /* Người khác đăng nhập trên cùng máy: không tự đồng bộ bài của người trước. */
  function checkLocalOwnership() {
    var Account = window.TGTAccount;
    if (!Account || !Account.local) return;
    var st = Account.getState();
    if (!st.user) return;
    var own = Account.local.ownership();
    if (own === "claim") {
      Account.local.setOwner(st.user.id);
      return;
    }
    if (own !== "foreign") return;
    setSyncStatus("idle", "Bài trên máy này đang thuộc tài khoản khác nên chưa đồng bộ lên tài khoản của bạn.");
    showNotice("Bài đang làm trên máy này được tạo khi một tài khoản khác đăng nhập. Trang chưa đồng bộ bài này lên tài khoản của bạn.", [
      {
        label: "Đưa bài này vào tài khoản của tôi",
        primary: true,
        run: function () {
          Account.local.setOwner(st.user.id);
          hideNotice();
          syncNow(true);
        }
      },
      {
        label: "Xoá bài khỏi máy này",
        run: function () {
          if (!window.confirm("Xoá bài đang làm trên máy này? Bài trên đám mây của tài khoản kia vẫn còn.")) return;
          clearLocalJourneyAndReload();
        }
      },
      { label: "Để nguyên, không đồng bộ", run: hideNotice }
    ]);
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- Xuất báo cáo PDF A4 trình bày sẵn (Pro) ---------- */
  function openDesignedPdfReport() {
    var App = window.TimGiaTriApp;
    var Core = window.TimGiaTriCore;
    var Billing = window.TimGiaTriBilling;
    if (!App || !Core) return;

    var snap = App.getState();
    var rank = App.getRanking();
    var exps = App.getExperiences();
    var defs = snap.definitions || {};
    var extras = snap.extras || {};
    var goals = Array.isArray(extras.goals) ? extras.goals : [];
    var aiReport = extras.aiReport && Array.isArray(extras.aiReport.sections) ? extras.aiReport : null;
    var dateStr = Core.formatVietnameseDate(new Date());
    var domainMap = {};
    if (Billing && Billing.LIFE_DOMAINS) {
      Billing.LIFE_DOMAINS.forEach(function (d) { domainMap[d.id] = d.label; });
    }

    var win = window.open("", "_blank");
    if (!win) {
      window.alert("Trình duyệt đang chặn cửa sổ bật lên (pop-up). Bạn cho phép mở cửa sổ mới để xem bản in PDF nhé.");
      return;
    }

    var rankRows = rank.map(function (v, i) {
      var d = defs[v] || { def: "", act: "" };
      return (
        "<div class='card'>" +
          "<div class='row-head'><span class='num'>#" + (i + 1) + "</span><h3>" + escapeHtml(v) + "</h3></div>" +
          (d.def ? "<p><strong>Với tôi nghĩa là:</strong> " + escapeHtml(d.def) + "</p>" : "") +
          (d.act ? "<p><strong>Hành động tuần này:</strong> " + escapeHtml(d.act) + "</p>" : "") +
        "</div>"
      );
    }).join("");

    var aiHtml = aiReport
      ? "<section><h2>Luận giải viết riêng cho bạn</h2>" +
        (aiReport.headline ? "<p class='headline'>" + escapeHtml(aiReport.headline) + "</p>" : "") +
        aiReport.sections.map(function (s) {
          return "<div class='card'><h3>" + escapeHtml(s.title) + "</h3><p>" + escapeHtml(s.body) + "</p></div>";
        }).join("") +
        "</section>"
      : "";

    var goalsHtml = goals.length
      ? "<section><h2>Kế hoạch BE–DO–HAVE theo giá trị</h2>" +
        goals.map(function (g) {
          return (
            "<div class='card'>" +
              "<div class='row-head'><h3>" + escapeHtml(domainMap[g.domain] || g.domain) + "</h3>" +
              (g.linkedValue ? "<span class='tag'>Giá trị: " + escapeHtml(g.linkedValue) + "</span>" : "") +
              "</div>" +
              (g.be ? "<p><strong>BE (Trở thành):</strong> " + escapeHtml(g.be) + "</p>" : "") +
              (g.doText ? "<p><strong>DO (Làm đều đặn):</strong> " + escapeHtml(g.doText) + "</p>" : "") +
              (g.have ? "<p><strong>HAVE (Kết quả):</strong> " + escapeHtml(g.have) + "</p>" : "") +
              (g.reverseCheck ? "<p class='muted'><strong>Kiểm tra ngược:</strong> " + escapeHtml(g.reverseCheck) + "</p>" : "") +
            "</div>"
          );
        }).join("") +
        "</section>"
      : "";

    var antiHtml = snap.antis && snap.antis.length
      ? "<section><h2>Những điều tôi không chịu nổi</h2><p>" + escapeHtml(snap.antis.join(" · ")) + "</p></section>"
      : "";

    var expHtml = exps.length
      ? "<section><h2>Bằng chứng sống</h2>" +
        exps.map(function (e) {
          return "<p><strong>" + escapeHtml(e.label) + ":</strong> " + escapeHtml(e.text) + "</p>";
        }).join("") +
        "</section>"
      : "";

    var html =
      "<!doctype html><html lang='vi'><head><meta charset='utf-8' />" +
      "<title>Bản đồ giá trị cốt lõi · " + escapeHtml(dateStr) + "</title>" +
      "<style>" +
      "@page{size:A4;margin:18mm 18mm 20mm}" +
      "body{font-family:Georgia,'Times New Roman',serif;color:#1d1b18;line-height:1.65;max-width:740px;margin:0 auto;padding:24px}" +
      "header{border-bottom:2px solid #a93226;padding-bottom:14px;margin-bottom:22px}" +
      ".kicker{font-family:system-ui,sans-serif;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#a93226;margin:0 0 6px}" +
      "h1{font-size:28px;margin:0 0 6px}" +
      ".meta{font-family:system-ui,sans-serif;font-size:13px;color:#666;margin:0}" +
      ".headline{font-size:16px;font-style:italic;color:#a93226;margin:0 0 12px}" +
      "h2{font-size:17px;border-bottom:1px solid #ddd6ca;padding-bottom:6px;margin:24px 0 12px;color:#1d1b18}" +
      ".card{border:1px solid #e3ddd2;border-left:3px solid #a93226;padding:12px 14px;margin-bottom:10px;page-break-inside:avoid}" +
      ".row-head{display:flex;align-items:baseline;gap:10px;margin-bottom:4px}" +
      ".num{font-family:system-ui,sans-serif;font-weight:700;color:#a93226;font-size:13px}" +
      "h3{margin:0;font-size:16px}" +
      ".tag{font-family:system-ui,sans-serif;font-size:12px;color:#6b5c4d;margin-left:auto}" +
      "p{margin:4px 0;font-size:14px}" +
      ".muted{color:#5c564f}" +
      ".print-bar{font-family:system-ui,sans-serif;background:#f7f4ee;border:1px solid #ddd6ca;padding:12px 16px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;gap:12px}" +
      ".print-bar button{background:#a93226;color:#fff;border:none;padding:8px 16px;font-weight:600;cursor:pointer;border-radius:4px}" +
      "footer{margin-top:28px;padding-top:12px;border-top:1px solid #ddd6ca;font-size:12px;color:#666;font-style:italic}" +
      "@media print{.print-bar{display:none}body{padding:0}}" +
      "</style></head><body>" +
      "<div class='print-bar'><span>Chọn <strong>Lưu dưới dạng PDF (Save as PDF)</strong> trong hộp thoại in để lưu file A4.</span>" +
      "<button type='button' onclick='window.print()'>In / Lưu PDF</button></div>" +
      "<header><p class='kicker'>Tìm Giá Trị · Bản báo cáo cá nhân</p>" +
      "<h1>Bản đồ giá trị cốt lõi của tôi</h1>" +
      "<p class='meta'>Ngày lập: " + escapeHtml(dateStr) + "</p></header>" +
      "<section><h2>Thứ tự giá trị cốt lõi</h2>" + rankRows + "</section>" +
      aiHtml + goalsHtml + antiHtml + expHtml +
      "<footer>Nhắc mình: soi lại sau 24 giờ, hằng tháng và làm lại hằng năm. Đừng hỏi “tôi muốn trở thành người thế nào?”, hãy hỏi “đời tôi đã chứng minh tôi là người thế nào?”.</footer>" +
      "</body></html>";

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  /* ---------- Khối Viral miễn phí: Tải ảnh chia sẻ & Mời so sánh 2 người ---------- */
  function buildShareAndCompareBox(App, Core, accState) {
    var snap = App.getState();
    var rank = App.getRanking();
    if (!rank.length) return null;

    var box = el("div", { className: "growth-share-box" });

    // Nếu người dùng đến từ link mời so sánh, hiện lời nhắc quay lại xem ngay
    var pendingHash = "";
    try { pendingHash = window.sessionStorage.getItem(PENDING_COMPARE_KEY) || ""; } catch (e) {}
    if (!pendingHash) {
      try {
        var v2 = JSON.parse(window.localStorage.getItem(PENDING_COMPARE_KEY + "-v2") || "null");
        if (v2 && typeof v2.code === "string" && Number(v2.expiresAt) > Date.now()) pendingHash = v2.code;
      } catch (e) {}
    }
    if (pendingHash) {
      var banner = el("div", { className: "compare-return-banner" });
      banner.appendChild(el("span", null, "Có người bạn đang mời bạn so sánh giá trị."));
      banner.appendChild(el("a", {
        className: "btn btn-primary btn-small",
        href: "compare.html#p=" + encodeURIComponent(pendingHash)
      }, "Xem Bản đồ giao thoa →"));
      box.appendChild(banner);
    }

    var head = el("div", { className: "growth-share-head" });
    head.appendChild(el("p", { className: "sec-tag" }, "Chia sẻ & So sánh · Miễn phí"));
    head.appendChild(el("h4", null, "Lưu ảnh Bản đồ giá trị, hoặc mời người thương / đồng sáng lập so sánh"));
    head.appendChild(el("p", null,
      "Tải ảnh về để đăng Story / Facebook, hoặc tạo link so sánh riêng (link chỉ chứa tên ngắn và Top 5 giá trị, không gửi gì lên máy chủ)."));
    box.appendChild(head);

    var nameRow = el("div", { className: "growth-name-row" });
    var defaultName = (accState && accState.profile && accState.profile.display_name) ? accState.profile.display_name : "";
    var nameInput = el("input", {
      type: "text",
      maxlength: "40",
      placeholder: "Tên hiển thị trên ảnh / link so sánh (tùy chọn)",
      "aria-label": "Tên hiển thị trên ảnh hoặc link so sánh"
    });
    nameInput.value = defaultName;
    nameRow.appendChild(nameInput);
    box.appendChild(nameRow);

    var actions = el("div", { className: "growth-share-actions" });
    var msg = el("p", { className: "growth-share-msg", role: "status", "aria-live": "polite" });

    var storyBtn = el("button", { type: "button", className: "btn btn-primary btn-small" }, "Tải ảnh Story (9:16)");
    storyBtn.addEventListener("click", function () {
      if (!window.TGTShareCard) return;
      window.TGTShareCard.download("story", {
        name: nameInput.value.trim(),
        ranking: rank,
        antis: snap.antis || [],
        definitions: snap.definitions || {},
        dateStr: Core.formatVietnameseDate(new Date())
      });
      msg.textContent = "Đã tải ảnh Story (1080×1920) về máy.";
    });

    var fbBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "Tải ảnh Facebook / LinkedIn (16:9)");
    fbBtn.addEventListener("click", function () {
      if (!window.TGTShareCard) return;
      window.TGTShareCard.download("landscape", {
        name: nameInput.value.trim(),
        ranking: rank,
        antis: snap.antis || [],
        definitions: snap.definitions || {},
        dateStr: Core.formatVietnameseDate(new Date())
      });
      msg.textContent = "Đã tải ảnh ngang (1200×630) về máy.";
    });

    var cmpBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "Sao chép link mời so sánh 2 người");
    cmpBtn.addEventListener("click", function () {
      var Growth = window.TimGiaTriGrowth;
      if (!Growth) return;
      var encoded = Growth.encodeCompareProfile({
        name: nameInput.value.trim(),
        ranking: rank.slice(0, 5),
        antis: (snap.antis || []).slice(0, 3)
      });
      if (!encoded) return;
      var base = window.location.href.replace(/[#?].*$/, "").replace(/\/[^/]*$/, "/");
      var url = base + "compare.html#p=" + encoded;

      if (window.TGTAnalytics) {
        window.TGTAnalytics.track("compare_invite_copy", 8, {});
      }

      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(url).then(function () {
          msg.textContent = "Đã sao chép link mời! Gửi cho người thương, bạn thân hoặc đồng sáng lập để cùng xem Bản đồ giao thoa.";
        }).catch(function () {
          msg.textContent = "Link so sánh: " + url;
        });
      } else {
        msg.textContent = "Link so sánh: " + url;
      }
    });

    var openCmpLink = el("a", { className: "btn btn-ghost btn-small", href: "compare.html" }, "Mở trang So sánh →");
    var dailyLink = el("a", { className: "btn btn-ghost btn-small", href: "daily.html" }, "Câu hỏi mỗi ngày & Lịch nhắc →");

    actions.appendChild(storyBtn);
    actions.appendChild(fbBtn);
    actions.appendChild(cmpBtn);
    actions.appendChild(openCmpLink);
    actions.appendChild(dailyLink);
    box.appendChild(actions);
    box.appendChild(msg);

    return box;
  }

  /* ---------- Soft Paywall với Blurred Preview cho người dùng miễn phí ---------- */
  function buildProUpsell(App, Billing, accState) {
    var rank = App.getRanking();
    var top1 = rank[0] || "giá trị #1";
    var top2 = rank[1] || "giá trị #2";

    if (window.TGTAnalytics) {
      window.TGTAnalytics.track("paywall_view", 8, { loggedIn: !!accState.user, status: accState.entitlement ? accState.entitlement.status : "anonymous" }, { once: true });
    }

    var box = el("div", { className: "pro-upsell" });
    var head = el("div", { className: "pro-upsell-head" });
    head.appendChild(el("p", { className: "sec-tag" }, "Mở khóa bản đầy đủ · Tìm Giá Trị Pro"));
    head.appendChild(el("h4", null, "Bản luận giải riêng về “" + top1 + "” & “" + top2 + "”, cùng các công cụ giúp sống đúng giá trị"));
    head.appendChild(el("p", null,
      "Bài 7 bước và ảnh chia sẻ luôn miễn phí. Nâng cấp Pro (hoặc dùng thử miễn phí 3 ngày) để mở bản phân tích viết riêng cho bạn, kế hoạch BE–DO–HAVE, check-in hằng tuần và ma trận quyết định."));
    box.appendChild(head);

    // Preview mờ cá nhân hóa từ chính Top 2 của người dùng
    var preview = el("div", { className: "pro-preview-card" });
    preview.appendChild(el("p", { className: "pro-preview-kicker" }, "XEM TRƯỚC BÁO CÁO VIẾT RIÊNG CHO BẠN"));
    preview.appendChild(el("p", { className: "pro-preview-headline" }, "Trục chính: “" + top1 + "” đi đầu, “" + top2 + "” làm nền"));
    var blurGrid = el("div", { className: "pro-preview-blur", "aria-hidden": "true" });
    [
      "1. 6 khoảnh khắc bạn đã kể cho thấy bạn hay ra quyết định theo kiểu nào, và vì sao bạn hăng hái nhất khi…",
      "2. Chỗ giằng co giữa " + top1 + " và " + top2 + ": những lúc dễ làm bạn thấy có lỗi hoặc bứt rứt…",
      "3. Kiểu việc và môi trường dễ làm bạn kiệt sức, nhìn từ ranh giới đỏ của bạn…",
      "4. Kế hoạch tập 30 ngày và cách chấm điểm quyết định theo Top 5…"
    ].forEach(function (line) {
      blurGrid.appendChild(el("p", null, line));
    });
    preview.appendChild(blurGrid);
    box.appendChild(preview);

    var list = el("ul", { className: "pro-feature-list" });
    [
      "Bản luận giải (AI) đọc thẳng những gì bạn đã viết và Top 5 của bạn.",
      "Bước 8: đặt mục tiêu BE–DO–HAVE cho 7 lĩnh vực đời sống.",
      "Check-in hằng tuần & Ma trận quyết định tính theo Top 5.",
      "Lưu đám mây, đồng bộ nhiều thiết bị, giữ lịch sử nhiều năm, xuất báo cáo PDF A4."
    ].forEach(function (t) {
      list.appendChild(el("li", null, t));
    });
    box.appendChild(list);

    var foot = el("div", { className: "pro-upsell-foot" });
    var ctaLabel = accState.user ? "Mở khóa Tìm Giá Trị Pro →" : "Dùng thử miễn phí 3 ngày →";
    var ctaLink = el("a", { className: "btn btn-primary", href: "account.html?plan=yearly&return=step8" }, ctaLabel);
    ctaLink.addEventListener("click", function () {
      if (window.TGTAnalytics) {
        window.TGTAnalytics.track("pro_cta_click", 8, { loggedIn: !!accState.user });
      }
    });
    foot.appendChild(ctaLink);
    foot.appendChild(el("span", { className: "pro-price-hint" },
      "Chỉ " + Billing.formatVnd(Billing.PLANS.yearly.price) + "/năm (tiết kiệm " + Billing.yearlySavingsPercent() + "%)"));
    box.appendChild(foot);
    return box;
  }

  /* ---------- Tab 1: Báo cáo luận giải chuyên sâu (AI) ---------- */
  function renderAiTab(container, App, Account) {
    var extras = App.getExtras();
    var report = extras.aiReport && Array.isArray(extras.aiReport.sections) ? extras.aiReport : null;

    var head = el("div", { className: "pro-tab-head" });
    head.appendChild(el("h4", null, "Bản luận giải viết riêng cho bạn"));
    head.appendChild(el("p", { className: "intro" },
      "Bản này đọc 6 khoảnh khắc ở Bước 1, Top 5 giá trị và những điều bạn không chịu nổi, rồi chỉ ra trục chính, chỗ giằng co bên trong và những cái bẫy dễ làm bạn kiệt sức."));
    container.appendChild(head);

    var statusMsg = el("p", { className: "pro-status-note", role: "status", "aria-live": "polite" });
    var genBtn = el("button", { type: "button", className: "btn btn-primary btn-small" },
      report ? "Tạo lại bản luận giải mới" : "Tạo bản luận giải");
    var bodyWrap = el("div", { className: "ai-report-body" });

    function drawReport(rep) {
      bodyWrap.textContent = "";
      if (!rep) {
        bodyWrap.appendChild(el("p", { className: "empty-note" },
          "Bấm nút ở trên để tạo bản luận giải 4 phần cho bảng giá trị của bạn. Bản này tự lưu lên đám mây và có trong file PDF A4."));
        return;
      }
      if (rep.headline) {
        bodyWrap.appendChild(el("p", { className: "ai-headline" }, rep.headline));
      }
      rep.sections.forEach(function (sec) {
        var card = el("div", { className: "ai-section-card" });
        card.appendChild(el("h5", null, sec.title));
        card.appendChild(el("p", null, sec.body));
        bodyWrap.appendChild(card);
      });
      if (rep.generatedAt) {
        bodyWrap.appendChild(el("p", { className: "pro-status-note" },
          "Tạo lúc " + formatDateVi(rep.generatedAt) + (rep.mode === "structured" ? " · Phân tích theo khung có sẵn." : " · Phân tích bằng AI.")));
      }
    }

    genBtn.addEventListener("click", function () {
      var snap = App.getState();
      var rank = App.getRanking();
      if (rank.length < 3) {
        statusMsg.textContent = "Cần xếp hạng xong ít nhất 3 giá trị rồi mới phân tích được.";
        return;
      }
      genBtn.disabled = true;
      statusMsg.textContent = "Đang đọc bảng giá trị và những gì bạn đã viết…";
      if (window.TGTAnalytics) {
        window.TGTAnalytics.track("ai_report_generate", 8, {});
      }
      Account.requestAiAnalysis({
        ranking: rank.slice(0, 5),
        antis: snap.antis || [],
        definitions: snap.definitions || {},
        experiences: App.getExperiences()
      }).then(function (res) {
        if (res && res.report) {
          var cur = App.getExtras();
          cur.aiReport = res.report;
          App.setExtras(cur);
          drawReport(res.report);
          statusMsg.textContent = "Xong bản luận giải, đã lưu vào bài của bạn.";
        } else {
          statusMsg.textContent = "Chưa nhận được kết quả. Bạn thử lại nhé.";
        }
      }).catch(function (err) {
        statusMsg.textContent = (err && err.message) ? err.message : "Không kết nối được máy chủ phân tích.";
      }).finally(function () {
        genBtn.disabled = false;
      });
    });

    container.appendChild(genBtn);
    container.appendChild(statusMsg);
    drawReport(report);
    container.appendChild(bodyWrap);
  }

  /* ---------- Tab 2: Bước 8 BE-DO-HAVE ---------- */
  function renderBdhTab(container, App, Billing) {
    container.appendChild(el("h4", null, "Bước 8 · Đặt mục tiêu theo mô hình BE – DO – HAVE"));
    container.appendChild(el("p", { className: "intro" },
      "Chọn một lĩnh vực, gắn nó với một giá trị trong top của bạn, rồi đi ngược lại: muốn có điều đó (HAVE), tôi cần đều đặn làm gì (DO), và cần trở thành người thế nào (BE)?"));

    var extras = App.getExtras();
    var goals = Billing.sanitizeGoals(extras.goals || []);
    var rank = App.getRanking();
    var listWrap = el("div", { className: "bdh-list" });

    function saveGoals(nextGoals) {
      goals = nextGoals;
      var cur = App.getExtras();
      cur.goals = goals;
      App.setExtras(cur);
    }

    function renderGoalCards() {
      listWrap.textContent = "";
      if (!goals.length) {
        listWrap.appendChild(el("p", { className: "empty-note" },
          "Chưa có mục tiêu nào. Bấm “+ Thêm mục tiêu lĩnh vực” bên dưới, bắt đầu với lĩnh vực quan trọng nhất lúc này."));
        return;
      }

      goals.forEach(function (g, idx) {
        var card = el("div", { className: "bdh-card" });

        var topRow = el("div", { className: "bdh-row-top" });
        var domSel = el("select", { "aria-label": "Lĩnh vực đời sống" });
        Billing.LIFE_DOMAINS.forEach(function (d) {
          var opt = el("option", { value: d.id }, d.label);
          if (d.id === g.domain) opt.selected = true;
          domSel.appendChild(opt);
        });
        domSel.addEventListener("change", function () {
          goals[idx].domain = domSel.value;
          saveGoals(goals);
        });

        var valSel = el("select", { "aria-label": "Giá trị gắn với mục tiêu" });
        valSel.appendChild(el("option", { value: "" }, "Gắn với giá trị nào?"));
        rank.forEach(function (v, ri) {
          var opt = el("option", { value: v }, "#" + (ri + 1) + " " + v);
          if (v === g.linkedValue) opt.selected = true;
          valSel.appendChild(opt);
        });
        valSel.addEventListener("change", function () {
          goals[idx].linkedValue = valSel.value;
          saveGoals(goals);
        });

        var rmBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "Xóa");
        rmBtn.addEventListener("click", function () {
          goals.splice(idx, 1);
          saveGoals(goals);
          renderGoalCards();
        });

        topRow.appendChild(domSel);
        topRow.appendChild(valSel);
        topRow.appendChild(rmBtn);
        card.appendChild(topRow);

        var grid = el("div", { className: "bdh-grid" });
        [
          ["be", "BE: Tôi cần trở thành người thế nào?", "Ví dụ: người giữ lời hứa với chính mình về giờ ngủ và vận động"],
          ["doText", "DO: Việc cụ thể tôi làm đều đặn?", "Ví dụ: tập 30 phút vào 6h30 sáng thứ 2–4–6, không nhận họp sau 19h"],
          ["have", "HAVE: Kết quả nhìn thấy được?", "Ví dụ: đủ sức bền chơi với con cuối tuần và giảm kiệt sức"]
        ].forEach(function (f) {
          var col = el("div", { className: "bdh-field" });
          col.appendChild(el("label", null, f[1]));
          var ta = el("textarea", { rows: "2", placeholder: f[2] });
          ta.value = g[f[0]] || "";
          ta.addEventListener("input", function () {
            goals[idx][f[0]] = ta.value;
            saveGoals(goals);
          });
          col.appendChild(ta);
          grid.appendChild(col);
        });
        card.appendChild(grid);

        var revWrap = el("div", { className: "bdh-field bdh-reverse" });
        revWrap.appendChild(el("label", null, "Kiểm tra ngược: mục tiêu này có vô tình đạp lên giá trị xếp cao hơn không?"));
        var revInp = el("input", {
          type: "text",
          placeholder: "Ví dụ: không, vẫn giữ trọn bữa tối với gia đình"
        });
        revInp.value = g.reverseCheck || "";
        revInp.addEventListener("input", function () {
          goals[idx].reverseCheck = revInp.value;
          saveGoals(goals);
        });
        revWrap.appendChild(revInp);
        card.appendChild(revWrap);

        listWrap.appendChild(card);
      });
    }

    renderGoalCards();
    container.appendChild(listWrap);

    var addBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "+ Thêm mục tiêu lĩnh vực");
    addBtn.addEventListener("click", function () {
      var used = {};
      goals.forEach(function (g) { used[g.domain] = true; });
      var nextDom = Billing.LIFE_DOMAINS[0].id;
      for (var i = 0; i < Billing.LIFE_DOMAINS.length; i++) {
        if (!used[Billing.LIFE_DOMAINS[i].id]) { nextDom = Billing.LIFE_DOMAINS[i].id; break; }
      }
      goals.push({
        domain: nextDom,
        be: "",
        doText: "",
        have: "",
        linkedValue: rank[0] || "",
        reverseCheck: ""
      });
      saveGoals(goals);
      renderGoalCards();
    });
    container.appendChild(addBtn);
  }

  /* ---------- Tab 3: Check-in sống đúng giá trị hằng tuần ---------- */
  function renderCheckinTab(container, App) {
    var Growth = window.TimGiaTriGrowth;
    var rank = App.getRanking().slice(0, 5);
    var extras = App.getExtras();
    var checkins = Array.isArray(extras.checkins) ? extras.checkins.slice() : [];

    container.appendChild(el("h4", null, "Check-in sống đúng giá trị (2 phút cuối tuần)"));
    container.appendChild(el("p", { className: "intro" },
      "Tuần qua bạn sống đúng từng giá trị trong Top 5 tới đâu (1 = lệch xa, 5 = sống trọn)? Lưu đều mỗi tuần để xem chỉ số đồng điệu thay đổi thế nào."));

    var draftScores = {};
    rank.forEach(function (v) { draftScores[v] = 3; });

    var form = el("div", { className: "checkin-form" });
    var liveScore = el("p", { className: "checkin-live-score" }, "Chỉ số đồng điệu tuần này: 60%");

    function updateLive() {
      var pct = Growth ? Growth.computeCheckinScore(draftScores, rank) : 60;
      liveScore.textContent = "Chỉ số đồng điệu tuần này: " + pct + "%";
    }

    rank.forEach(function (v, idx) {
      var row = el("div", { className: "checkin-row" });
      row.appendChild(el("span", { className: "checkin-label" }, "#" + (idx + 1) + " " + v));
      var pills = el("div", { className: "checkin-pills" });
      [1, 2, 3, 4, 5].forEach(function (num) {
        var btn = el("button", {
          type: "button",
          className: "checkin-pill" + (num === 3 ? " active" : "")
        }, String(num));
        btn.addEventListener("click", function () {
          draftScores[v] = num;
          Array.prototype.forEach.call(pills.children, function (c) { c.classList.remove("active"); });
          btn.classList.add("active");
          updateLive();
        });
        pills.appendChild(btn);
      });
      row.appendChild(pills);
      form.appendChild(row);
    });

    var noteInp = el("input", {
      type: "text",
      maxlength: "250",
      placeholder: "Ghi chú 1 dòng: tuần này điều gì giúp bạn sống đúng (hoặc làm bạn lệch) giá trị?"
    });
    form.appendChild(noteInp);
    form.appendChild(liveScore);

    var saveBtn = el("button", { type: "button", className: "btn btn-primary btn-small" }, "Lưu Check-in tuần này");
    var histWrap = el("div", { className: "checkin-history" });

    function drawHistory() {
      histWrap.textContent = "";
      if (!checkins.length) {
        histWrap.appendChild(el("p", { className: "empty-note" }, "Chưa có lịch sử check-in nào."));
        return;
      }
      histWrap.appendChild(el("h5", null, "Lịch sử Check-in (" + checkins.length + " lần)"));
      checkins.slice(0, 10).forEach(function (c) {
        var item = el("div", { className: "checkin-hist-item" });
        var meta = el("div", { className: "checkin-hist-meta" });
        meta.appendChild(el("strong", null, c.pct + "%"));
        meta.appendChild(el("span", null, formatDateVi(c.date)));
        item.appendChild(meta);
        var barTrack = el("div", { className: "checkin-bar-track" });
        var barFill = el("div", { className: "checkin-bar-fill" });
        barFill.style.width = Math.max(4, Math.min(100, c.pct || 0)) + "%";
        barTrack.appendChild(barFill);
        item.appendChild(barTrack);
        if (c.note) item.appendChild(el("p", { className: "checkin-hist-note" }, c.note));
        histWrap.appendChild(item);
      });
    }

    saveBtn.addEventListener("click", function () {
      var pct = Growth ? Growth.computeCheckinScore(draftScores, rank) : 60;
      checkins.unshift({
        date: new Date().toISOString(),
        scores: Object.assign({}, draftScores),
        note: noteInp.value.trim(),
        pct: pct
      });
      checkins = checkins.slice(0, 52);
      var cur = App.getExtras();
      cur.checkins = checkins;
      App.setExtras(cur);
      noteInp.value = "";
      drawHistory();
    });

    form.appendChild(saveBtn);
    container.appendChild(form);
    drawHistory();
    container.appendChild(histWrap);
  }

  /* ---------- Tab 4: Ma trận ra quyết định có trọng số Top 5 ---------- */
  function renderDecisionTab(container, App) {
    var Growth = window.TimGiaTriGrowth;
    var rank = App.getRanking().slice(0, 5);
    var extras = App.getExtras();
    var dec = (extras.decision && typeof extras.decision === "object")
      ? extras.decision
      : {
          question: "",
          options: [
            { name: "Phương án A", scores: {} },
            { name: "Phương án B", scores: {} }
          ]
        };
    if (!Array.isArray(dec.options) || dec.options.length < 2) {
      dec.options = [
        { name: "Phương án A", scores: {} },
        { name: "Phương án B", scores: {} }
      ];
    }

    function persist() {
      var cur = App.getExtras();
      cur.decision = dec;
      App.setExtras(cur);
    }

    container.appendChild(el("h4", null, "Ma trận ra quyết định theo trọng số Top 5"));
    container.appendChild(el("p", { className: "intro" },
      "Đang phân vân đổi việc, nhận dự án hay chọn hướng đi? Chấm từng phương án từ 1–5 theo Top 5 giá trị. Trang tự nhân hệ số (#1 = 5x, #2 = 4x, ..., #5 = 1x) để chỉ ra phương án hợp với giá trị của bạn nhất."));

    var qInp = el("input", {
      type: "text",
      maxlength: "200",
      placeholder: "Ví dụ: Nên nhận lời mời công ty mới hay ở lại xây team hiện tại?"
    });
    qInp.value = dec.question || "";
    qInp.addEventListener("input", function () {
      dec.question = qInp.value;
      persist();
    });
    container.appendChild(qInp);

    var optWrap = el("div", { className: "decision-options" });
    var resultWrap = el("div", { className: "decision-results" });

    function drawResults() {
      resultWrap.textContent = "";
      if (!Growth) return;
      var ranked = Growth.scoreDecisionOptions(dec.options, rank);
      if (!ranked.length) return;
      resultWrap.appendChild(el("h5", null, "Phương án nào hợp giá trị nhất"));
      ranked.forEach(function (r, idx) {
        var row = el("div", { className: "decision-res-row" + (idx === 0 ? " top" : "") });
        row.appendChild(el("strong", null, (idx === 0 ? "★ " : "") + r.name));
        row.appendChild(el("span", null, r.pct + "% phù hợp (" + r.weighted + "/" + r.maxWeight + " điểm trọng số)"));
        resultWrap.appendChild(row);
      });
    }

    function drawOptions() {
      optWrap.textContent = "";
      dec.options.forEach(function (opt, oIdx) {
        var card = el("div", { className: "decision-card" });
        var head = el("div", { className: "decision-card-head" });
        var nameInp = el("input", { type: "text", maxlength: "120", placeholder: "Tên phương án" });
        nameInp.value = opt.name || "";
        nameInp.addEventListener("input", function () {
          dec.options[oIdx].name = nameInp.value;
          persist();
          drawResults();
        });
        head.appendChild(nameInp);
        if (dec.options.length > 2) {
          var rm = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "Xóa");
          rm.addEventListener("click", function () {
            dec.options.splice(oIdx, 1);
            persist();
            drawOptions();
            drawResults();
          });
          head.appendChild(rm);
        }
        card.appendChild(head);

        rank.forEach(function (v, vIdx) {
          var row = el("div", { className: "decision-val-row" });
          row.appendChild(el("span", null, "#" + (vIdx + 1) + " " + v + " (×" + (5 - vIdx) + ")"));
          var sel = el("select", { "aria-label": v });
          var curVal = (opt.scores && opt.scores[v]) ? Number(opt.scores[v]) : 3;
          [1, 2, 3, 4, 5].forEach(function (n) {
            var o = el("option", { value: String(n) }, n + " / 5");
            if (n === curVal) o.selected = true;
            sel.appendChild(o);
          });
          sel.addEventListener("change", function () {
            if (!dec.options[oIdx].scores) dec.options[oIdx].scores = {};
            dec.options[oIdx].scores[v] = Number(sel.value);
            persist();
            drawResults();
          });
          row.appendChild(sel);
          card.appendChild(row);
        });

        optWrap.appendChild(card);
      });
    }

    drawOptions();
    drawResults();
    container.appendChild(optWrap);

    if (dec.options.length < 4) {
      var addOptBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "+ Thêm phương án");
      addOptBtn.addEventListener("click", function () {
        if (dec.options.length >= 4) return;
        dec.options.push({ name: "Phương án " + String.fromCharCode(65 + dec.options.length), scores: {} });
        persist();
        drawOptions();
        drawResults();
      });
      container.appendChild(addOptBtn);
    }
    container.appendChild(resultWrap);
  }

  /* ---------- Render Bước 8: Viral Box + Pro Workspace ---------- */
  function renderSignature(accState) {
    var ent = accState.entitlement || {};
    return [accState.configured ? 1 : 0, accState.user ? accState.user.id : "", ent.status || "", ent.isPro ? 1 : 0].join("|");
  }

  function renderProSection(force) {
    var mount = document.getElementById("proResultMount");
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    var Billing = window.TimGiaTriBilling;
    var Core = window.TimGiaTriCore;
    if (!mount || !Account || !App || !Billing || !Core) return;

    var accState = Account.getState();
    var sig = renderSignature(accState);
    // Không dựng lại khi trạng thái tài khoản không đổi (tránh mất chữ đang gõ, tab đang mở)
    if (!force && sig === lastRenderSig && mount.childNodes.length) return;
    lastRenderSig = sig;

    mount.textContent = "";

    // 1. Luôn hiển thị khối Chia sẻ ảnh & Mời so sánh 2 người (miễn phí cho mọi user)
    var shareBox = buildShareAndCompareBox(App, Core, accState);
    if (shareBox) mount.appendChild(shareBox);

    // 2. Chưa Pro hoặc chưa đăng nhập -> hiện Soft Paywall kèm preview mờ cá nhân hóa
    if (!accState.configured || !accState.user || !accState.entitlement.isPro) {
      mount.appendChild(buildProUpsell(App, Billing, accState));
      return;
    }

    // 3. Đang dùng thử / gói Pro -> Pro Workspace 4 tab
    var wrap = el("div", { className: "pro-workspace" });

    var bar = el("div", { className: "pro-toolbar" });
    var info = el("div");
    info.appendChild(el("strong", null, "Tìm Giá Trị Pro · " + accState.entitlement.label));
    var statusP = el("p", { id: "proCloudStatus", className: "pro-status-note cloud-sync-status" });
    info.appendChild(statusP);
    bar.appendChild(info);

    var btns = el("div", { className: "pro-toolbar-actions" });
    var syncBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "Lưu đám mây ngay");
    syncBtn.addEventListener("click", function () {
      syncBtn.disabled = true;
      Promise.resolve(syncNow(true)).then(function () { syncBtn.disabled = false; }, function () { syncBtn.disabled = false; });
    });
    var pdfBtn = el("button", { type: "button", className: "btn btn-primary btn-small" }, "Xuất báo cáo PDF A4");
    pdfBtn.addEventListener("click", openDesignedPdfReport);
    var accLink = el("a", { className: "btn btn-ghost btn-small", href: "account.html" }, "Lịch sử & Tài khoản");
    btns.appendChild(syncBtn);
    btns.appendChild(pdfBtn);
    btns.appendChild(accLink);
    bar.appendChild(btns);
    wrap.appendChild(bar);

    var tabs = el("div", { className: "pro-tabs", role: "tablist" });
    var tabBody = el("div", { className: "pro-tab-panel" });

    var tabDefs = [
      { id: "ai", label: "Luận giải AI" },
      { id: "bdh", label: "Bước 8 · BE–DO–HAVE" },
      { id: "checkin", label: "Check-in tuần" },
      { id: "decision", label: "Ma trận quyết định" }
    ];

    function renderActiveTab() {
      tabBody.textContent = "";
      Array.prototype.forEach.call(tabs.children, function (btn) {
        btn.classList.toggle("active", btn.getAttribute("data-tab") === activeProTab);
      });
      if (activeProTab === "ai") renderAiTab(tabBody, App, Account);
      else if (activeProTab === "bdh") renderBdhTab(tabBody, App, Billing);
      else if (activeProTab === "checkin") renderCheckinTab(tabBody, App);
      else if (activeProTab === "decision") renderDecisionTab(tabBody, App);
    }

    tabDefs.forEach(function (t) {
      var btn = el("button", {
        type: "button",
        className: "pro-tab-btn" + (t.id === activeProTab ? " active" : ""),
        "data-tab": t.id,
        role: "tab"
      }, t.label);
      btn.addEventListener("click", function () {
        activeProTab = t.id;
        renderActiveTab();
      });
      tabs.appendChild(btn);
    });

    wrap.appendChild(tabs);
    wrap.appendChild(tabBody);
    renderActiveTab();
    mount.appendChild(wrap);

    if (!lastStatus.text) {
      var elig = syncEligibility();
      if (elig.ok) setSyncStatus("idle", "Bạn sửa gì, trang tự lưu lên đám mây.");
      else setSyncStatus("idle", elig.reason, elig.action);
    } else {
      paintStatus(statusP);
    }
  }

  /* ---------- Khôi phục từ đám mây (?loadJourney= hoặc banner thiết bị mới) ---------- */
  function stripLoadJourneyParam() {
    if (!window.history || typeof window.history.replaceState !== "function") return;
    var params = new URLSearchParams(window.location.search);
    if (!params.has("loadJourney")) return;
    params.delete("loadJourney");
    var q = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (q ? "?" + q : "") + "#hanh-trinh");
  }

  function adoptCloudRow(row, uid) {
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    if (!App.loadState(row.data, { noScroll: true })) return false;
    if (Account.local) Account.local.setOwner(uid);
    var jid = currentJourneyId();
    if (jid) setCloudEntry(uid, jid, { id: row.id, syncedAt: row.updated_at });
    lastJourneyId = jid;
    conflict = null;
    hideNotice();
    if (App.getStep() === 8) renderProSection(true);
    return true;
  }

  var restoreRunForUid = "";
  function checkCloudRestore() {
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    if (!Account || !App) return;
    var accState = Account.getState();
    if (!accState.configured || !accState.user) return;
    var uid = accState.user.id;
    if (restoreRunForUid === uid) return;
    restoreRunForUid = uid;

    var params = new URLSearchParams(window.location.search);
    var requestedId = params.get("loadJourney");

    if (requestedId) {
      Account.getJourneyCloud(requestedId).then(function (row) {
        if (!Account.getState().user || Account.getState().user.id !== uid) return;
        stripLoadJourneyParam();
        if (!row || !row.data) {
          setSyncStatus("error", "Không tìm thấy bản lưu này trong tài khoản đang đăng nhập.");
          return;
        }
        var snap = App.getState();
        var sameJourney = row.data.journeyId && row.data.journeyId === snap.journeyId;
        if (snapshotHasData(snap) && !sameJourney) {
          var ok = window.confirm("Mở bản “" + (row.title || "Hành trình") + "” từ đám mây sẽ thay bài đang làm trên máy này. Phần chưa lưu lên đám mây sẽ mất. Tiếp tục?");
          if (!ok) return;
        }
        if (adoptCloudRow(row, uid)) {
          setSyncStatus("ok", "Đã mở bản lưu đám mây: " + (row.title || "") + ".");
          var wiz = document.getElementById("hanh-trinh");
          if (wiz && typeof wiz.scrollIntoView === "function") {
            wiz.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      }).catch(function (err) {
        restoreRunForUid = "";
        setSyncStatus("error", "Chưa mở được bản lưu" + (err && err.message ? " (" + err.message + ")" : "") + ".",
          { label: "Thử lại", run: checkCloudRestore });
      });
      return;
    }

    Account.listJourneys().then(function (list) {
      if (!list || !list.length) return;
      if (!Account.getState().user || Account.getState().user.id !== uid) return;
      var banner = document.getElementById("cloudRestoreBanner");
      if (!banner) return;
      banner.textContent = "";
      if (snapshotHasData(App.getState())) {
        banner.hidden = true;
        return;
      }
      var latest = list[0];
      banner.hidden = false;
      banner.appendChild(el("span", null,
        "Bạn có bản lưu trên đám mây (“" + (latest.title || "Hành trình trước") + "”, cập nhật " + formatDateVi(latest.updated_at) + ")."));
      var restoreBtn = el("button", { type: "button", className: "btn btn-primary btn-small" }, "Khôi phục về máy này");
      restoreBtn.addEventListener("click", function () {
        if (adoptCloudRow(latest, uid)) {
          banner.hidden = true;
          setSyncStatus("ok", "Đã khôi phục từ đám mây.");
        }
      });
      banner.appendChild(restoreBtn);
    }).catch(function () {
      restoreRunForUid = "";
    });
  }

  /* ---------- Bài được bắt đầu lại / nhập file / mở bản khác (app.js phát sự kiện) ---------- */
  function onJourneyReset(e) {
    var Account = window.TGTAccount;
    var d = (e && e.detail) || {};
    var st = Account ? Account.getState() : null;
    var uid = st && st.user ? st.user.id : "";
    if (d.reason === "restart" || d.reason === "import") {
      if (uid) {
        if (d.journeyId) removeCloudEntry(uid, d.journeyId);
        if (lastJourneyId) removeCloudEntry(uid, lastJourneyId);
        var nowJid = currentJourneyId();
        if (nowJid) removeCloudEntry(uid, nowJid);
      }
      conflict = null;
      hideNotice();
      if (Account && Account.local) Account.local.setOwner(uid);
      setSyncStatus("idle", uid ? "Bài mới, trang sẽ lưu thành một bản riêng trên đám mây." : "");
    } else if (d.reason === "load") {
      if (Account && Account.local && uid) Account.local.setOwner(uid);
    }
    lastJourneyId = currentJourneyId();
  }

  /* ---------- Khởi tạo: chạy đúng cả khi được nạp muộn (sau DOMContentLoaded) ---------- */
  var booted = false;
  var bootTries = 0;
  function boot() {
    if (booted) return;
    var Account = window.TGTAccount;
    var App = window.TimGiaTriApp;
    if (!Account || !App) {
      if (bootTries++ < 40) setTimeout(boot, 250);
      return;
    }
    booted = true;
    lastJourneyId = currentJourneyId();
    lastKnownUid = Account.getState().user ? Account.getState().user.id : null;

    window.addEventListener("tgt:journey-reset", onJourneyReset);

    App.onSave(function (snap) {
      if (snap && snap.journeyId && snap.journeyId !== lastJourneyId) {
        // Bài đổi id mà không có sự kiện reset: coi như bài mới, không gắn vào bản cũ
        lastJourneyId = snap.journeyId;
      }
      scheduleCloudSync();
    });
    App.onStepChange(function (step) {
      if (step === 8) renderProSection(true);
    });

    Account.onChange(function (st) {
      var uid = st.user ? st.user.id : null;
      if (uid !== lastKnownUid) {
        conflict = null;
        lastStatus = { kind: "idle", text: "", action: null };
        paintStatus(document.getElementById("cloudSyncNote"));
      }
      lastKnownUid = uid;
      if (App.getStep() === 8) renderProSection(false);
    });

    if (typeof Account.onAuthEvent === "function") {
      Account.onAuthEvent(function (event, st, info) {
        var prevUid = info ? info.prevUid : null;
        var uid = info ? info.uid : null;
        if (event === "SIGNED_OUT" && prevUid) {
          restoreRunForUid = "";
          promptAfterSignOut(prevUid);
          return;
        }
        if (uid && prevUid !== uid) {
          hideNotice();
          checkLocalOwnership();
          checkCloudRestore();
        }
      });
    }

    // Đang đứng sẵn ở Bước 8 khi Pro được nạp muộn: vẽ ngay
    if (App.getStep() === 8) renderProSection(true);

    Account.ready().then(function () {
      checkLocalOwnership();
      checkCloudRestore();
      if (App.getStep() === 8) renderProSection(false);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
