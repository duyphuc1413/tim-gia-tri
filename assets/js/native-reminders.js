(function () {
  "use strict";

  var NOTIF_ID = 202601;

  function isNativeCapacitor() {
    return !!(
      window.Capacitor &&
      typeof window.Capacitor.isNativePlatform === "function" &&
      window.Capacitor.isNativePlatform()
    );
  }

  function getLocalNotificationsPlugin() {
    if (!window.Capacitor || !window.Capacitor.Plugins) return null;
    return window.Capacitor.Plugins.LocalNotifications || null;
  }

  var updateToastShown = false;

  /** Hiện thông báo nhỏ "Có bản mới · Tải lại" (không tự tải lại để khỏi mất chữ đang gõ). */
  function showUpdateToast() {
    if (updateToastShown || !document.body) return;
    updateToastShown = true;
    var box = document.createElement("div");
    box.className = "sw-toast";
    box.setAttribute("role", "status");
    var text = document.createElement("span");
    text.textContent = "Có bản mới";
    var reload = document.createElement("button");
    reload.type = "button";
    reload.className = "sw-toast-btn";
    reload.textContent = "Tải lại";
    reload.addEventListener("click", function () { window.location.reload(); });
    var close = document.createElement("button");
    close.type = "button";
    close.className = "sw-toast-close";
    close.setAttribute("aria-label", "Để sau");
    close.textContent = "×";
    close.addEventListener("click", function () {
      if (box.parentNode) box.parentNode.removeChild(box);
    });
    box.appendChild(text);
    box.appendChild(document.createTextNode(" · "));
    box.appendChild(reload);
    box.appendChild(close);
    document.body.appendChild(box);
  }

  /**
   * Đăng ký Service Worker cho PWA (tự bỏ qua nếu đang chạy trong file:// hoặc Capacitor native).
   * Lần cài đầu tiên không hiện gì; chỉ khi đã có bản cũ điều khiển trang mà bản mới lên thì mới báo.
   */
  function registerPwa() {
    if (isNativeCapacitor()) return;
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
      return;
    }
    var controlledAtLoad = !!navigator.serviceWorker.controller;
    var hadController = controlledAtLoad;

    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (hadController) showUpdateToast();
      hadController = true;
    });
    navigator.serviceWorker.addEventListener("message", function (event) {
      var data = event && event.data;
      if (data && data.type === "TGT_SW_UPDATED" && controlledAtLoad) {
        showUpdateToast();
      }
    });

    function doRegister() {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    }
    if (document.readyState === "complete") doRegister();
    else window.addEventListener("load", doRegister);
  }

  /**
   * Đặt lịch thông báo lặp lại hằng ngày trên ứng dụng iOS / Android (Capacitor LocalNotifications).
   */
  function scheduleNativeDaily(hour, minute, title, body) {
    var plugin = getLocalNotificationsPlugin();
    if (!plugin) {
      return Promise.resolve({ supported: false, mode: "web" });
    }

    return plugin.requestPermissions().then(function (perm) {
      if (!perm || perm.display !== "granted") {
        throw new Error("Bạn chưa cấp quyền thông báo cho ứng dụng.");
      }
      return plugin.cancel({ notifications: [{ id: NOTIF_ID }] }).catch(function () {});
    }).then(function () {
      return plugin.schedule({
        notifications: [
          {
            id: NOTIF_ID,
            title: title || "Tìm Giá Trị · Câu hỏi hôm nay",
            body: body || "Dành 1 phút trả lời câu hỏi hôm nay để giữ chuỗi nhé.",
            schedule: {
              on: { hour: Number(hour), minute: Number(minute) },
              repeats: true,
              allowWhileIdle: true
            }
          }
        ]
      });
    }).then(function () {
      return { supported: true, mode: "native" };
    });
  }

  function cancelNativeDaily() {
    var plugin = getLocalNotificationsPlugin();
    if (!plugin) return Promise.resolve();
    return plugin.cancel({ notifications: [{ id: NOTIF_ID }] }).catch(function () {});
  }

  registerPwa();

  window.TGTNativeReminders = {
    isNative: isNativeCapacitor,
    scheduleNativeDaily: scheduleNativeDaily,
    cancelNativeDaily: cancelNativeDaily
  };
})();
