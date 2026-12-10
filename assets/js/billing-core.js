(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TimGiaTriBilling = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var TRIAL_DAYS = 3;

  var PLANS = {
    monthly: {
      id: "monthly",
      name: "Gói Tháng",
      price: 99000,
      periodLabel: "/ tháng",
      months: 1,
      note: "Thanh toán VietQR từng kỳ, không tự trừ tiền ngân hàng."
    },
    yearly: {
      id: "yearly",
      name: "Gói Năm",
      price: 790000,
      periodLabel: "/ năm",
      months: 12,
      note: "Tính ra khoảng 66.000đ/tháng, đủ một vòng: check-in hằng tuần, soi lại hằng tháng và làm lại sau một năm."
    }
  };

  var LIFE_DOMAINS = [
    { id: "career", label: "Sự nghiệp & Công việc" },
    { id: "family", label: "Gia đình & Quan hệ" },
    { id: "health", label: "Sức khỏe & Năng lượng" },
    { id: "finance", label: "Tài chính" },
    { id: "growth", label: "Học hỏi & Phát triển" },
    { id: "joy", label: "Giải trí & Niềm vui" },
    { id: "contribution", label: "Đóng góp & Cộng đồng" }
  ];

  function formatVnd(amount) {
    var n = Math.round(Number(amount) || 0);
    return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "đ";
  }

  function yearlySavingsPercent() {
    var full = PLANS.monthly.price * 12;
    if (full <= 0) return 0;
    return Math.floor(((full - PLANS.yearly.price) / full) * 100);
  }

  function normalizeVnPhoneClient(input) {
    if (typeof input !== "string" && typeof input !== "number") return null;
    var digits = String(input).replace(/[^\d+]/g, "");
    if (!digits) return null;
    if (digits.indexOf("+84") === 0) {
      digits = digits.slice(3);
    } else if (digits.indexOf("84") === 0 && digits.length === 11) {
      digits = digits.slice(2);
    } else if (digits.indexOf("0") === 0 && digits.length === 10) {
      digits = digits.slice(1);
    } else if (digits.indexOf("+") === 0) {
      return null;
    }
    if (!/^(3|5|7|8|9)\d{8}$/.test(digits)) return null;
    return "+84" + digits;
  }

  var DAY_MS = 86400000;
  var HOUR_MS = 3600000;
  var PENDING_ORDER_TTL_MS = 15 * 60 * 1000;

  /**
   * Tính trạng thái quyền Pro từ hồ sơ `profiles`.
   * Trả về { status: 'anonymous'|'trial'|'paid'|'expired', isPro, daysLeft, hoursLeft, expiresAt, label }.
   */
  function computeEntitlement(profile, now) {
    var current = now instanceof Date ? now : new Date();
    var nowMs = current.getTime();

    if (!profile || typeof profile !== "object") {
      return {
        status: "anonymous",
        isPro: false,
        daysLeft: 0,
        hoursLeft: 0,
        expiresAt: null,
        label: "Miễn phí (chưa đăng nhập)"
      };
    }

    var paidAt = profile.paid_until ? new Date(profile.paid_until) : null;
    var trialAt = profile.trial_ends_at ? new Date(profile.trial_ends_at) : null;
    var paidMs = paidAt && !isNaN(paidAt.getTime()) ? paidAt.getTime() : -Infinity;
    var trialMs = trialAt && !isNaN(trialAt.getTime()) ? trialAt.getTime() : -Infinity;

    if (paidMs > nowMs) {
      var paidDays = Math.max(1, Math.ceil((paidMs - nowMs) / DAY_MS));
      return {
        status: "paid",
        isPro: true,
        daysLeft: paidDays,
        hoursLeft: Math.max(1, Math.ceil((paidMs - nowMs) / HOUR_MS)),
        expiresAt: paidAt,
        label: "Pro · còn " + paidDays + " ngày"
      };
    }

    if (trialMs > nowMs) {
      var trialDays = Math.max(1, Math.ceil((trialMs - nowMs) / DAY_MS));
      return {
        status: "trial",
        isPro: true,
        daysLeft: trialDays,
        hoursLeft: Math.max(1, Math.ceil((trialMs - nowMs) / HOUR_MS)),
        expiresAt: trialAt,
        label: "Dùng thử · còn " + trialDays + " ngày"
      };
    }

    return {
      status: "expired",
      isPro: false,
      daysLeft: 0,
      hoursLeft: 0,
      expiresAt: paidMs > trialMs && paidAt ? paidAt : trialAt,
      label: "Miễn phí (đã hết hạn Pro)"
    };
  }

  /** Khoá so sánh để biết trạng thái quyền có thực sự đổi hay không (tránh vẽ lại UI thừa). */
  function entitlementKey(ent) {
    if (!ent) return "none";
    var exp = ent.expiresAt instanceof Date ? ent.expiresAt.getTime() : (ent.expiresAt ? new Date(ent.expiresAt).getTime() : 0);
    return [ent.status, ent.isPro ? 1 : 0, ent.daysLeft || 0, exp || 0].join("|");
  }

  /** dd/mm (theo giờ máy người dùng). */
  function formatDayMonth(d) {
    var dt = d instanceof Date ? d : new Date(d);
    if (isNaN(dt.getTime())) return "";
    var dd = String(dt.getDate());
    var mm = String(dt.getMonth() + 1);
    return (dd.length < 2 ? "0" + dd : dd) + "/" + (mm.length < 2 ? "0" + mm : mm);
  }

  /**
   * Huy hiệu tài khoản trên thanh điều hướng.
   * Trả về { text, status } — status: '' | 'free' | 'trial' | 'pro' | 'urgent' | 'expired'.
   */
  function navBadge(configured, user, ent, now) {
    if (!configured) return { text: "Gói Pro", status: "" };
    if (!user) return { text: "Đăng nhập · Pro", status: "" };
    var e = ent || computeEntitlement(null, now);
    if (e.status === "trial") {
      if (e.daysLeft <= 1) {
        return { text: "Còn " + (e.hoursLeft || 1) + " giờ · Gia hạn", status: "urgent" };
      }
      return { text: "Dùng thử (" + e.daysLeft + " ngày)", status: "trial" };
    }
    if (e.status === "paid") {
      if (e.daysLeft <= 7) return { text: "Còn " + e.daysLeft + " ngày · Gia hạn", status: "urgent" };
      return { text: "Tài khoản · Pro", status: "pro" };
    }
    if (e.status === "expired") return { text: "Gia hạn Pro", status: "expired" };
    return { text: "Tài khoản", status: "free" };
  }

  function planLabel(plan) {
    if (PLANS[plan]) return PLANS[plan].name;
    if (plan === "lifetime") return "Gói Trọn đời (cũ)";
    return "Gói " + String(plan || "khác");
  }

  /**
   * Cách hiển thị một đơn thanh toán.
   * Trả về { planLabel, statusKey, statusLabel, canResume }.
   */
  function describeOrder(order, now) {
    var o = order || {};
    var nowMs = (now instanceof Date ? now : new Date()).getTime();
    var created = o.created_at ? new Date(o.created_at).getTime() : NaN;
    var status = String(o.status || "");
    var out = { planLabel: planLabel(o.plan), statusKey: status, statusLabel: status, canResume: false };
    if (status === "paid") {
      out.statusLabel = "Đã thanh toán";
    } else if (status === "cancelled") {
      out.statusLabel = "Đã hủy";
    } else if (status === "expired") {
      out.statusLabel = "Hết hạn";
    } else if (status === "pending") {
      var fresh = !isNaN(created) && nowMs - created < PENDING_ORDER_TTL_MS;
      if (fresh) {
        out.statusLabel = "Chờ thanh toán";
        out.canResume = typeof o.checkout_url === "string" && /^https:\/\//.test(o.checkout_url);
      } else {
        out.statusKey = "expired";
        out.statusLabel = "Hết hạn";
      }
    } else if (!status) {
      out.statusLabel = "Không rõ";
    }
    return out;
  }

  /**
   * So bản trên đám mây với lần đồng bộ cuối của máy này.
   * 'cloud-newer' khi thiết bị khác đã lưu sau lần đồng bộ cuối; 'same' khi khớp; 'unknown' khi thiếu dữ liệu.
   */
  function compareCloudVersion(cloudUpdatedAt, lastSyncedAt) {
    var c = cloudUpdatedAt ? new Date(cloudUpdatedAt).getTime() : NaN;
    var l = lastSyncedAt ? new Date(lastSyncedAt).getTime() : NaN;
    if (isNaN(c)) return "unknown";
    if (isNaN(l)) return "unknown";
    return c - l > 1000 ? "cloud-newer" : "same";
  }

  /**
   * Bài trên máy (localStorage) thuộc về ai so với người đang đăng nhập.
   * 'claim' (chưa có chủ, gắn cho người này) | 'mine' | 'foreign' (của tài khoản khác) | 'empty'.
   */
  function localOwnership(ownerUid, uid, hasLocalData) {
    if (!uid) return "empty";
    if (!ownerUid) return hasLocalData ? "claim" : "mine";
    if (ownerUid === uid) return "mine";
    return hasLocalData ? "foreign" : "claim";
  }

  /** Khoá nhẹ giữa các tab: trả về true nếu được phép giữ khoá. */
  function canTakeSyncLock(lockRaw, ownerTag, now, ttlMs) {
    if (!lockRaw) return true;
    var parts = String(lockRaw).split("|");
    var ts = Number(parts[0]);
    var who = parts[1] || "";
    if (who === ownerTag) return true;
    var nowMs = (now instanceof Date ? now : new Date()).getTime();
    return !(ts > 0 && nowMs - ts < (ttlMs || 15000));
  }

  function sanitizeGoals(raw) {
    if (!Array.isArray(raw)) return [];
    var domainIds = {};
    LIFE_DOMAINS.forEach(function (d) { domainIds[d.id] = true; });
    var out = [];
    raw.slice(0, 21).forEach(function (g) {
      if (!g || typeof g !== "object") return;
      var domain = typeof g.domain === "string" && domainIds[g.domain] ? g.domain : LIFE_DOMAINS[0].id;
      out.push({
        domain: domain,
        be: typeof g.be === "string" ? g.be.slice(0, 300) : "",
        doText: typeof g.doText === "string" ? g.doText.slice(0, 300) : "",
        have: typeof g.have === "string" ? g.have.slice(0, 300) : "",
        linkedValue: typeof g.linkedValue === "string" ? g.linkedValue.slice(0, 80) : "",
        reverseCheck: typeof g.reverseCheck === "string" ? g.reverseCheck.slice(0, 300) : ""
      });
    });
    return out;
  }

  return {
    TRIAL_DAYS: TRIAL_DAYS,
    PLANS: PLANS,
    LIFE_DOMAINS: LIFE_DOMAINS,
    formatVnd: formatVnd,
    yearlySavingsPercent: yearlySavingsPercent,
    normalizeVnPhoneClient: normalizeVnPhoneClient,
    computeEntitlement: computeEntitlement,
    entitlementKey: entitlementKey,
    formatDayMonth: formatDayMonth,
    navBadge: navBadge,
    planLabel: planLabel,
    describeOrder: describeOrder,
    compareCloudVersion: compareCloudVersion,
    localOwnership: localOwnership,
    canTakeSyncLock: canTakeSyncLock,
    PENDING_ORDER_TTL_MS: PENDING_ORDER_TTL_MS,
    sanitizeGoals: sanitizeGoals
  };
});
