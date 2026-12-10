(function () {
  "use strict";

  function init() {
    var form = document.getElementById("workshopLeadForm");
    var btn = document.getElementById("wlSubmitBtn");
    var msg = document.getElementById("wlMsg");
    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = (document.getElementById("wlName").value || "").trim();
      var email = (document.getElementById("wlEmail").value || "").trim();
      var org = (document.getElementById("wlOrg").value || "").trim();
      var size = (document.getElementById("wlSize").value || "").trim();
      var note = (document.getElementById("wlNote").value || "").trim();

      if (!name || !email) {
        msg.textContent = "Bạn điền giúp họ tên và email nhé.";
        return;
      }

      var cfg = window.TGT_CONFIG || {};
      var url = (cfg.supabaseUrl || "").replace(/\/+$/, "");
      var key = cfg.supabaseAnonKey || "";
      if (!url || !key) {
        msg.textContent = "Trang chưa kết nối máy chủ. Bạn liên hệ thẳng qua email quản trị nhé.";
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        msg.textContent = "Máy bạn đang mất mạng. Kết nối lại rồi bấm gửi lần nữa nhé.";
        return;
      }

      btn.disabled = true;
      msg.textContent = "Đang gửi yêu cầu…";
      var friendly = false;

      window.fetch(url + "/rest/v1/rpc/submit_workshop_lead", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          Authorization: "Bearer " + key
        },
        body: JSON.stringify({
          p_name: name,
          p_email: email,
          p_org: org,
          p_team_size: size,
          p_note: note
        })
      }).then(function (res) {
        if (!res.ok) {
          friendly = true;
          throw new Error(res.status >= 500
            ? "Máy chủ đang bận. Bạn thử lại sau ít phút nhé."
            : "Chưa gửi được. Bạn kiểm tra lại email và thử lại nhé.");
        }
        form.reset();
        msg.textContent = "Đã nhận! Chúng tôi sẽ trả lời qua email " + email + " trong vòng 24 giờ.";
        if (window.TGTAnalytics) {
          window.TGTAnalytics.track("workshop_lead_submit", null, { teamSize: size });
        }
      }).catch(function (err) {
        // Lỗi mạng của trình duyệt (ví dụ "Failed to fetch") là tiếng Anh: thay bằng câu dễ hiểu
        msg.textContent = friendly && err && err.message
          ? err.message
          : "Chưa kết nối được tới máy chủ. Bạn kiểm tra mạng rồi bấm gửi lại nhé.";
      }).finally(function () {
        btn.disabled = false;
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
