(function () {
  "use strict";

  var SANS = "'Be Vietnam Pro', system-ui, sans-serif";
  var SERIF = "'Noto Serif', Georgia, serif";
  var ELLIPSIS = "…";

  function font(spec, size, family) {
    return spec + " " + Math.round(size) + "px " + family;
  }

  /** Cắt chữ cho vừa maxWidth, thêm "…" nếu phải cắt. */
  function truncateToWidth(ctx, text, maxWidth) {
    var s = String(text || "");
    if (ctx.measureText(s).width <= maxWidth) return s;
    var lo = 0;
    var hi = s.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(s.slice(0, mid).replace(/\s+$/, "") + ELLIPSIS).width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return s.slice(0, lo).replace(/\s+$/, "") + ELLIPSIS;
  }

  /**
   * Đặt cỡ chữ lớn nhất (từ maxSize xuống minSize) để text nằm gọn trong maxWidth.
   * Nhỏ tới minSize mà vẫn dài thì cắt và thêm "…". Trả về chuỗi sẽ vẽ.
   */
  function fitText(ctx, text, maxWidth, spec, family, maxSize, minSize) {
    var size = maxSize;
    ctx.font = font(spec, size, family);
    while (size > minSize && ctx.measureText(text).width > maxWidth) {
      size -= 1;
      ctx.font = font(spec, size, family);
    }
    return truncateToWidth(ctx, text, maxWidth);
  }

  /** Xuống dòng theo chiều rộng; dòng cuối có "…" nếu còn chữ chưa vẽ. */
  function wrapLines(ctx, text, maxWidth, maxLines) {
    var words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var lines = [];
    var current = "";
    for (var i = 0; i < words.length; i++) {
      var test = current ? current + " " + words[i] : words[i];
      if (!current || ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
    var cut = !!(maxLines && lines.length > maxLines);
    if (cut) lines = lines.slice(0, maxLines);
    lines = lines.map(function (l) { return truncateToWidth(ctx, l, maxWidth); });
    if (cut) {
      var last = lines[lines.length - 1].replace(/…$/, "");
      var withDots = last + ELLIPSIS;
      while (last.length && ctx.measureText(withDots).width > maxWidth) {
        last = last.slice(0, -1).replace(/\s+$/, "");
        withDots = last + ELLIPSIS;
      }
      lines[lines.length - 1] = withDots;
    }
    return lines;
  }

  /** Chờ font web sẵn sàng (tối đa ~3 giây) để chữ trên ảnh không bị font dự phòng. */
  function ensureFonts() {
    if (!document.fonts || typeof document.fonts.load !== "function") return Promise.resolve();
    var sample = "Tìm Giá Trị ĐƯỢC ữ ệ";
    var loads = [
      "400 26px 'Be Vietnam Pro'",
      "500 26px 'Be Vietnam Pro'",
      "600 28px 'Be Vietnam Pro'",
      "700 28px 'Be Vietnam Pro'",
      "700 46px 'Noto Serif'",
      "italic 400 24px 'Noto Serif'"
    ].map(function (f) { return document.fonts.load(f, sample).catch(function () {}); });
    var all = Promise.all(loads).then(function () { return document.fonts.ready; });
    var timeout = new Promise(function (resolve) { setTimeout(resolve, 3000); });
    return Promise.race([all, timeout]).catch(function () {});
  }

  function getBrandDomain() {
    var cfg = window.TGT_CONFIG || {};
    var raw = (cfg.siteUrl || window.location.origin || "timgiatri.vn").replace(/^https?:\/\//, "").replace(/\/+$/, "");
    return raw || "timgiatri.vn";
  }

  function renderStoryCanvas(data) {
    var W = 1080;
    var H = 1920;
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext("2d");
    var inner = W - 216;

    ctx.fillStyle = "#F7F3EB";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#D8CFC0";
    ctx.lineWidth = 3;
    ctx.strokeRect(54, 54, W - 108, H - 108);

    ctx.fillStyle = "#A93226";
    ctx.fillRect(54, 54, W - 108, 14);

    ctx.fillStyle = "#A93226";
    ctx.font = font("700", 28, SANS);
    ctx.fillText("TÌM GIÁ TRỊ · BẢN ĐỒ CỐT LÕI", 108, 152);

    ctx.fillStyle = "#6F675C";
    ctx.font = font("500", 26, SANS);
    ctx.fillText(truncateToWidth(ctx, data.dateStr || "", inner), 108, 198);

    // Tiêu đề chính: thu cỡ chữ tới khi vừa 2 dòng
    ctx.fillStyle = "#1D1B18";
    var title = data.name ? ("Top 5 giá trị của " + data.name) : "Top 5 giá trị cốt lõi của tôi";
    var tSize = 72;
    var titleLines;
    do {
      ctx.font = font("700", tSize, SERIF);
      titleLines = wrapLines(ctx, title, inner, 2);
      var overflow = titleLines.length === 2 && /…$/.test(titleLines[1]);
      if (!overflow) break;
      tSize -= 4;
    } while (tSize >= 52);
    var y = 300;
    titleLines.forEach(function (line) {
      ctx.fillText(line, 108, y);
      y += Math.round(tSize * 1.2);
    });

    ctx.strokeStyle = "#A93226";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(108, y - 24);
    ctx.lineTo(240, y - 24);
    ctx.stroke();

    var top5 = (data.ranking || []).slice(0, 5);
    var defs = data.definitions || {};
    var cardY = y + 28;
    var cardH = 188;
    var gap = 24;

    top5.forEach(function (val, idx) {
      ctx.fillStyle = idx === 0 ? "#FFFDF9" : "#FBF8F2";
      ctx.fillRect(108, cardY, inner, cardH);

      ctx.strokeStyle = idx === 0 ? "#A93226" : "#DFD7C9";
      ctx.lineWidth = idx === 0 ? 3 : 2;
      ctx.strokeRect(108, cardY, inner, cardH);

      ctx.fillStyle = idx === 0 ? "#A93226" : "#C9BEB0";
      ctx.fillRect(108, cardY, 10, cardH);

      ctx.fillStyle = "#A93226";
      ctx.font = font("700", 34, SANS);
      ctx.fillText("#" + (idx + 1), 148, cardY + 66);

      // Tên giá trị: tự thu nhỏ cho vừa ô, quá dài thì thêm "…"
      ctx.fillStyle = "#1D1B18";
      var valText = fitText(ctx, String(val), W - 108 - 224 - 32, "700", SERIF, 46, 30);
      ctx.fillText(valText, 224, cardY + 68);

      var defText = defs[val] && defs[val].def ? defs[val].def : "";
      if (defText) {
        ctx.fillStyle = "#544D44";
        ctx.font = font("400", 26, SANS);
        var dLines = wrapLines(ctx, "“" + defText + "”", W - 310, 2);
        var dy = cardY + 116;
        dLines.forEach(function (dl) {
          ctx.fillText(dl, 148, dy);
          dy += 36;
        });
      } else {
        ctx.fillStyle = "#7D7468";
        ctx.font = font("italic 400", 25, SERIF);
        ctx.fillText(idx === 0 ? "Giá trị số 1" : "Giá trị cốt lõi đã sống", 148, cardY + 124);
      }

      cardY += cardH + gap;
    });

    var antis = (data.antis || []).slice(0, 4);
    if (antis.length) {
      var antiY = Math.max(cardY + 24, 1580);
      ctx.fillStyle = "#6F675C";
      ctx.font = font("700", 24, SANS);
      ctx.fillText("ĐIỀU TÔI KHÔNG CHỊU NỔI:", 108, antiY);

      ctx.fillStyle = "#1D1B18";
      ctx.font = font("500", 28, SANS);
      var antiLines = wrapLines(ctx, antis.join("  ·  "), inner, 2);
      var ay = antiY + 42;
      antiLines.forEach(function (al) {
        ctx.fillText(al, 108, ay);
        ay += 38;
      });
    }

    ctx.strokeStyle = "#D8CFC0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(108, H - 156);
    ctx.lineTo(W - 108, H - 156);
    ctx.stroke();

    ctx.fillStyle = "#1D1B18";
    ctx.font = font("600", 28, SANS);
    ctx.fillText("Tự tìm bản đồ giá trị miễn phí tại:", 108, H - 108);

    ctx.fillStyle = "#A93226";
    var domain = fitText(ctx, getBrandDomain(), inner, "700", SANS, 28, 20);
    ctx.fillText(domain, 108, H - 70);

    return canvas;
  }

  function renderLandscapeCanvas(data) {
    var W = 1200;
    var H = 630;
    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext("2d");

    ctx.fillStyle = "#F7F3EB";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#D8CFC0";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    ctx.fillStyle = "#A93226";
    ctx.fillRect(28, 28, 12, H - 56);

    ctx.fillStyle = "#A93226";
    ctx.font = font("700", 18, SANS);
    ctx.fillText("TÌM GIÁ TRỊ · BẢN ĐỒ CỐT LÕI", 76, 94);

    ctx.fillStyle = "#1D1B18";
    var title = data.name ? ("Bản đồ giá trị của " + data.name) : "Bản đồ giá trị cốt lõi của tôi";
    var tSize = 44;
    var tLines;
    do {
      ctx.font = font("700", tSize, SERIF);
      tLines = wrapLines(ctx, title, 470, 3);
      if (!(tLines.length === 3 && /…$/.test(tLines[2]))) break;
      tSize -= 3;
    } while (tSize >= 32);
    var ty = 158;
    tLines.forEach(function (line) {
      ctx.fillText(line, 76, ty);
      ty += Math.round(tSize * 1.27);
    });

    ctx.fillStyle = "#6F675C";
    ctx.font = font("500", 18, SANS);
    ctx.fillText(truncateToWidth(ctx, data.dateStr || "", 470), 76, ty + 14);

    var top1 = (data.ranking && data.ranking[0]) || "";
    var top1Def = top1 && data.definitions && data.definitions[top1] ? data.definitions[top1].def : "";
    if (top1Def) {
      ctx.fillStyle = "#4A433A";
      ctx.font = font("italic 400", 21, SERIF);
      var maxQ = Math.max(1, Math.min(4, Math.floor((H - 100 - (ty + 68)) / 32) + 1));
      var qLines = wrapLines(ctx, "“" + top1Def + "”", 470, maxQ);
      var qy = ty + 68;
      qLines.forEach(function (ql) {
        ctx.fillText(ql, 76, qy);
        qy += 32;
      });
    }

    ctx.fillStyle = "#A93226";
    var domain = fitText(ctx, getBrandDomain(), 470, "700", SANS, 19, 14);
    ctx.fillText(domain, 76, H - 64);

    var top5 = (data.ranking || []).slice(0, 5);
    var rx = 600;
    var rw = 532;
    var ry = 76;
    var rh = 86;
    top5.forEach(function (val, idx) {
      ctx.fillStyle = idx === 0 ? "#FFFDF9" : "#FBF8F2";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = idx === 0 ? "#A93226" : "#DFD7C9";
      ctx.lineWidth = idx === 0 ? 2.5 : 1.5;
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.fillStyle = "#A93226";
      ctx.font = font("700", 22, SANS);
      ctx.fillText("#" + (idx + 1), rx + 22, ry + 52);

      ctx.fillStyle = "#1D1B18";
      var v = fitText(ctx, String(val), rw - 76 - 22, "700", SERIF, 28, 18);
      ctx.fillText(v, rx + 76, ry + 53);

      ry += rh + 14;
    });

    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) { resolve(blob); }, "image/png");
        return;
      }
      // Trình duyệt rất cũ: đổi dataURL sang Blob
      var dataUrl = canvas.toDataURL("image/png");
      var bin = atob(dataUrl.split(",")[1]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      resolve(new Blob([arr], { type: "image/png" }));
    });
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.download = filename;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /**
   * Vẽ thẻ chia sẻ rồi mở bảng chia sẻ của điện thoại (nếu hỗ trợ gửi file), không thì tải ảnh về.
   * Trả về Promise<"shared" | "downloaded" | "cancelled">.
   */
  function download(format, data) {
    var suffix = format === "landscape" ? "facebook-16x9" : "story-9x16";
    var filename = "ban-do-gia-tri-" + suffix + ".png";

    return ensureFonts().then(function () {
      var canvas = format === "landscape" ? renderLandscapeCanvas(data || {}) : renderStoryCanvas(data || {});
      return canvasToBlob(canvas);
    }).then(function (blob) {
      if (!blob) throw new Error("Chưa tạo được ảnh.");
      var file = null;
      try { file = new File([blob], filename, { type: "image/png" }); } catch (e) { file = null; }
      var canShareFile = !!(file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));

      function track(mode) {
        if (window.TGTAnalytics) window.TGTAnalytics.track("share_card_download", 8, { format: format, mode: mode });
      }

      if (canShareFile) {
        return navigator.share({ files: [file], title: "Bản đồ giá trị của tôi" }).then(function () {
          track("share");
          return "shared";
        }).catch(function (err) {
          if (err && err.name === "AbortError") return "cancelled";
          // Mất quyền chia sẻ (ví dụ chờ vẽ quá lâu): tải ảnh về thay thế
          saveBlob(blob, filename);
          track("download");
          return "downloaded";
        });
      }
      saveBlob(blob, filename);
      track("download");
      return "downloaded";
    });
  }

  window.TGTShareCard = {
    download: download,
    _fitText: fitText,
    _wrapLines: wrapLines
  };
})();
