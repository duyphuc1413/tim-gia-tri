(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TimGiaTriDaily = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAILY_PROMPTS = [
    { category: "Sống đúng giá trị", question: "Hôm nay bạn có làm việc nhỏ nào, dù chỉ 5 phút, để sống đúng với «{top1}» hơn hôm qua không?", hint: "Không cần việc lớn. Một việc cụ thể bạn đã làm thật hôm nay là đủ." },
    { category: "Ranh giới & Nói không", question: "Nếu hôm nay phải nói «không» với một việc để giữ «{top2}», đó là việc gì?", hint: "Mỗi lần gật đầu cho qua là bớt đi thời gian của một giá trị quan trọng hơn." },
    { category: "Năng lượng", question: "Lúc nào hôm nay bạn thấy hăng hái nhất? Lúc đó gắn với giá trị nào trong Top 5?", hint: "Lúc mình hăng hái nhất thường là lúc giá trị cốt lõi đang được sống." },
    { category: "Ranh giới đỏ", question: "Hôm nay có lúc nào bạn bứt rứt vì gặp phải «{anti1}» không? Bạn đã phản ứng ra sao?", hint: "Gọi được tên thứ làm mình mệt là bước đầu để giữ ranh giới." },
    { category: "Mối quan hệ", question: "Hôm nay bạn làm được điều nhỏ gì cho người quan trọng với mình mà vẫn giữ được «{top1}»?", hint: "Giá trị của bạn cũng hiện ra trong cách bạn đối xử với người khác." },
    { category: "Quyết định nhỏ", question: "Trong các quyết định hôm nay, từ cách dùng thời gian tới cách trả lời tin nhắn, cái nào thể hiện rõ nhất «{top3}»?", hint: "Con người mình được góp từ hàng chục lựa chọn nhỏ mỗi ngày." },
    { category: "Soi lại buổi tối", question: "Tua lại hôm nay như một đoạn phim ngắn, cảnh nào làm bạn thấy tự hào về mình nhất?", hint: "Cảnh đó thường là lúc bạn sống khớp với giá trị số 1 của mình." },
    { category: "Sống đúng giá trị", question: "Hôm nay có việc nào bạn làm chỉ vì «nên làm» hay vì sợ người ta đánh giá, chứ không phải vì «{top1}»?", hint: "Chỉ cần nhận ra một việc mình làm vì áp lực bên ngoài là đã nhẹ đi một nửa." },
    { category: "Thời gian & Ưu tiên", question: "Nhìn lịch hôm nay: hai giá trị đầu bảng («{top1}» và «{top2}») được bao nhiêu phút?", hint: "Lịch không nói dối. Thời gian đổ vào đâu thì đó là thứ bạn đang ưu tiên." },
    { category: "Ranh giới & Nói không", question: "Có cuộc nói chuyện thẳng nào bạn đang lần lữa vì ngại mất lòng, dù nó dính tới «{top1}»?", hint: "Viết ra câu mở đầu ngắn nhất bạn có thể nói trong tuần này." },
    { category: "Năng lượng", question: "Hôm nay việc gì làm bạn đuối sức nhanh nhất? Nó có đang đi ngược «{top2}» không?", hint: "Mệt rã rời thường do làm trái giá trị nhiều hơn là do việc nhiều." },
    { category: "Bằng chứng sống", question: "Một người lạ chỉ nhìn bạn làm gì hôm nay sẽ đoán giá trị số 1 của bạn là gì?", hint: "Nếu đáp án khác «{top1}», đừng tự trách. Mai chỉnh lại một việc là được." },
    { category: "Học hỏi", question: "Hôm nay có chuyện gì không như ý mà giúp bạn hiểu thêm về mình?", hint: "Lúc kế hoạch đổ bể, giá trị thật hay lộ ra rõ nhất." },
    { category: "Mối quan hệ", question: "Hôm nay ở cạnh ai bạn thấy mình được là chính mình nhất? Vì sao?", hint: "Người tôn trọng những gì bạn coi trọng là người đáng giữ." },
    { category: "Sống đúng giá trị", question: "Nếu mai bạn sống trọn «{top2}», buổi sáng sẽ bắt đầu khác đi thế nào?", hint: "Thử sắp 15 phút đầu ngày theo đúng giá trị đó." },
    { category: "Quyết định nhỏ", question: "Tiền và thời gian bạn bỏ ra hôm nay có phục vụ Top 5 giá trị của bạn không?", hint: "Tiền và sự chú ý là hai lá phiếu bạn bỏ ra mỗi ngày." },
    { category: "Ranh giới đỏ", question: "Gặp «{anti1}», bạn hay im lặng chịu đựng hay bình tĩnh đặt ranh giới?", hint: "Nói sớm bao giờ cũng nhẹ hơn để dồn rồi bùng nổ." },
    { category: "Bình an nội tâm", question: "Hôm nay có lúc nào bạn thấy nhẹ người vì đã thật lòng với cảm xúc và lựa chọn của mình không?", hint: "Cảm giác nhẹ người đó cho thấy bạn đang sống đúng với mình." },
    { category: "Cân bằng", question: "Giữa «{top1}» và «{top3}», hôm nay bạn bỏ quên bên nào? Tối nay làm việc gì trong 10 phút để bù lại?", hint: "Đừng đợi cuối tuần mới chăm lại giá trị đang thiếu." },
    { category: "Mối quan hệ", question: "Hôm nay bạn có vô tình áp đặt giá trị số 1 của mình («{top1}») lên người khác không?", hint: "Mỗi người ưu tiên một kiểu. Hiểu được vậy là bớt được 80% xung đột." },
    { category: "Hành động", question: "Tuần này bạn giữ được thói quen nhỏ nào đang âm thầm nuôi «{top1}»?", hint: "Ghi nhận bước nhỏ thì mai mình dễ làm lại." },
    { category: "Năng lượng", question: "Hôm nay bạn «sống thật với mình» được mấy điểm, từ 1 đến 5? Vì sao?", hint: "Một dòng thật lòng là đủ. Không có điểm tốt hay xấu." },
    { category: "Ranh giới & Nói không", question: "Hôm nay thông báo, nhóm chat hay việc vặt nào kéo bạn ra khỏi «{top2}»?", hint: "Tắt bớt một thứ gây xao nhãng ngay bây giờ." },
    { category: "Bằng chứng sống", question: "Hôm nay bạn đã giữ lời hứa nào với chính mình, dù chẳng ai kiểm tra?", hint: "Tự trọng được xây từ những lời hứa nhỏ bạn giữ khi chỉ có một mình." },
    { category: "Tầm nhìn", question: "Nếu 365 ngày tới y hệt hôm nay, bạn có ưng con người mình sẽ trở thành không?", hint: "Câu này giúp bạn thấy sớm những chỗ đang lệch dần." },
    { category: "Sống đúng giá trị", question: "Hôm nay bạn làm tốt việc gì nhờ theo «{top3}»?", hint: "Đừng chỉ soi lỗi. Ghi lại cả những lúc bạn đang sống đúng." },
    { category: "Quyết định nhỏ", question: "Có việc gì lởn vởn trong đầu bạn mấy ngày nay? Lấy «{top1}» làm thước đo thì bạn sẽ chốt thế nào?", hint: "Có thước đo rõ thì quyết định nhẹ hơn nhiều." },
    { category: "Biết ơn", question: "Hôm nay có chuyện bình thường nào làm bạn thấy biết ơn cuộc sống hiện tại?", hint: "Biết ơn giúp bạn thấy rõ những gì mình đang có." },
    { category: "Chuẩn bị ngày mai", question: "Mai chỉ được chọn một việc quan trọng nhất gắn với «{top1}», bạn chọn việc gì?", hint: "Ghi giờ làm việc đó vào lịch trước khi đi ngủ." },
    { category: "Tổng kết chu kỳ", question: "Nhìn lại 30 ngày qua, giá trị nào trong Top 5 bạn sống tốt nhất, giá trị nào tháng tới cần ưu tiên hơn?", hint: "Đây là lúc nên mở lại Bản đồ giá trị và cập nhật Check-in." }
  ];

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function toDateKey(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    if (isNaN(d.getTime())) d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function dayOfYear(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var start = new Date(d.getFullYear(), 0, 0);
    var diff = d - start;
    return Math.floor(diff / 86400000);
  }

  var DAY_MS = 86400000;
  var DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  function keyToUtc(key) {
    var m = DATE_KEY_RE.exec(String(key || ""));
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function isDateKey(key) {
    return !isNaN(keyToUtc(key));
  }

  /** Số ngày lịch giữa 2 dateKey (b - a), không bị lệch giờ mùa hè. */
  function daysBetweenKeys(a, b) {
    var ta = keyToUtc(a);
    var tb = keyToUtc(b);
    if (isNaN(ta) || isNaN(tb)) return NaN;
    return Math.round((tb - ta) / DAY_MS);
  }

  /**
   * Đọc giờ "HH:MM" (cho phép "H:MM" và "HH:MM:SS"). Giờ không hợp lệ thì dùng mặc định.
   * Trả về { hour, minute, valid, text }.
   */
  function parseTimeValue(value, fallbackHour, fallbackMinute) {
    var fh = typeof fallbackHour === "number" ? fallbackHour : 20;
    var fm = typeof fallbackMinute === "number" ? fallbackMinute : 30;
    var m = /^\s*(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*$/.exec(String(value == null ? "" : value));
    var valid = false;
    var hour = fh;
    var minute = fm;
    if (m) {
      var h = Number(m[1]);
      var mi = Number(m[2]);
      if (h >= 0 && h <= 23 && mi >= 0 && mi <= 59) {
        hour = h;
        minute = mi;
        valid = true;
      }
    }
    return { hour: hour, minute: minute, valid: valid, text: pad2(hour) + ":" + pad2(minute) };
  }

  /**
   * Ngày bắt đầu thói quen của người dùng: sớm nhất trong (ngày đã lưu, ngày nhật ký đầu tiên, hôm nay).
   */
  function resolveStartKey(storedKey, logs, today) {
    var candidates = [toDateKey(today instanceof Date ? today : new Date(today || Date.now()))];
    if (isDateKey(storedKey)) candidates.push(storedKey);
    if (Array.isArray(logs)) {
      logs.forEach(function (l) {
        if (l && isDateKey(l.dateKey)) candidates.push(l.dateKey);
      });
    }
    candidates.sort();
    return candidates[0];
  }

  /** Ngày thứ mấy trong chu kỳ (1..len) tính từ ngày bắt đầu của người dùng. */
  function getCycleDay(startKey, date, len) {
    var total = typeof len === "number" && len > 0 ? Math.floor(len) : DAILY_PROMPTS.length;
    var diff = daysBetweenKeys(startKey, toDateKey(date instanceof Date ? date : new Date(date || Date.now())));
    if (isNaN(diff) || diff < 0) diff = 0;
    return (diff % total) + 1;
  }

  function interpolate(text, ranking, antis) {
    var top1 = (ranking && ranking[0]) || "giá trị số 1 của bạn";
    var top2 = (ranking && ranking[1]) || "giá trị số 2 của bạn";
    var top3 = (ranking && ranking[2]) || "giá trị cốt lõi của bạn";
    var anti1 = (antis && antis[0]) || "điều bạn không chịu nổi";
    return String(text || "")
      .replace(/\{top1\}/g, top1)
      .replace(/\{top2\}/g, top2)
      .replace(/\{top3\}/g, top3)
      .replace(/\{anti1\}/g, anti1);
  }

  /**
   * Lấy câu hỏi mỗi ngày theo chu kỳ 30 ngày, cá nhân hóa theo Top 5 & Anti-values.
   * startKey (YYYY-MM-DD): ngày bắt đầu của người dùng, để «Ngày X/30» đếm từ hôm họ bắt đầu.
   * Không có startKey thì quay về cách cũ (theo ngày trong năm).
   */
  function getDailyPrompt(date, ranking, antis, offset, startKey) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var len = DAILY_PROMPTS.length;
    var base;
    if (isDateKey(startKey)) {
      base = getCycleDay(startKey, d, len) - 1;
    } else {
      base = ((dayOfYear(d) - 1) % len + len) % len;
    }
    var shift = typeof offset === "number" ? Math.floor(offset) : 0;
    var idx = ((base + shift) % len + len) % len;
    var item = DAILY_PROMPTS[idx];
    var question = interpolate(item.question, ranking, antis);
    var focus = null;
    (Array.isArray(ranking) ? ranking.slice(0, 5) : []).some(function (v) {
      if (typeof v === "string" && v && question.indexOf(v) !== -1) {
        focus = v;
        return true;
      }
      return false;
    });
    return {
      index: idx,
      cycleDay: base + 1,
      totalCycle: len,
      category: item.category,
      question: question,
      hint: interpolate(item.hint, ranking, antis),
      focusValue: focus
    };
  }

  /**
   * Tính chuỗi ngày liên tiếp (streak) từ mảng nhật ký [{ dateKey: 'YYYY-MM-DD', ... }].
   */
  function computeStreak(logs, today) {
    var now = today instanceof Date ? today : new Date(today || Date.now());
    var map = {};
    if (Array.isArray(logs)) {
      logs.forEach(function (entry) {
        if (entry && typeof entry.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)) {
          map[entry.dateKey] = true;
        }
      });
    }
    var keys = Object.keys(map).sort();
    var todayKey = toDateKey(now);
    var doneToday = !!map[todayKey];

    // Tính currentStreak (bắt đầu từ hôm nay nếu đã làm, hoặc hôm qua nếu hôm nay chưa làm)
    var cur = 0;
    var cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (!doneToday) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (map[toDateKey(cursor)]) {
      cur += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    // Tính longestStreak
    var longest = 0;
    var run = 0;
    var prevTs = null;
    keys.forEach(function (k) {
      var parts = k.split("-");
      var ts = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      if (prevTs !== null && ts - prevTs === 86400000) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longest) longest = run;
      prevTs = ts;
    });

    // 14 ngày gần nhất (cũ -> mới)
    var last14 = [];
    for (var i = 13; i >= 0; i--) {
      var d14 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var k14 = toDateKey(d14);
      last14.push({
        dateKey: k14,
        dayNum: d14.getDate(),
        done: !!map[k14],
        isToday: k14 === todayKey
      });
    }

    return {
      currentStreak: cur,
      longestStreak: longest,
      totalDays: keys.length,
      doneToday: doneToday,
      last14Days: last14
    };
  }

  // UID cố định: tải lại file với giờ khác thì lịch thay sự kiện cũ, không thêm sự kiện thứ hai
  var DAILY_REMINDER_UID = "tgt-daily-reminder@timgiatri";

  function escapeIcsText(s) {
    return String(s || "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  /**
   * Tạo file lịch .ics nhắc trả lời Câu hỏi mỗi ngày (lặp hằng ngày RRULE:FREQ=DAILY).
   */
  function buildDailyReminderIcs(opts) {
    var o = opts && typeof opts === "object" ? opts : {};
    var hNum = Number(o.hour);
    var mNum = Number(o.minute);
    var hour = (o.hour === undefined || o.hour === null || o.hour === "" || isNaN(hNum)) ? 20 : Math.max(0, Math.min(23, Math.floor(hNum)));
    var minute = (o.minute === undefined || o.minute === null || o.minute === "" || isNaN(mNum)) ? 30 : Math.max(0, Math.min(59, Math.floor(mNum)));
    var start = o.startDate instanceof Date ? o.startDate : new Date();
    var topValues = Array.isArray(o.topValues) ? o.topValues.slice(0, 3) : [];
    var siteUrl = (typeof o.siteUrl === "string" && o.siteUrl.trim())
      ? o.siteUrl.replace(/\/+$/, "") + "/daily.html"
      : "https://duyphuc1413.github.io/tim-gia-tri/daily.html";

    function icsLocal(dt) {
      return dt.getFullYear() + pad2(dt.getMonth() + 1) + pad2(dt.getDate()) +
        "T" + pad2(dt.getHours()) + pad2(dt.getMinutes()) + "00";
    }
    var startAt = new Date(start.getFullYear(), start.getMonth(), start.getDate(), hour, minute, 0);
    // Cộng 10 phút bằng Date để tự sang ngày hôm sau khi đặt giờ muộn (23:51 trở đi)
    var endAt = new Date(startAt.getTime() + 10 * 60000);
    var dtStart = icsLocal(startAt);
    var dtEnd = icsLocal(endAt);

    var stamp =
      start.getUTCFullYear() +
      pad2(start.getUTCMonth() + 1) +
      pad2(start.getUTCDate()) +
      "T" +
      pad2(start.getUTCHours()) +
      pad2(start.getUTCMinutes()) +
      pad2(start.getUTCSeconds()) +
      "Z";
    // SEQUENCE tăng theo thời điểm tạo file: lịch hiểu đây là bản mới của cùng một sự kiện
    var sequence = Math.max(0, Math.floor(start.getTime() / 60000));

    var summary = topValues.length
      ? "Tìm Giá Trị · 1 phút soi chiếu (" + topValues.join(" · ") + ")"
      : "Tìm Giá Trị · Câu hỏi 1 phút mỗi ngày";

    var desc =
      "Dành 1 phút trả lời câu hỏi hôm nay, để khỏi quên điều mình coi trọng.\nMở: " + siteUrl;

    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//TimGiaTri//Daily Reflection//VI",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:" + DAILY_REMINDER_UID,
      "SEQUENCE:" + sequence,
      "DTSTAMP:" + stamp,
      "DTSTART:" + dtStart,
      "DTEND:" + dtEnd,
      "RRULE:FREQ=DAILY",
      "SUMMARY:" + escapeIcsText(summary),
      "DESCRIPTION:" + escapeIcsText(desc),
      "URL:" + siteUrl,
      "BEGIN:VALARM",
      "TRIGGER:PT0M",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + escapeIcsText(summary),
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
      ""
    ].join("\r\n");
  }

  function clampScore(n) {
    var x = Math.round(Number(n));
    if (!(x >= 1 && x <= 5)) return null;
    return x;
  }

  /** Nhật ký của hôm qua (so với today), hoặc null. */
  function getYesterdayEntry(logs, today) {
    var now = today instanceof Date ? today : new Date(today || Date.now());
    var yKey = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    if (!Array.isArray(logs)) return null;
    for (var i = 0; i < logs.length; i++) {
      var l = logs[i];
      if (l && l.dateKey === yKey && typeof l.answer === "string" && l.answer.trim()) return l;
    }
    return null;
  }

  /**
   * Tổng hợp điểm 1–5 theo từng giá trị trong Top 5 trong `days` ngày gần nhất (mặc định 30).
   * Một ngày được tính cho giá trị X nếu nhật ký ngày đó ghi focusValue = X,
   * hoặc (nhật ký cũ chưa có focusValue) câu hỏi có nhắc tới X.
   * Trả về { days: [dateKey cũ→mới], series: [{ value, points: [{ dateKey, dayIndex, score }], avg, count }], overall }.
   */
  function summarizeValueScores(logs, ranking, today, days) {
    var now = today instanceof Date ? today : new Date(today || Date.now());
    var n = typeof days === "number" && days > 0 ? Math.floor(days) : 30;
    var keys = [];
    var indexOf = {};
    for (var i = n - 1; i >= 0; i--) {
      var k = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
      indexOf[k] = keys.length;
      keys.push(k);
    }
    var top = (Array.isArray(ranking) ? ranking : [])
      .filter(function (v) { return typeof v === "string" && v.trim(); })
      .slice(0, 5);

    // Mỗi ngày lấy một bản ghi (bản xuất hiện trước trong mảng là bản mới nhất)
    var byDay = {};
    (Array.isArray(logs) ? logs : []).forEach(function (l) {
      if (!l || indexOf[l.dateKey] === undefined || byDay[l.dateKey]) return;
      var sc = clampScore(l.score);
      if (sc === null) return;
      byDay[l.dateKey] = {
        score: sc,
        focus: typeof l.focusValue === "string" && l.focusValue ? l.focusValue : null,
        question: String(l.question || "")
      };
    });

    function average(points) {
      var sum = 0;
      points.forEach(function (p) { sum += p.score; });
      return points.length ? Math.round((sum / points.length) * 10) / 10 : null;
    }

    var overallPts = [];
    keys.forEach(function (k) {
      if (byDay[k]) overallPts.push({ dateKey: k, dayIndex: indexOf[k], score: byDay[k].score });
    });

    var series = top.map(function (v) {
      var pts = [];
      keys.forEach(function (k) {
        var e = byDay[k];
        if (!e) return;
        var hit = e.focus ? e.focus === v : e.question.indexOf(v) !== -1;
        if (hit) pts.push({ dateKey: k, dayIndex: indexOf[k], score: e.score });
      });
      return { value: v, points: pts, avg: average(pts), count: pts.length };
    });

    return {
      days: keys,
      series: series,
      overall: { points: overallPts, avg: average(overallPts), count: overallPts.length }
    };
  }

  return {
    DAILY_PROMPTS: DAILY_PROMPTS,
    toDateKey: toDateKey,
    parseTimeValue: parseTimeValue,
    resolveStartKey: resolveStartKey,
    getCycleDay: getCycleDay,
    getYesterdayEntry: getYesterdayEntry,
    summarizeValueScores: summarizeValueScores,
    getDailyPrompt: getDailyPrompt,
    computeStreak: computeStreak,
    buildDailyReminderIcs: buildDailyReminderIcs
  };
});
