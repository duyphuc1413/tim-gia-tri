/* Service worker của Tìm Giá Trị.
 * - Trang và tài nguyên: lấy mạng trước, quá ~3 giây hoặc mất mạng thì dùng bản đã lưu.
 * - Chỉ lưu tài nguyên cùng origin nằm trong danh sách cho phép (không lưu trang quản trị, không lưu API).
 * - Có bản mới: báo cho trang để hiện "Có bản mới · Tải lại".
 */
const CACHE_NAME = "tim-gia-tri-v5";
const NETWORK_TIMEOUT_MS = 3000;

const PRECACHE = [
  "./",
  "./index.html",
  "./daily.html",
  "./compare.html",
  "./account.html",
  "./workshop.html",
  "./privacy.html",
  "./manifest.webmanifest",
  "./assets/css/style.css",
  "./assets/fonts/be-vietnam-pro-400-latin.woff2",
  "./assets/fonts/be-vietnam-pro-400-vietnamese.woff2",
  "./assets/js/config.js",
  "./assets/js/billing-core.js",
  "./assets/js/growth-core.js",
  "./assets/js/daily-core.js",
  "./assets/js/data.js",
  "./assets/js/app.js",
  "./assets/js/pro-loader.js",
  "./assets/js/share-card.js",
  "./assets/js/analytics.js",
  "./assets/js/native-reminders.js",
  "./assets/js/auth.js",
  "./assets/js/pro.js",
  "./assets/js/account-page.js",
  "./assets/js/daily-page.js",
  "./assets/js/compare-page.js",
  "./assets/js/workshop-page.js",
  "./assets/img/icon-192.png",
  "./assets/img/icon-512.png",
  "./assets/img/icon-maskable-512.png",
  "./assets/img/apple-touch-icon.png"
];

const SCOPE_PATH = new URL("./", self.location.href).pathname;

/** Đường dẫn tương đối so với thư mục của sw.js (GitHub Pages: /tim-gia-tri/). */
function relPath(url) {
  return url.pathname.startsWith(SCOPE_PATH) ? url.pathname.slice(SCOPE_PATH.length) : null;
}

/** Chỉ cache những gì thuộc danh sách cho phép; trang quản trị (admin*) không bao giờ được lưu. */
function isCacheable(url) {
  if (url.origin !== self.location.origin) return false;
  const rel = relPath(url);
  if (rel === null || /admin/i.test(rel)) return false;
  if (rel === "") return true;
  if (/^[a-z-]+\.html$/.test(rel)) return PRECACHE.indexOf("./" + rel) !== -1;
  if (rel === "manifest.webmanifest") return true;
  return /^assets\/(css|js|img|fonts)\/[\w.-]+\.(css|js|png|svg|webp|jpg|woff2)$/.test(rel);
}

self.addEventListener("install", (event) => {
  // Tải từng file riêng: một file lỗi không làm hỏng cả lần cài
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE.map((path) =>
          fetch(new Request(path, { cache: "reload" }))
            .then((res) => (res && res.ok ? cache.put(path, res) : null))
            .catch(() => null)
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((clients) => {
        clients.forEach((c) => c.postMessage({ type: "TGT_SW_UPDATED", cache: CACHE_NAME }));
      })
  );
});

function fromCache(req, isNavigation) {
  return caches.match(req, { ignoreSearch: isNavigation }).then((hit) => {
    if (hit || !isNavigation) return hit;
    return caches.match("./index.html").then((idx) => idx || caches.match("./"));
  });
}

function offlineResponse() {
  return new Response("Bạn đang ngoại tuyến và trang này chưa được lưu trên máy.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

function networkFirst(req, isNavigation, cacheable) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (res) => {
      if (settled || !res) return false;
      settled = true;
      resolve(res);
      return true;
    };

    // Mạng chậm quá 3 giây: trả bản đã lưu (nếu có), mạng về sau vẫn cập nhật cache
    const timer = setTimeout(() => {
      fromCache(req, isNavigation).then(done).catch(() => {});
    }, NETWORK_TIMEOUT_MS);

    fetch(req)
      .then((res) => {
        clearTimeout(timer);
        if (cacheable && res && res.status === 200 && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        done(res);
      })
      .catch(() => {
        clearTimeout(timer);
        fromCache(req, isNavigation)
          .then((hit) => done(hit || offlineResponse()))
          .catch(() => done(offlineResponse()));
      });
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Khác origin (Supabase, font, CDN): để trình duyệt tự xử lý
  if (url.origin !== self.location.origin) return;

  const isNavigation = req.mode === "navigate";
  const rel = relPath(url);
  // Trang quản trị: luôn đi thẳng mạng, không lưu, không thay bằng bản khác
  if (rel !== null && /admin/i.test(rel)) return;

  const cacheable = isCacheable(url);
  if (!cacheable && !isNavigation) return;

  event.respondWith(networkFirst(req, isNavigation, cacheable));
});
