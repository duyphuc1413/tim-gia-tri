(function () {
  "use strict";

  var WORKBOOK_KEY = "tim-gia-tri-v1";
  var DAILY_KEY = "tim-gia-tri-daily-v1";
  var REMINDER_TIME_KEY = "tim-gia-tri-daily-time";
  var START_KEY = "tim-gia-tri-daily-start";
  var SVG_NS = "http://www.w3.org/2000/svg";

  var promptOffset = 0;
  var selectedScore = 4;

  function $(id) { return document.getElementById(id); }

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

  function formatDay(dateKey) {
    var p = String(dateKey || "").split("-");
    return p.length === 3 ? Number(p[2]) + "/" + Number(p[1]) : dateKey;
  }

  function formatAvg(n) {
    return n === null ? "–" : String(n).replace(".", ",");
  }

  function loadWorkbookProfile() {
    var Core = window.TimGiaTriCore;
    try {
      var raw = window.localStorage.getItem(WORKBOOK_KEY);
      if (!raw) return { ranking: [], antis: [] };
      var parsed = JSON.parse(raw);
      var clean = Core ? Core.sanitizeSavedState(parsed) : parsed;
      return {
        ranking: (clean && Array.isArray(clean.ranking)) ? clean.ranking.slice(0, 5) : [],
        antis: (clean && Array.isArray(clean.antis)) ? clean.antis.slice(0, 5) : []
      };
    } catch (e) {
      return { ranking: [], antis: [] };
    }
  }

  function loadDailyLogs() {
    try {
      var raw = window.localStorage.getItem(DAILY_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveDailyLogs(logs) {
    try {
      window.localStorage.setItem(DAILY_KEY, JSON.stringify(logs.slice(0, 365)));
    } catch (e) {}
  }

  /** Ngày bắt đầu thói quen: lưu lại một lần để «Ngày X/30» đếm từ hôm bạn bắt đầu. */
  function getStartKey(logs, today) {
    var Daily = window.TimGiaTriDaily;
    var stored = "";
    try { stored = window.localStorage.getItem(START_KEY) || ""; } catch (e) {}
    var key = Daily.resolveStartKey(stored, logs, today);
    if (key !== stored) {
      try { window.localStorage.setItem(START_KEY, key); } catch (e) {}
    }
    return key;
  }

  function readReminderTime() {
    var Daily = window.TimGiaTriDaily;
    return Daily.parseTimeValue($("reminderTimeInput").value, 20, 30);
  }

  /* ---------- Thang điểm 1–5 dạng radiogroup chuẩn ---------- */
  function selectScore(n, focus) {
    selectedScore = n;
    var pills = $("dailyRatingPills");
    Array.prototype.forEach.call(pills.querySelectorAll('[role="radio"]'), function (btn) {
      var on = Number(btn.getAttribute("data-score")) === n;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
      if (on && focus) btn.focus();
    });
  }

  function renderRating() {
    var pills = $("dailyRatingPills");
    pills.textContent = "";
    var labels = { 1: "1 điểm, rất ít", 2: "2 điểm", 3: "3 điểm, vừa vừa", 4: "4 điểm", 5: "5 điểm, sống trọn" };
    [1, 2, 3, 4, 5].forEach(function (n) {
      var btn = el("button", {
        type: "button",
        role: "radio",
        className: "checkin-pill",
        "data-score": String(n),
        "aria-label": labels[n]
      }, String(n));
      btn.addEventListener("click", function () { selectScore(n, true); });
      pills.appendChild(btn);
    });
    selectScore(selectedScore, false);
  }

  function onRatingKey(e) {
    var keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    var next = null;
    if (keys[e.key]) {
      next = selectedScore + keys[e.key];
      if (next > 5) next = 1;
      if (next < 1) next = 5;
    } else if (e.key === "Home") {
      next = 1;
    } else if (e.key === "End") {
      next = 5;
    } else if (/^[1-5]$/.test(e.key)) {
      next = Number(e.key);
    }
    if (next !== null) {
      e.preventDefault();
      selectScore(next, true);
    }
  }

  /* ---------- Biểu đồ SVG nhẹ: điểm 1–5 theo từng giá trị trong 30 ngày ---------- */
  function buildSparkline(points, totalDays, label) {
    var W = 300;
    var H = 56;
    var padX = 6;
    var padY = 8;
    function x(i) { return padX + (totalDays > 1 ? (i * (W - padX * 2)) / (totalDays - 1) : 0); }
    function y(score) { return padY + ((5 - score) * (H - padY * 2)) / 4; }

    var svg = svgEl("svg", {
      viewBox: "0 0 " + W + " " + H,
      preserveAspectRatio: "none",
      class: "trend-svg",
      role: "img",
      "aria-label": label,
      focusable: "false"
    });
    [1, 3, 5].forEach(function (lvl) {
      svg.appendChild(svgEl("line", {
        x1: padX, x2: W - padX, y1: y(lvl), y2: y(lvl),
        class: "trend-grid" + (lvl === 3 ? " mid" : ""),
        "vector-effect": "non-scaling-stroke"
      }));
    });
    if (points.length > 1) {
      svg.appendChild(svgEl("polyline", {
        points: points.map(function (p) { return x(p.dayIndex) + "," + y(p.score); }).join(" "),
        class: "trend-line",
        "vector-effect": "non-scaling-stroke"
      }));
    }
    points.forEach(function (p) {
      // Chấm tròn = đoạn thẳng rất ngắn đầu tròn, không bị kéo méo khi SVG giãn ngang
      svg.appendChild(svgEl("path", {
        d: "M" + x(p.dayIndex) + "," + y(p.score) + " h0.01",
        class: "trend-dot" + (p.dayIndex === totalDays - 1 ? " today" : ""),
        "vector-effect": "non-scaling-stroke"
      }));
    });
    return svg;
  }

  function renderTrend(logs, profile, today) {
    var Daily = window.TimGiaTriDaily;
    var box = $("dailyValueChart");
    if (!box) return;
    box.textContent = "";
    var sum = Daily.summarizeValueScores(logs, profile.ranking, today, 30);

    if (!sum.overall.count) {
      box.appendChild(el("p", { className: "empty-note" },
        "Ghi vài ngày là biểu đồ sẽ hiện ra: mỗi chấm là điểm 1–5 của một ngày, xếp theo giá trị mà câu hỏi hôm đó nhắc tới."));
      return;
    }

    var rows = sum.series.slice();
    rows.push({ value: "Mọi ngày", points: sum.overall.points, avg: sum.overall.avg, count: sum.overall.count, overall: true });

    var list = el("ul", { className: "trend-list" });
    rows.forEach(function (r) {
      var last = r.points.length ? r.points[r.points.length - 1] : null;
      var label = r.value + ": " + (r.count
        ? r.count + " ngày có điểm trong 30 ngày qua, trung bình " + formatAvg(r.avg) + " trên 5" +
          (last ? ", lần gần nhất ngày " + formatDay(last.dateKey) + " được " + last.score + " điểm" : "")
        : "chưa có ngày nào trong 30 ngày qua");
      var li = el("li", { className: "trend-row" + (r.overall ? " overall" : "") });
      li.appendChild(el("span", { className: "trend-name" }, r.value));
      li.appendChild(buildSparkline(r.points, sum.days.length, label));
      li.appendChild(el("span", { className: "trend-avg", "aria-hidden": "true" },
        r.count ? formatAvg(r.avg) + "/5" : "chưa có"));
      list.appendChild(li);
    });
    box.appendChild(list);
    box.appendChild(el("p", { className: "trend-axis", "aria-hidden": "true" },
      "Từ " + formatDay(sum.days[0]) + " tới hôm nay · đường kẻ giữa là mức 3 điểm"));
  }

  function renderYesterday(logs, today) {
    var Daily = window.TimGiaTriDaily;
    var box = $("dailyYesterday");
    if (!box) return;
    var y = Daily.getYesterdayEntry(logs, today);
    box.textContent = "";
    if (!y) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.appendChild(el("p", { className: "daily-yesterday-lbl" },
      "Hôm qua bạn trả lời (" + (y.score || 4) + "/5 điểm):"));
    if (y.question) box.appendChild(el("p", { className: "daily-hist-q" }, y.question));
    box.appendChild(el("blockquote", { className: "daily-yesterday-a" }, y.answer));
  }

  function render() {
    var Daily = window.TimGiaTriDaily;
    if (!Daily) return;

    var profile = loadWorkbookProfile();
    var logs = loadDailyLogs();
    var today = new Date();
    var todayKey = Daily.toDateKey(today);
    var startKey = getStartKey(logs, today);

    // 1. Chuỗi ngày & 14 chấm
    var st = Daily.computeStreak(logs, today);
    $("streakCurrent").textContent = String(st.currentStreak);
    $("streakLongest").textContent = String(st.longestStreak);
    $("streakTotal").textContent = String(st.totalDays);

    var dots = $("streakDots");
    dots.textContent = "";
    st.last14Days.forEach(function (d) {
      var label = (d.isToday ? "Hôm nay, " : "Ngày ") + formatDay(d.dateKey) + ": " + (d.done ? "đã ghi" : "chưa ghi");
      var dot = el("li", {
        className: "streak-dot" + (d.done ? " done" : "") + (d.isToday ? " today" : ""),
        "aria-label": label,
        title: label
      });
      dot.appendChild(el("span", { "aria-hidden": "true" }, String(d.dayNum)));
      dots.appendChild(dot);
    });

    // 2. Câu hỏi hôm nay
    var p = Daily.getDailyPrompt(today, profile.ranking, profile.antis, promptOffset, startKey);
    $("dailyPromptMeta").textContent = "Ngày " + p.cycleDay + "/" + p.totalCycle + " · " + p.category;
    $("dailyQuestion").textContent = p.question;
    $("dailyHint").textContent = p.hint;

    var topBar = $("dailyTopValuesBar");
    topBar.textContent = "";
    if (profile.ranking.length) {
      topBar.appendChild(el("span", { className: "daily-top-lbl" }, "Top giá trị của bạn:"));
      profile.ranking.slice(0, 5).forEach(function (v, idx) {
        topBar.appendChild(el("span", { className: "daily-val-chip" }, "#" + (idx + 1) + " " + v));
      });
    } else {
      topBar.appendChild(el("span", { className: "daily-top-lbl" },
        "Mẹo: làm xong bài 7 bước thì câu hỏi sẽ tự đổi theo đúng Top 5 giá trị của bạn."));
    }

    renderYesterday(logs, today);

    // Nếu hôm nay đã ghi, điền sẵn vào form để có thể xem/sửa
    var todayEntry = logs.find(function (l) { return l.dateKey === todayKey; });
    if (todayEntry && !$("dailyAnswer").value) {
      $("dailyAnswer").value = todayEntry.answer || "";
      selectedScore = Number(todayEntry.score) || 4;
    }

    renderRating();
    renderTrend(logs, profile, today);

    // 3. Lịch sử gần đây
    var hist = $("dailyHistoryList");
    hist.textContent = "";
    if (!logs.length) {
      hist.appendChild(el("p", { className: "empty-note" }, "Chưa ghi ngày nào. Viết 1–2 dòng cho hôm nay nhé!"));
      return;
    }
    logs.slice(0, 14).forEach(function (item) {
      var card = el("div", { className: "daily-hist-card" });
      var meta = el("div", { className: "daily-hist-meta" });
      meta.appendChild(el("strong", null, item.dateKey + " · " + (item.score || 4) + "/5 điểm"));
      meta.appendChild(el("span", null, item.category || ""));
      card.appendChild(meta);
      if (item.question) card.appendChild(el("p", { className: "daily-hist-q" }, item.question));
      card.appendChild(el("p", { className: "daily-hist-a" }, item.answer || ""));
      hist.appendChild(card);
    });
  }

  function init() {
    var Daily = window.TimGiaTriDaily;
    if (!Daily) return;

    // Khôi phục giờ nhắc đã chọn (giữ đúng HH:00 và 00:xx)
    var savedTime = "";
    try { savedTime = window.localStorage.getItem(REMINDER_TIME_KEY) || ""; } catch (e) {}
    var parsedSaved = Daily.parseTimeValue(savedTime);
    if (parsedSaved.valid) {
      $("reminderTimeInput").value = parsedSaved.text;
    }

    $("dailyRatingPills").addEventListener("keydown", onRatingKey);

    $("nextPromptBtn").addEventListener("click", function () {
      promptOffset += 1;
      render();
    });

    $("dailyForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var answer = ($("dailyAnswer").value || "").trim();
      if (!answer) {
        $("dailyMsg").textContent = "Viết ít nhất 1 câu ngắn rồi hãy lưu.";
        return;
      }
      var profile = loadWorkbookProfile();
      var today = new Date();
      var todayKey = Daily.toDateKey(today);
      var all = loadDailyLogs();
      var p = Daily.getDailyPrompt(today, profile.ranking, profile.antis, promptOffset, getStartKey(all, today));

      var logs = all.filter(function (l) { return l.dateKey !== todayKey; });
      logs.unshift({
        dateKey: todayKey,
        savedAt: today.toISOString(),
        category: p.category,
        question: p.question,
        focusValue: p.focusValue,
        answer: answer,
        score: selectedScore
      });
      saveDailyLogs(logs);
      $("dailyMsg").textContent = "Đã lưu! Mai quay lại để giữ chuỗi nhé.";
      render();
    });

    function saveTime(val) {
      var t = Daily.parseTimeValue(val);
      if (!t.valid) return;
      try { window.localStorage.setItem(REMINDER_TIME_KEY, t.text); } catch (e) {}
    }

    document.querySelectorAll("[data-preset-time]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var val = btn.getAttribute("data-preset-time");
        $("reminderTimeInput").value = val;
        saveTime(val);
      });
    });

    $("reminderTimeInput").addEventListener("change", function () {
      saveTime($("reminderTimeInput").value);
    });

    $("downloadDailyIcsBtn").addEventListener("click", function () {
      var t = readReminderTime();
      var profile = loadWorkbookProfile();
      var cfg = window.TGT_CONFIG || {};
      var ics = Daily.buildDailyReminderIcs({
        hour: t.hour,
        minute: t.minute,
        topValues: profile.ranking,
        siteUrl: cfg.siteUrl || (window.location.origin + window.location.pathname.replace(/\/[^/]*$/, ""))
      });
      var blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "tim-gia-tri-nhac-hang-ngay.ics";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      $("reminderMsg").textContent = (t.valid ? "" : "Giờ chưa hợp lệ nên dùng 20:30. ") +
        "Đã tải file lịch nhắc lúc " + t.text + " mỗi ngày. Mở file để thêm vào Lịch iPhone hoặc Google Calendar. Tải lại với giờ khác thì lịch sẽ thay giờ cũ, không thêm lời nhắc thứ hai.";
    });

    $("enableNativeNotifBtn").addEventListener("click", function () {
      var t = readReminderTime();
      var Native = window.TGTNativeReminders;
      if (Native && Native.isNative()) {
        Native.scheduleNativeDaily(t.hour, t.minute).then(function () {
          $("reminderMsg").textContent = "Đã bật thông báo lúc " + t.text + " mỗi ngày trên máy này.";
        }).catch(function (err) {
          $("reminderMsg").textContent = (err && err.message) || "Chưa đặt được thông báo trên máy.";
        });
      } else {
        $("reminderMsg").textContent = "Bạn đang dùng trình duyệt web. Bấm “Tải lịch nhắc hằng ngày (.ics)” để điện thoại nhắc đều mỗi ngày, hoặc cài ứng dụng trên điện thoại.";
      }
    });

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
