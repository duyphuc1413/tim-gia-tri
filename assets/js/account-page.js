(function () {
  "use strict";

  var THEME_KEY = "tim-gia-tri-theme";
  var $ = function (id) { return document.getElementById(id); };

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

  /* ---------- Theme toggle (đồng bộ với trang chính) ---------- */
  (function initTheme() {
    var btn = $("themeToggle");
    var root = document.documentElement;
    var mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    function sys() { return mql && mql.matches ? "dark" : "light"; }
    function apply(pref) {
      var eff = pref === "dark" || pref === "light" ? pref : sys();
      if (pref === "dark" || pref === "light") root.setAttribute("data-theme", pref);
      else root.removeAttribute("data-theme");
      if (btn) {
        btn.setAttribute("aria-pressed", eff === "dark" ? "true" : "false");
        btn.textContent = eff === "dark" ? "Chế độ sáng" : "Chế độ tối";
      }
    }
    var saved = null;
    try { saved = window.localStorage.getItem(THEME_KEY); } catch (e) {}
    apply(saved);
    if (btn) {
      btn.addEventListener("click", function () {
        var cur = root.getAttribute("data-theme") || sys();
        var next = cur === "dark" ? "light" : "dark";
        try { window.localStorage.setItem(THEME_KEY, next); } catch (e) {}
        apply(next);
      });
    }
  })();

  function setMsg(id, text, ok) {
    var node = $(id);
    if (!node) return;
    node.textContent = text || "";
    node.classList.toggle("ok", !!ok);
  }

  function formatDateVi(d) {
    if (!d) return "";
    var dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt.getTime())) return "";
    return dt.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  function formatDateTimeVi(d) {
    if (!d) return "";
    var dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt.getTime())) return "";
    return dt.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  }

  /* ---------- Auth UI state ---------- */
  var emailMode = "login"; // 'login' | 'signup' | 'forgot'
  var pendingZaloPhone = "";

  var emailModeTouched = false;
  function setEmailMode(mode, byUser) {
    if (byUser) emailModeTouched = true;
    emailMode = mode;
    $("modeLoginBtn").classList.toggle("active", mode === "login");
    $("modeSignupBtn").classList.toggle("active", mode === "signup");
    $("modeForgotBtn").classList.toggle("active", mode === "forgot");
    $("displayNameField").hidden = mode !== "signup";
    $("passwordField").hidden = mode === "forgot";
    $("authPassword").required = mode !== "forgot";
    $("authPassword").setAttribute("autocomplete", mode === "signup" ? "new-password" : "current-password");
    $("emailSubmitBtn").textContent =
      mode === "signup" ? "Đăng ký & bắt đầu dùng thử 3 ngày"
      : (mode === "forgot" ? "Gửi email đặt lại mật khẩu" : "Đăng nhập");
    setMsg("authMsg", "");
  }

  function initAuthTabs() {
    document.querySelectorAll("[data-auth-tab]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var target = tab.getAttribute("data-auth-tab");
        document.querySelectorAll("[data-auth-tab]").forEach(function (t) {
          var active = t === tab;
          t.classList.toggle("active", active);
          t.setAttribute("aria-selected", active ? "true" : "false");
        });
        $("tabEmail").hidden = target !== "email";
        $("tabZalo").hidden = target !== "zalo";
        setMsg("authMsg", "");
      });
    });

    $("modeLoginBtn").addEventListener("click", function () { setEmailMode("login", true); });
    $("modeSignupBtn").addEventListener("click", function () { setEmailMode("signup", true); });
    $("modeForgotBtn").addEventListener("click", function () { setEmailMode("forgot", true); });
  }

  /* ---------- Bảng giá: lấy từ Billing.PLANS, không viết cứng ---------- */
  var chosenPlan = "";
  var buyButtons = [];

  function renderPricing() {
    var Billing = window.TimGiaTriBilling;
    if (!Billing) return;
    var plans = Billing.PLANS;
    var savings = Billing.yearlySavingsPercent();
    var perMonth = Math.round(plans.yearly.price / 12 / 1000) * 1000;

    var mini = $("miniPlans");
    if (mini) {
      mini.textContent = "";
      ["monthly", "yearly"].forEach(function (id) {
        var p = plans[id];
        var row = el("div", { className: "mini-plan" + (id === "yearly" ? " featured" : ""), "data-plan": id });
        var left = el("div");
        left.appendChild(el("strong", null, id === "yearly" ? p.name + " · Tiết kiệm " + savings + "%" : p.name));
        left.appendChild(el("span", null, id === "yearly"
          ? "Tính ra khoảng " + Billing.formatVnd(perMonth) + "/tháng"
          : "Thanh toán từng tháng qua VietQR"));
        row.appendChild(left);
        var price = el("span", { className: "mini-price" }, Billing.formatVnd(p.price));
        price.appendChild(el("small", null, id === "yearly" ? "/năm" : "/tháng"));
        row.appendChild(price);
        mini.appendChild(row);
      });
    }

    var cards = $("pricingCards");
    if (cards) {
      cards.textContent = "";
      buyButtons = [];
      ["monthly", "yearly"].forEach(function (id) {
        var p = plans[id];
        var featured = id === "yearly";
        var card = el("div", { className: "panel pricing-card" + (featured ? " featured" : ""), "data-plan": id });
        card.appendChild(el("p", { className: "sec-tag" }, featured ? "Tiết kiệm " + savings + "% · Khuyên dùng" : "Linh hoạt"));
        card.appendChild(el("h4", null, p.name));
        var fig = el("p", { className: "price-figure" }, Billing.formatVnd(p.price) + " ");
        fig.appendChild(el("span", null, p.periodLabel));
        card.appendChild(fig);
        card.appendChild(el("p", { className: "price-note" }, featured
          ? "Tính ra khoảng " + Billing.formatVnd(perMonth) + "/tháng. Đủ một vòng trọn: báo cáo AI, check-in hằng tuần, soi lại hằng tháng và làm lại sau một năm."
          : "Không tự trừ tiền ngân hàng. Hợp khi bạn chỉ cần dùng các công cụ Pro trong thời gian ngắn."));
        var btn = el("button", {
          type: "button",
          className: "btn " + (featured ? "btn-primary" : "btn-ghost"),
          "data-buy-plan": id
        }, "Thanh toán " + Billing.formatVnd(p.price) + " qua VietQR");
        card.appendChild(btn);
        buyButtons.push(btn);
        cards.appendChild(card);
      });
    }
    highlightChosenPlan();
  }

  function highlightChosenPlan() {
    if (!chosenPlan) return;
    document.querySelectorAll("[data-plan]").forEach(function (node) {
      node.classList.toggle("is-chosen", node.getAttribute("data-plan") === chosenPlan);
    });
  }

  function setBuyButtonsDisabled(disabled) {
    buyButtons.forEach(function (b) { b.disabled = disabled; });
  }

  /* ---------- Bảng điều khiển: chỉ vẽ lại phần đổi ---------- */
  var lastHeaderKey = "";
  var profileFilledFor = "";
  var listsLoadedFor = "";
  var paywallTracked = false;

  function renderHeader(accState) {
    var Billing = window.TimGiaTriBilling;
    var ent = accState.entitlement;
    var p = accState.profile || {};
    var user = accState.user;
    var key = [user ? user.id : "", Billing ? Billing.entitlementKey(ent) : ent.status, p.display_name || "", p.role || ""].join("|");
    if (key === lastHeaderKey) return;
    lastHeaderKey = key;

    var ident = p.display_name || p.email || p.phone || (user && (user.email || user.phone)) || "bạn";

    if (ent.status === "paid") {
      $("planTag").textContent = "Đang dùng Tìm Giá Trị Pro";
      $("planHeadline").textContent = "Chào " + ident + ", gói Pro còn " + ent.daysLeft + " ngày";
      $("planSubline").textContent = "Dùng được đến ngày " + formatDateVi(ent.expiresAt) + ". Bạn đang có đủ: lưu đám mây, lịch sử nhiều năm, Bước 8 BE–DO–HAVE và xuất PDF A4.";
    } else if (ent.status === "trial") {
      $("planTag").textContent = "Đang dùng thử miễn phí 3 ngày";
      $("planHeadline").textContent = ent.daysLeft <= 1
        ? "Chào " + ident + ", dùng thử Pro còn khoảng " + (ent.hoursLeft || 1) + " giờ"
        : "Chào " + ident + ", bạn còn " + ent.daysLeft + " ngày dùng thử Pro";
      $("planSubline").textContent = "Dùng thử hết vào " + formatDateTimeVi(ent.expiresAt) + ". Trong lúc này bạn dùng được mọi tính năng Pro, hết hạn cũng không bị trừ tiền.";
    } else if (ent.status === "expired") {
      $("planTag").textContent = "Tài khoản miễn phí";
      $("planHeadline").textContent = "Chào " + ident + ", gói Pro đã hết hạn";
      $("planSubline").textContent = "Bài 7 bước và dữ liệu đã lưu vẫn xem bình thường. Chọn một gói bên dưới để tiếp tục đồng bộ đám mây và dùng Bước 8 BE–DO–HAVE.";
    } else {
      $("planTag").textContent = "Tài khoản";
      $("planHeadline").textContent = "Chào " + ident;
      $("planSubline").textContent = "Đang tải trạng thái gói… Nếu chờ lâu, bạn tải lại trang nhé.";
    }

    if (!ent.isPro && ent.status !== "anonymous" && !paywallTracked && window.TGTAnalytics) {
      paywallTracked = true;
      window.TGTAnalytics.track("paywall_view", null, { page: "account", status: ent.status }, { once: true });
    }

    var statusActions = document.querySelector(".status-actions");
    var existingAdminLink = $("adminPanelLink");
    if (p.role === "admin" && statusActions && !existingAdminLink) {
      var a = el("a", { id: "adminPanelLink", className: "btn btn-ghost", href: "admin.html" }, "Bảng quản trị");
      statusActions.insertBefore(a, $("signOutBtn"));
    } else if (p.role !== "admin" && existingAdminLink) {
      existingAdminLink.remove();
    }
  }

  function fillProfileForm(accState) {
    var user = accState.user;
    var p = accState.profile;
    if (!user || !p || p.id !== user.id) return;
    if (profileFilledFor === user.id) return; // chỉ điền một lần mỗi tài khoản, không đè chữ đang gõ
    profileFilledFor = user.id;
    $("profileName").value = p.display_name || "";
    $("profileReminderOptIn").checked = p.reminder_opt_in !== false;
    var note = $("reminderEmailNote");
    var loginEmail = (user && user.email) || p.email || "";
    if (note) {
      note.textContent = loginEmail
        ? "Nhắc nhở gửi tới email đăng nhập của bạn (" + loginEmail + ")."
        : "Nhắc nhở gửi tới email đăng nhập của bạn.";
    }
  }

  function loadJourneys() {
    var Account = window.TGTAccount;
    Account.listJourneys().then(function (list) {
      var wrap = $("journeysList");
      wrap.textContent = "";
      if (!list.length) {
        wrap.appendChild(el("p", { className: "empty-note" },
          "Chưa có bài nào trên đám mây. Mở bài tự làm và bắt đầu, trang sẽ tự lưu lên khi bạn còn hạn dùng thử hoặc gói Pro."));
        return;
      }
      list.forEach(function (item) {
        var row = el("div", { className: "cloud-item" });
        var info = el("div");
        info.appendChild(el("strong", null, item.title || "Hành trình tìm giá trị"));
        var rank = item.data && Array.isArray(item.data.ranking) ? item.data.ranking.slice(0, 5) : [];
        var metaText = "Cập nhật: " + formatDateTimeVi(item.updated_at) +
          (rank.length ? " · Top: " + rank.join(", ") : "");
        info.appendChild(el("p", { className: "cloud-meta" }, metaText));
        row.appendChild(info);

        var acts = el("div", { className: "cloud-actions" });
        acts.appendChild(el("a", {
          className: "btn btn-ghost btn-small",
          href: "index.html?loadJourney=" + encodeURIComponent(item.id)
        }, "Mở trong bài tự làm"));
        var delBtn = el("button", { type: "button", className: "btn btn-ghost btn-small" }, "Xóa");
        delBtn.addEventListener("click", function () {
          if (!window.confirm("Xóa bản lưu này khỏi đám mây?")) return;
          Account.deleteJourneyCloud(item.id).then(function () {
            row.remove();
          }).catch(function (err) {
            window.alert(err && err.message ? err.message : "Không xóa được.");
          });
        });
        acts.appendChild(delBtn);
        row.appendChild(acts);
        wrap.appendChild(row);
      });
    }).catch(function () {
      var wrap = $("journeysList");
      wrap.textContent = "";
      wrap.appendChild(el("p", { className: "empty-note" }, "Chưa tải được danh sách bài. Bạn tải lại trang thử nhé."));
    });
  }

  function loadOrders() {
    var Account = window.TGTAccount;
    var Billing = window.TimGiaTriBilling;
    Account.listOrders().then(function (orders) {
      var wrap = $("ordersList");
      wrap.textContent = "";
      if (!orders.length) {
        wrap.appendChild(el("p", { className: "empty-note" }, "Chưa có giao dịch nào."));
        return;
      }
      var now = new Date();
      orders.forEach(function (o) {
        var view = Billing.describeOrder(o, now);
        var row = el("div", { className: "order-row" });
        var left = el("div");
        left.appendChild(el("strong", null, view.planLabel + " · " + Billing.formatVnd(o.amount)));
        left.appendChild(el("p", { className: "cloud-meta" },
          "Mã #" + o.order_code + " · " + formatDateTimeVi(o.paid_at || o.created_at)));
        row.appendChild(left);
        var right = el("div", { className: "order-right" });
        right.appendChild(el("span", { className: "order-status status-" + view.statusKey }, view.statusLabel));
        if (view.canResume) {
          right.appendChild(el("a", {
            className: "btn btn-primary btn-small",
            href: o.checkout_url,
            rel: "noopener"
          }, "Tiếp tục thanh toán"));
        }
        row.appendChild(right);
        wrap.appendChild(row);
      });
    }).catch(function () {
      var wrap = $("ordersList");
      wrap.textContent = "";
      wrap.appendChild(el("p", { className: "empty-note" }, "Chưa tải được lịch sử giao dịch."));
    });
  }

  function renderDashboard(accState) {
    renderHeader(accState);
    fillProfileForm(accState);
    var uid = accState.user ? accState.user.id : "";
    if (uid && listsLoadedFor !== uid) {
      listsLoadedFor = uid;
      loadJourneys();
      loadOrders();
    }
  }

  /* ---------- Quay về sau thanh toán PayOS: hỏi trạng thái đơn mỗi 3 giây, tối đa ~60 giây ---------- */
  function showStep8Button(banner) {
    banner.appendChild(document.createTextNode(" "));
    banner.appendChild(el("a", { className: "btn btn-primary btn-small", href: "index.html#hanh-trinh" }, "Quay lại Bước 8"));
  }

  function handlePaymentReturnBanner(Account) {
    var params = new URLSearchParams(window.location.search);
    var status = params.get("payment");
    var orderCode = (params.get("order") || "").replace(/\D/g, "");
    var banner = $("paymentBanner");
    if (!status) return;

    // Gỡ tham số khỏi thanh địa chỉ để tải lại trang không lặp lại thông báo
    if (window.history && typeof window.history.replaceState === "function") {
      params.delete("payment");
      params.delete("order");
      var q = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (q ? "?" + q : "") + window.location.hash);
    }
    if (!banner) return;
    banner.hidden = false;
    banner.classList.remove("ok");

    if (status === "cancel") {
      if (window.TGTAnalytics) window.TGTAnalytics.track("checkout_return_cancel", null, {});
      banner.textContent = "Bạn đã hủy thanh toán VietQR. Lúc nào muốn thì cứ chọn lại gói.";
      return;
    }
    if (status !== "success") {
      banner.hidden = true;
      return;
    }

    if (window.TGTAnalytics) window.TGTAnalytics.track("checkout_return_success", null, {});
    banner.textContent = "Đang chờ ngân hàng xác nhận chuyển khoản…";
    if (!orderCode) {
      Account.ready().then(function () { Account.refreshProfile(); });
      return;
    }

    var tries = 0;
    var maxTries = 20; // 20 × 3 giây ≈ 60 giây
    function done(text, ok) {
      banner.textContent = text;
      banner.classList.toggle("ok", !!ok);
    }
    function poll() {
      tries++;
      Account.getOrder(orderCode).then(function (order) {
        if (order && order.status === "paid") {
          return Account.refreshProfile().then(function () {
            var ent = Account.getState().entitlement;
            var Billing = window.TimGiaTriBilling;
            var until = ent && ent.expiresAt && Billing ? Billing.formatDayMonth(ent.expiresAt) : "";
            done(until ? "Đã kích hoạt Pro đến " + until + ". Cảm ơn bạn!" : "Đã kích hoạt Pro. Cảm ơn bạn!", true);
            showStep8Button(banner);
            if (window.TGTAnalytics) window.TGTAnalytics.track("pro_activated", null, { plan: order.plan || "" });
            listsLoadedFor = "";
            renderDashboard(Account.getState());
          });
        }
        if (order && (order.status === "cancelled" || order.status === "expired")) {
          done(order.status === "cancelled"
            ? "Đơn thanh toán này đã bị hủy. Nếu bạn đã chuyển khoản, liên hệ chúng tôi kèm mã đơn #" + orderCode + "."
            : "Đơn thanh toán này đã hết hạn. Nếu bạn đã chuyển khoản, liên hệ chúng tôi kèm mã đơn #" + orderCode + ".");
          return null;
        }
        if (tries < maxTries) {
          setTimeout(poll, 3000);
        } else {
          done("Ngân hàng đang xác nhận, có thể mất vài phút. Bạn đừng thanh toán lại nhé, trang sẽ tự cập nhật khi bạn quay lại.");
        }
        return null;
      }).catch(function () {
        if (tries < maxTries) setTimeout(poll, 3000);
        else done("Ngân hàng đang xác nhận, có thể mất vài phút. Bạn đừng thanh toán lại nhé.");
      });
    }
    Account.ready().then(function (st) {
      if (!st || !st.user) {
        done("Bạn đăng nhập lại để xem trạng thái đơn #" + orderCode + ". Đừng thanh toán lại nhé.");
        return;
      }
      poll();
    });
  }

  /* ---------- Bài đang làm trên máy này khi đăng xuất / đổi tài khoản ---------- */
  function showLocalNotice(text, buttons) {
    var box = $("localDataBanner");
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
  function hideLocalNotice() {
    var box = $("localDataBanner");
    if (box) { box.hidden = true; box.textContent = ""; }
  }

  function afterSignOutPrompt(Account, prevUid) {
    var local = Account.local;
    if (!local || !local.hasJourney() || local.getOwner() !== prevUid) return;
    showLocalNotice("Bạn đã đăng xuất. Bài đang làm vẫn nằm trên máy này. Nếu đây là máy dùng chung, bạn nên xoá bài khỏi máy.", [
      {
        label: "Xoá bài khỏi máy này",
        run: function () {
          if (!window.confirm("Xoá bài đang làm và lịch sử bản đồ trên máy này? Bản đã lưu trên đám mây vẫn còn.")) return;
          local.clearJourney();
          showLocalNotice("Đã xoá bài khỏi máy này.", []);
        }
      },
      { label: "Giữ lại", primary: true, run: hideLocalNotice }
    ]);
  }

  function foreignOwnerPrompt(Account) {
    var local = Account.local;
    var st = Account.getState();
    if (!local || !st.user) return;
    var own = local.ownership();
    if (own === "claim") { local.setOwner(st.user.id); return; }
    if (own !== "foreign") return;
    showLocalNotice("Bài đang làm trên máy này được tạo khi một tài khoản khác đăng nhập. Trang chưa đồng bộ bài này lên tài khoản của bạn.", [
      {
        label: "Đưa bài này vào tài khoản của tôi",
        primary: true,
        run: function () { local.setOwner(st.user.id); showLocalNotice("Đã gắn bài trên máy này vào tài khoản của bạn. Mở bài tự làm để đồng bộ.", []); }
      },
      {
        label: "Xoá bài khỏi máy này",
        run: function () {
          if (!window.confirm("Xoá bài đang làm trên máy này? Bài trên đám mây của tài khoản kia vẫn còn.")) return;
          local.clearJourney();
          showLocalNotice("Đã xoá bài khỏi máy này.", []);
        }
      },
      { label: "Để nguyên, không đồng bộ", run: hideLocalNotice }
    ]);
  }

  /* ---------- ?plan=yearly&return=step8: đi thẳng tới ô chọn gói ---------- */
  function readPlanIntent() {
    var params = new URLSearchParams(window.location.search);
    var plan = params.get("plan");
    if (plan === "monthly" || plan === "yearly") chosenPlan = plan;
  }

  var scrolledToPlan = false;
  function focusPlanPicker(loggedIn) {
    if (!chosenPlan || scrolledToPlan) return;
    highlightChosenPlan();
    if (!loggedIn) {
      var note = $("authPlanNote");
      var Billing = window.TimGiaTriBilling;
      if (note && Billing) {
        note.hidden = false;
        note.textContent = "Đăng nhập hoặc tạo tài khoản để mua " + Billing.PLANS[chosenPlan].name + ". Xong bước này trang đưa bạn thẳng tới chỗ thanh toán.";
      }
      return;
    }
    scrolledToPlan = true;
    var target = $("planPicker");
    if (target && typeof target.scrollIntoView === "function") {
      setTimeout(function () { target.scrollIntoView({ behavior: "smooth", block: "start" }); }, 150);
    }
  }

  function init() {
    initAuthTabs();
    readPlanIntent();
    renderPricing();
    var Account = window.TGTAccount;
    var cfg = window.TGT_CONFIG || {};
    if (!Account) return;

    if (!cfg.enableGoogleLogin && $("googleSignInBtn")) $("googleSignInBtn").hidden = true;
    if (!cfg.enablePhoneZaloLogin) {
      var zaloTab = document.querySelector("[data-auth-tab='zalo']");
      if (zaloTab) zaloTab.hidden = true;
    }

    if (!Account.isConfigured()) {
      $("setupNotice").hidden = false;
      ["emailSubmitBtn", "sendOtpBtn", "googleSignInBtn"].forEach(function (id) {
        var b = $(id);
        if (b) b.disabled = true;
      });
      return;
    }

    if (chosenPlan && !emailModeTouched) setEmailMode("signup");

    // Link đặt lại mật khẩu: supabase-js phát sự kiện PASSWORD_RECOVERY
    function showRecovery() {
      $("recoveryBox").hidden = false;
      var inp = $("newPasswordInput");
      if (inp) inp.focus();
    }
    if (Account.isRecovery && Account.isRecovery()) showRecovery();

    handlePaymentReturnBanner(Account);

    var lastViewUid = null;
    function syncView(accState) {
      var loggedIn = Boolean(accState.user);
      $("authSection").hidden = loggedIn;
      $("dashboardSection").hidden = !loggedIn;
      var uid = loggedIn ? accState.user.id : null;
      if (uid !== lastViewUid) {
        lastViewUid = uid;
        lastHeaderKey = "";
        profileFilledFor = "";
        listsLoadedFor = "";
      }
      if (loggedIn) {
        renderDashboard(accState);
        focusPlanPicker(true);
      } else {
        focusPlanPicker(false);
      }
    }

    Account.onChange(syncView);
    Account.ready().then(function (st) {
      syncView(st);
      foreignOwnerPrompt(Account);
    });
    if (Account.onAuthEvent) {
      Account.onAuthEvent(function (event, st, info) {
        if (event === "PASSWORD_RECOVERY") showRecovery();
        if (event === "SIGNED_OUT" && info && info.prevUid) afterSignOutPrompt(Account, info.prevUid);
        if (info && info.uid && info.prevUid !== info.uid) foreignOwnerPrompt(Account);
      });
    }

    // Email login / signup / forgot
    $("emailAuthForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var email = $("authEmail").value.trim();
      var password = $("authPassword").value;
      var name = $("authName").value.trim();
      if (!email) { setMsg("authMsg", "Bạn chưa nhập email."); return; }

      setMsg("authMsg", "Đang xử lý…");
      var req;
      if (emailMode === "forgot") {
        req = Account.resetPassword(email).then(function () {
          setMsg("authMsg", "Đã gửi email đặt lại mật khẩu. Bạn xem hộp thư nhé, cả mục Spam.", true);
        });
      } else if (emailMode === "signup") {
        if (password.length < 6) { setMsg("authMsg", "Mật khẩu cần ít nhất 6 ký tự."); return; }
        req = Account.signUpWithEmail(email, password, name).then(function (data) {
          if (data && data.session) {
            setMsg("authMsg", "Đăng ký xong! Bạn có 3 ngày dùng thử Pro.", true);
          } else {
            setMsg("authMsg", "Đăng ký xong! Mở email để xác nhận tài khoản rồi đăng nhập nhé.", true);
          }
        });
      } else {
        req = Account.signInWithEmail(email, password).then(function () {
          setMsg("authMsg", "Đăng nhập thành công.", true);
        });
      }

      req.catch(function (err) {
        setMsg("authMsg", err && err.message ? err.message : "Chưa làm được lúc này, bạn thử lại sau nhé.");
      });
    });

    // Google OAuth
    $("googleSignInBtn").addEventListener("click", function () {
      setMsg("authMsg", "Đang chuyển sang trang đăng nhập Google…");
      Account.signInWithGoogle().catch(function (err) {
        setMsg("authMsg", err && err.message ? err.message : "Không kết nối được Google.");
      });
    });

    // Phone + OTP qua Zalo ZNS
    $("zaloPhoneForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var phone = $("zaloPhone").value.trim();
      setMsg("authMsg", "Đang gửi mã OTP tới Zalo của bạn…");
      Account.sendPhoneOtp(phone).then(function (normalized) {
        pendingZaloPhone = normalized;
        $("zaloVerifyForm").hidden = false;
        setMsg("authMsg", "Đã gửi mã OTP tới Zalo của số " + phone + ". Nhập mã 6 số vào ô bên dưới.", true);
        $("zaloOtp").focus();
      }).catch(function (err) {
        setMsg("authMsg", err && err.message ? err.message : "Không gửi được mã OTP qua Zalo.");
      });
    });

    $("resendOtpBtn").addEventListener("click", function () {
      if (!pendingZaloPhone) return;
      setMsg("authMsg", "Đang gửi lại mã OTP…");
      Account.sendPhoneOtp(pendingZaloPhone).then(function () {
        setMsg("authMsg", "Đã gửi lại mã OTP qua Zalo.", true);
      }).catch(function (err) {
        setMsg("authMsg", err && err.message ? err.message : "Không gửi lại được lúc này.");
      });
    });

    $("zaloVerifyForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var token = $("zaloOtp").value.trim();
      if (!token) { setMsg("authMsg", "Bạn chưa nhập mã OTP từ Zalo."); return; }
      setMsg("authMsg", "Đang xác thực mã OTP…");
      Account.verifyPhoneOtp(pendingZaloPhone, token).then(function () {
        setMsg("authMsg", "Đăng nhập thành công!", true);
      }).catch(function (err) {
        setMsg("authMsg", err && err.message ? err.message : "Mã OTP không đúng hoặc đã hết hạn.");
      });
    });

    // Đăng xuất (chỉ trên máy này)
    $("signOutBtn").addEventListener("click", function () {
      var btn = $("signOutBtn");
      btn.disabled = true;
      Account.signOut().then(function () {
        btn.disabled = false;
      }).catch(function (err) {
        btn.disabled = false;
        setMsg("authMsg", err && err.message ? err.message : "Chưa đăng xuất được, bạn thử lại nhé.");
      });
    });

    // Thanh toán PayOS: khoá cả hai nút trong lúc tạo đơn
    var creatingOrder = false;
    buyButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (creatingOrder) return;
        var plan = btn.getAttribute("data-buy-plan");
        creatingOrder = true;
        setBuyButtonsDisabled(true);
        setMsg("billingMsg", "Đang tạo mã VietQR trên PayOS…");
        Account.createPayment(plan).then(function (data) {
          if (data && typeof data.checkoutUrl === "string" && /^https:\/\//.test(data.checkoutUrl)) {
            window.location.href = data.checkoutUrl;
          } else {
            throw new Error("Không nhận được liên kết thanh toán.");
          }
        }).catch(function (err) {
          creatingOrder = false;
          setBuyButtonsDisabled(false);
          setMsg("billingMsg", err && err.message ? err.message : "Không tạo được giao dịch PayOS.");
        });
      });
    });
    // Quay lại bằng nút Back của trình duyệt (trang lấy từ bộ nhớ đệm): mở khoá nút mua
    window.addEventListener("pageshow", function (e) {
      if (e.persisted) {
        creatingOrder = false;
        setBuyButtonsDisabled(false);
        setMsg("billingMsg", "");
      }
    });

    // Lưu cài đặt hồ sơ & nhắc nhở
    $("profileForm").addEventListener("submit", function (e) {
      e.preventDefault();
      setMsg("profileMsg", "Đang lưu…");
      Account.updateProfile({
        display_name: $("profileName").value,
        reminder_opt_in: $("profileReminderOptIn").checked
      }).then(function () {
        setMsg("profileMsg", "Đã lưu cài đặt hồ sơ.", true);
      }).catch(function (err) {
        setMsg("profileMsg", err && err.message ? err.message : "Không lưu được cài đặt.");
      });
    });

    // Đặt mật khẩu mới sau recovery
    $("recoveryForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var pw = $("newPasswordInput").value;
      if (pw.length < 6) { setMsg("recoveryMsg", "Mật khẩu cần ít nhất 6 ký tự."); return; }
      Account.updatePassword(pw).then(function () {
        setMsg("recoveryMsg", "Đã cập nhật mật khẩu mới.", true);
        if (Account.clearRecovery) Account.clearRecovery();
        setTimeout(function () { $("recoveryBox").hidden = true; }, 2500);
      }).catch(function (err) {
        setMsg("recoveryMsg", err && err.message ? err.message : "Không đổi được mật khẩu.");
      });
    });

    // Xóa tài khoản
    $("deleteAccountBtn").addEventListener("click", function () {
      if (!window.confirm("Xóa vĩnh viễn tài khoản và mọi dữ liệu đã lưu trên đám mây? Đã xóa thì không lấy lại được.")) return;
      setMsg("dangerMsg", "Đang xóa tài khoản…");
      Account.deleteAccount().then(function () {
        window.location.href = "index.html";
      }).catch(function (err) {
        setMsg("dangerMsg", err && err.message ? err.message : "Không xóa được tài khoản lúc này.");
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
