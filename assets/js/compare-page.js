(function () {
  "use strict";

  var STORAGE_KEY = "tim-gia-tri-v1";
  // sessionStorage: mã thô (pro.js đang đọc key này). localStorage: { code, expiresAt } giữ 7 ngày.
  var PENDING_COMPARE_KEY = "tgt-pending-compare";
  var PENDING_COMPARE_LOCAL_KEY = "tgt-pending-compare-v2";
  var PENDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  var SVG_NS = "http://www.w3.org/2000/svg";

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "className") node.className = attrs[k];
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  function setStatus(text) {
    var s = document.getElementById("compareStatus");
    if (s) s.textContent = text || "";
  }

  /* ---------- Lời mời đang chờ (giữ 7 ngày) ---------- */
  function savePending(code) {
    try { window.sessionStorage.setItem(PENDING_COMPARE_KEY, code); } catch (e) {}
    try {
      window.localStorage.setItem(PENDING_COMPARE_LOCAL_KEY, JSON.stringify({
        code: code,
        expiresAt: Date.now() + PENDING_TTL_MS
      }));
    } catch (e) {}
  }

  function readPending() {
    try {
      var raw = window.localStorage.getItem(PENDING_COMPARE_LOCAL_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj.code === "string" && Number(obj.expiresAt) > Date.now()) return obj.code;
        window.localStorage.removeItem(PENDING_COMPARE_LOCAL_KEY);
      }
    } catch (e) {}
    try { return window.sessionStorage.getItem(PENDING_COMPARE_KEY) || ""; } catch (e) {}
    return "";
  }

  function clearPending() {
    try { window.sessionStorage.removeItem(PENDING_COMPARE_KEY); } catch (e) {}
    try { window.localStorage.removeItem(PENDING_COMPARE_LOCAL_KEY); } catch (e) {}
  }

  function loadLocalProfile() {
    var Core = window.TimGiaTriCore;
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      var clean = Core ? Core.sanitizeSavedState(parsed) : parsed;
      if (!clean || !Array.isArray(clean.ranking) || clean.ranking.length < 3) return null;
      return {
        name: "Bạn",
        ranking: clean.ranking.slice(0, 5),
        antis: Array.isArray(clean.antis) ? clean.antis.slice(0, 5) : []
      };
    } catch (e) {
      return null;
    }
  }

  function safeDecode(part) {
    try {
      return decodeURIComponent(part);
    } catch (e) {
      return null;
    }
  }

  /**
   * Lấy mã so sánh từ link/hash/mã dán vào.
   * Trả về { code, present }: present = có dấu hiệu mã (code = "" khi mã hỏng).
   */
  function extractEncoded(str) {
    var s = String(str || "").trim();
    if (!s) return { code: "", present: false };
    var part = null;
    var idx = s.indexOf("#p=");
    if (idx !== -1) part = s.slice(idx + 3);
    else {
      var m = /(?:^|[?&#])p=([^&#]*)/.exec(s);
      if (m) part = m[1];
    }
    if (part === null) {
      // Hash/query khác (ví dụ #noi-dung) thì không phải mã; chuỗi trần thì coi như người dùng dán thẳng mã
      if (s.charAt(0) === "#" || s.charAt(0) === "?") return { code: "", present: false };
      part = s;
    }
    part = part.split("&")[0];
    var decoded = safeDecode(part);
    return { code: decoded === null ? "" : decoded.trim(), present: true };
  }

  function quotedName(name) {
    var n = String(name || "").trim();
    return n ? "“" + n + "”" : "";
  }

  function nameNote() {
    return el("p", { className: "compare-name-note" }, "Tên trong ngoặc kép do người gửi tự đặt.");
  }

  function focusPasteBox() {
    var inp = document.getElementById("pasteCompareInput");
    if (!inp) return;
    if (inp.scrollIntoView) inp.scrollIntoView({ block: "center" });
    inp.focus();
  }

  function renderBrokenLink(root) {
    var box = el("div", { className: "panel compare-invite-card compare-error" });
    box.appendChild(el("p", { className: "sec-tag" }, "Link chưa mở được"));
    box.appendChild(el("h2", null, "Link so sánh này bị lỗi hoặc thiếu một đoạn"));
    box.appendChild(el("p", { className: "intro" },
      "Thường là do tin nhắn cắt mất phần cuối của link. Bạn nhờ người gửi sao chép lại link mời, rồi dán vào ô bên dưới nhé."));
    var actions = el("div", { className: "growth-share-actions" });
    var pasteBtn = el("button", { type: "button", className: "btn btn-primary btn-small" }, "Dán lại link mời");
    pasteBtn.addEventListener("click", focusPasteBox);
    actions.appendChild(pasteBtn);
    actions.appendChild(el("a", { className: "btn btn-ghost btn-small", href: "index.html#hanh-trinh" }, "Làm bài 7 bước"));
    box.appendChild(actions);
    root.appendChild(box);
    setStatus("Link so sánh bị lỗi. Hãy dán lại link mời.");
  }

  /* ---------- Hai cột thứ hạng có đường nối giá trị chung ---------- */
  function renderRankMap(partner, mine, res, partnerLabel) {
    var rows = Math.max(partner.ranking.length, mine.ranking.length);
    var wrap = el("figure", { className: "panel rank-map" });
    var cap = el("figcaption", null);
    cap.appendChild(el("span", { className: "sec-tag" }, "Hai bảng xếp hạng cạnh nhau"));
    cap.appendChild(el("span", { className: "rank-map-desc" },
      res.shared.length
        ? "Đường nối là giá trị cả hai cùng có. Đường càng chéo thì hai người xếp giá trị đó càng xa nhau."
        : "Hai bảng không có giá trị nào trùng nhau."));
    wrap.appendChild(cap);

    var grid = el("div", { className: "rank-map-grid", style: "--rows:" + rows });
    grid.appendChild(el("p", { className: "rank-map-head left" }, partnerLabel));
    grid.appendChild(el("span", { className: "rank-map-head mid", "aria-hidden": "true" }));
    grid.appendChild(el("p", { className: "rank-map-head right" }, "Bạn"));

    var sharedA = {};
    var sharedB = {};
    res.shared.forEach(function (s) { sharedA[s.rankA] = s; sharedB[s.rankB] = s; });

    function col(list, side, sharedMap) {
      var ol = el("ol", {
        className: "rank-map-col " + side,
        "aria-label": side === "left" ? "Top 5 của " + partnerLabel : "Top 5 của bạn"
      });
      list.forEach(function (v, i) {
        var s = sharedMap[i + 1];
        var li = el("li", { className: "rank-map-item" + (s ? " is-shared" : ""), title: v });
        li.appendChild(el("span", { className: "rank-map-num", "aria-hidden": "true" }, "#" + (i + 1)));
        li.appendChild(el("span", { className: "rank-map-val" }, v));
        if (s) {
          li.appendChild(el("span", { className: "visually-hidden" },
            side === "left" ? ", giá trị chung, bạn xếp hạng " + s.rankB : ", giá trị chung, " + partnerLabel + " xếp hạng " + s.rankA));
        }
        ol.appendChild(li);
      });
      return ol;
    }

    var svg = svgEl("svg", {
      class: "rank-map-lines",
      viewBox: "0 0 100 " + rows * 100,
      preserveAspectRatio: "none",
      "aria-hidden": "true",
      focusable: "false"
    });
    res.shared.forEach(function (s) {
      var y1 = (s.rankA - 1) * 100 + 50;
      var y2 = (s.rankB - 1) * 100 + 50;
      svg.appendChild(svgEl("path", {
        d: "M0," + y1 + " C50," + y1 + " 50," + y2 + " 100," + y2,
        class: "rank-map-link" + (s.rankA === s.rankB ? " same" : ""),
        "vector-effect": "non-scaling-stroke"
      }));
    });

    grid.appendChild(col(partner.ranking, "left", sharedA));
    grid.appendChild(svg);
    grid.appendChild(col(mine.ranking, "right", sharedB));
    wrap.appendChild(grid);
    return wrap;
  }

  function render() {
    var root = document.getElementById("compareRoot");
    var Growth = window.TimGiaTriGrowth;
    var Core = window.TimGiaTriCore;
    if (!root) return;
    root.textContent = "";
    if (!Growth || !Core) {
      var miss = el("div", { className: "panel" });
      miss.appendChild(el("p", { className: "empty-note" }, "Trang chưa tải xong. Bạn tải lại trang giúp nhé."));
      root.appendChild(miss);
      return;
    }

    var fromUrl = extractEncoded(window.location.hash || window.location.search);
    var encoded = fromUrl.code;
    var partner = encoded ? Growth.decodeCompareProfile(encoded) : null;
    var mine = loadLocalProfile();

    if (fromUrl.present && !partner) {
      renderBrokenLink(root);
      return;
    }

    // Không có link trên URL nhưng còn lời mời đang chờ (trong 7 ngày): dùng luôn
    if (!partner && mine) {
      var pendingCode = readPending();
      var pendingProfile = pendingCode ? Growth.decodeCompareProfile(pendingCode) : null;
      if (pendingProfile) {
        partner = pendingProfile;
        encoded = pendingCode;
      }
    }

    var partnerQuoted = partner ? quotedName(partner.name) : "";
    var partnerLabel = partnerQuoted || "Người gửi";

    // Trường hợp 1: Có link đối phương nhưng người xem chưa làm bài
    if (partner && !mine) {
      savePending(encoded);
      var inv = el("div", { className: "panel compare-invite-card" });
      inv.appendChild(el("p", { className: "sec-tag" }, "Lời mời so sánh"));
      inv.appendChild(el("h2", null, partnerQuoted
        ? partnerQuoted + " mời bạn so sánh giá trị cốt lõi"
        : "Có người mời bạn so sánh giá trị cốt lõi"));
      if (partnerQuoted) inv.appendChild(nameNote());
      inv.appendChild(el("p", { className: "intro" },
        "Để bạn không bị ảnh hưởng khi tự làm, Top 5 giá trị của người gửi đang được giấu. Bạn dành khoảng 10 phút làm 7 bước, xong quay lại trang này là thấy Bản đồ giao thoa của hai người. Lời mời được giữ trên máy này 7 ngày."));
      inv.appendChild(el("a", { className: "btn btn-primary", href: "index.html#hanh-trinh" },
        "Làm bài 7 bước (miễn phí) →"));
      root.appendChild(inv);
      setStatus("Đã mở lời mời so sánh.");
      return;
    }

    // Trường hợp 2: Chưa có link đối phương
    if (!partner) {
      var box = el("div", { className: "panel compare-invite-card" });
      if (mine) {
        box.appendChild(el("p", { className: "sec-tag" }, "Bạn đã có Top 5 giá trị"));
        box.appendChild(el("h2", null, "Tạo link mời người thương, bạn thân hoặc đồng sáng lập"));
        box.appendChild(el("p", { className: "intro" },
          "Top 5 hiện tại của bạn: " + mine.ranking.join(" · ") + ". Nhập tên ngắn, bấm sao chép link mời rồi gửi cho người kia."));

        var form = el("div", { className: "account-form inline-form" });
        var nameLbl = el("label", { className: "visually-hidden", for: "compareInviteName" }, "Tên của bạn trong link mời");
        var nameInp = el("input", { id: "compareInviteName", type: "text", maxlength: "40", placeholder: "Tên của bạn (ví dụ: Minh)", autocomplete: "given-name" });
        var copyBtn = el("button", { type: "button", className: "btn btn-primary btn-small" }, "Sao chép link mời");
        var msg = el("p", { className: "account-msg ok", role: "status" });

        copyBtn.addEventListener("click", function () {
          var code = Growth.encodeCompareProfile({
            name: nameInp.value.trim(),
            ranking: mine.ranking,
            antis: mine.antis
          });
          var url = window.location.href.replace(/[#?].*$/, "") + "#p=" + code;
          if (window.TGTAnalytics) window.TGTAnalytics.track("compare_invite_copy", null, { from: "compare_page" });
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(function () {
              msg.textContent = "Đã sao chép link mời! Gửi cho người kia để mở Bản đồ giao thoa.";
            }).catch(function () {
              msg.textContent = "Link mời của bạn: " + url;
            });
          } else {
            msg.textContent = "Link mời của bạn: " + url;
          }
        });

        form.appendChild(nameLbl);
        form.appendChild(nameInp);
        form.appendChild(copyBtn);
        box.appendChild(form);
        box.appendChild(msg);
      } else {
        box.appendChild(el("p", { className: "sec-tag" }, "Bắt đầu so sánh"));
        box.appendChild(el("h2", null, "Làm xong Bản đồ giá trị của bạn trước đã"));
        box.appendChild(el("p", { className: "intro" },
          "Khoảng 10 phút cho 7 bước, miễn phí, không cần tạo tài khoản. Xong rồi bạn mời ai so sánh cũng được."));
        box.appendChild(el("a", { className: "btn btn-primary", href: "index.html#hanh-trinh" }, "Làm bài 7 bước →"));
      }
      root.appendChild(box);
      return;
    }

    // Trường hợp 3: Đủ cả 2 hồ sơ -> Bản đồ giao thoa đầy đủ
    clearPending();
    if (window.TGTAnalytics) window.TGTAnalytics.track("compare_view", null, {}, { once: true });

    var res = Growth.compareTwoProfiles(
      { name: partnerLabel, ranking: partner.ranking, antis: partner.antis },
      mine,
      Core.ANTI_MAP
    );

    var hero = el("div", { className: "panel compare-score-card" });
    hero.appendChild(el("p", { className: "sec-tag" }, partnerLabel + "  ×  Bạn"));
    if (partnerQuoted) hero.appendChild(nameNote());
    hero.appendChild(el("div", { className: "compare-score-num" }, res.alignmentScore + "%"));
    hero.appendChild(el("h2", null,
      res.alignmentScore >= 65
        ? "Giá trị khá giống nhau, nền chung rất rõ"
        : res.alignmentScore >= 35
          ? "Có điểm chung, cũng có chỗ bù cho nhau"
          : "Hai người ưu tiên khá khác nhau, cần tôn trọng chỗ khác đó"
    ));
    hero.appendChild(el("p", { className: "intro" },
      "Con số này đo độ trùng giữa Top 5 (có tính thứ hạng) và ranh giới đỏ của hai người. Khác nhau chưa chắc là không hợp. Quan trọng là gọi tên được chỗ khác nhau."));
    root.appendChild(hero);

    root.appendChild(renderRankMap(partner, mine, res, partnerLabel));

    // 3 cột: Điểm chung / Chỉ có ở người gửi / Chỉ có ở Bạn
    var grid = el("div", { className: "compare-grid" });

    var sharedCard = el("div", { className: "panel compare-col shared" });
    sharedCard.appendChild(el("h3", null, "Giá trị chung (" + res.shared.length + ")"));
    if (res.shared.length) {
      var ulS = el("ul", { className: "compare-list" });
      res.shared.forEach(function (s) {
        ulS.appendChild(el("li", null, s.value + " (" + partnerLabel + " #" + s.rankA + " · Bạn #" + s.rankB + ")"));
      });
      sharedCard.appendChild(ulS);
    } else {
      sharedCard.appendChild(el("p", { className: "empty-note" }, "Top 5 của hai người không trùng từ nào. Mỗi người nhìn đời một kiểu, và có thể bù cho nhau."));
    }
    grid.appendChild(sharedCard);

    var aCard = el("div", { className: "panel compare-col" });
    aCard.appendChild(el("h3", null, "Ưu tiên riêng của " + partnerLabel));
    var ulA = el("ul", { className: "compare-list" });
    res.onlyA.forEach(function (x) { ulA.appendChild(el("li", null, "#" + x.rank + " " + x.value)); });
    aCard.appendChild(ulA);
    grid.appendChild(aCard);

    var bCard = el("div", { className: "panel compare-col" });
    bCard.appendChild(el("h3", null, "Ưu tiên riêng của bạn"));
    var ulB = el("ul", { className: "compare-list" });
    res.onlyB.forEach(function (x) { ulB.appendChild(el("li", null, "#" + x.rank + " " + x.value)); });
    bCard.appendChild(ulB);
    grid.appendChild(bCard);

    root.appendChild(grid);

    if (res.tensions.length) {
      var tenBox = el("div", { className: "panel compare-tensions" });
      tenBox.appendChild(el("p", { className: "sec-tag" }, "Cần trò chuyện rõ"));
      tenBox.appendChild(el("h3", null, "Điểm dễ va chạm & ranh giới đỏ"));
      var ulT = el("ul");
      res.tensions.forEach(function (t) { ulT.appendChild(el("li", null, t)); });
      tenBox.appendChild(ulT);
      root.appendChild(tenBox);
    }

    var promptBox = el("div", { className: "panel compare-prompts" });
    promptBox.appendChild(el("p", { className: "sec-tag" }, "Gợi ý đối thoại 15 phút"));
    promptBox.appendChild(el("h3", null, "3 câu hỏi nên ngồi xuống nói với nhau"));
    var olP = el("ol");
    res.prompts.forEach(function (p) { olP.appendChild(el("li", null, p)); });
    promptBox.appendChild(olP);
    root.appendChild(promptBox);

    var ctaBox = el("div", { className: "pro-upsell" });
    ctaBox.appendChild(el("p", { className: "sec-tag" }, "Đi sâu hơn"));
    ctaBox.appendChild(el("h3", null, "Muốn lưu lịch sử qua các năm, nhận luận giải AI hoặc làm cho cả nhóm?"));
    var foot = el("div", { className: "pro-upsell-foot" });
    foot.appendChild(el("a", { className: "btn btn-primary btn-small", href: "account.html" }, "Xem Tìm Giá Trị Pro →"));
    foot.appendChild(el("a", { className: "btn btn-ghost btn-small", href: "workshop.html" }, "Gói Workshop / Team →"));
    ctaBox.appendChild(foot);
    root.appendChild(ctaBox);

    setStatus("Đã mở Bản đồ giao thoa: độ đồng điệu " + res.alignmentScore + "%, " + res.shared.length + " giá trị chung.");
  }

  function safeRender() {
    try {
      render();
    } catch (err) {
      var root = document.getElementById("compareRoot");
      if (root) {
        root.textContent = "";
        renderBrokenLink(root);
      }
    }
  }

  function init() {
    var form = document.getElementById("pasteCompareForm");
    var inp = document.getElementById("pasteCompareInput");
    var msg = document.getElementById("pasteCompareMsg");
    if (form && inp) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var code = extractEncoded(inp.value).code;
        var Growth = window.TimGiaTriGrowth;
        if (!code || !Growth || !Growth.decodeCompareProfile(code)) {
          if (msg) msg.textContent = "Link hoặc mã so sánh không đúng. Bạn kiểm tra lại nhé, có thể tin nhắn đã cắt mất phần cuối.";
          return;
        }
        if (msg) msg.textContent = "";
        var next = "#p=" + encodeURIComponent(code);
        if (window.location.hash === next) safeRender();
        else window.location.hash = next;
        var rootEl = document.getElementById("compareRoot");
        if (rootEl && rootEl.scrollIntoView) rootEl.scrollIntoView({ block: "start" });
      });
    }

    window.addEventListener("hashchange", safeRender);
    safeRender();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
