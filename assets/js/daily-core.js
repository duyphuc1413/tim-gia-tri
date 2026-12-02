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
   */
  function getDailyPrompt(date, ranking, antis, offset) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var doy = dayOfYear(d);
    var shift = typeof offset === "number" ? Math.floor(offset) : 0;
    var len = DAILY_PROMPTS.length;
    var idx = ((doy - 1 + shift) % len + len) % len;
    var item = DAILY_PROMPTS[idx];
    return {
      index: idx,
      cycleDay: idx + 1,
      totalCycle: len,
      category: item.category,
      question: interpolate(item.question, ranking, antis),
      hint: interpolate(item.hint, ranking, antis)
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
    var hour = Math.max(0, Math.min(23, Math.floor(Number(o.hour !== undefined ? o.hour : 20))));
    var minute = Math.max(0, Math.min(59, Math.floor(Number(o.minute !== undefined ? o.minute : 30))));
    var start = o.startDate instanceof Date ? o.startDate : new Date();
    var topValues = Array.isArray(o.topValues) ? o.topValues.slice(0, 3) : [];
    var siteUrl = (typeof o.siteUrl === "string" && o.siteUrl.trim())
      ? o.siteUrl.replace(/\/+$/, "") + "/daily.html"
      : "https://duyphuc1413.github.io/tim-gia-tri/daily.html";

    var dtStart =
      start.getFullYear() +
      pad2(start.getMonth() + 1) +
      pad2(start.getDate()) +
      "T" +
      pad2(hour) +
      pad2(minute) +
      "00";

    var endMinTotal = hour * 60 + minute + 10;
    var endH = Math.floor(endMinTotal / 60) % 24;
    var endM = endMinTotal % 60;
    var dtEnd =
      start.getFullYear() +
      pad2(start.getMonth() + 1) +
      pad2(start.getDate()) +
      "T" +
      pad2(endH) +
      pad2(endM) +
      "00";

    var stamp =
      start.getUTCFullYear() +
      pad2(start.getUTCMonth() + 1) +
      pad2(start.getUTCDate()) +
      "T" +
      pad2(start.getUTCHours()) +
      pad2(start.getUTCMinutes()) +
      pad2(start.getUTCSeconds()) +
      "Z";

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
      "BEGIN:VEVENT",
      "UID:tgt-daily-" + dtStart + "@timgiatri",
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

  return {
    DAILY_PROMPTS: DAILY_PROMPTS,
    toDateKey: toDateKey,
    getDailyPrompt: getDailyPrompt,
    computeStreak: computeStreak,
    buildDailyReminderIcs: buildDailyReminderIcs
  };
});
