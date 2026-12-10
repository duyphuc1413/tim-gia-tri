"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../assets/js/data.js");

describe("TimGiaTriCore data integrity", () => {
  it("contains 48 unique core values and 18 unique anti-values", () => {
    assert.equal(Core.VALUES.length, 48);
    assert.equal(Core.uniqueStrings(Core.VALUES).length, 48);
    assert.equal(Core.ANTIS.length, 18);
    assert.equal(Core.uniqueStrings(Core.ANTIS).length, 18);
  });

  it("contains 5 verification questions, 6 experience prompts, and 8 wizard steps", () => {
    assert.equal(Core.VERIFY_QUESTIONS.length, 5);
    assert.equal(Core.EXPERIENCE_FIELDS.length, 6);
    assert.equal(Core.STEP_NAMES.length, 8);
  });
});

describe("normalizeText & cleanLabel", () => {
  it("normalizes Vietnamese accents and đ/Đ for accent-insensitive search", () => {
    assert.equal(Core.normalizeText("Tự do"), "tu do");
    assert.equal(Core.normalizeText("Độc lập"), "doc lap");
    assert.equal(Core.normalizeText("  Sức   khỏe  "), "suc khoe");
    assert.equal(Core.normalizeText("Gia đình"), Core.normalizeText("gia dinh"));
  });

  it("cleans, capitalizes, and truncates custom labels safely", () => {
    assert.equal(Core.cleanLabel("   sự   tử   tế  "), "Sự tử tế");
    assert.equal(Core.cleanLabel("   "), "");
    assert.equal(Core.cleanLabel("a".repeat(60)).length, Core.LIMITS.maxCustomLength);
  });
});

describe("buildShuffledPairs & computeRanking", () => {
  it("builds all unique unordered pairs with no self-pairs or duplicates", () => {
    const vals = ["A", "B", "C", "D", "E"];
    const pairs = Core.buildShuffledPairs(vals, () => 0.3);
    assert.equal(pairs.length, 10); // C(5,2) = 10
    const seen = new Set();
    for (const [x, y] of pairs) {
      assert.notEqual(x, y);
      const key = [x, y].sort().join("|");
      assert.equal(seen.has(key), false, "Duplicate pair found: " + key);
      seen.add(key);
    }
  });

  it("ranks by win count and uses direct head-to-head winner as tiebreaker", () => {
    const vals = ["Gia đình", "Tự do", "Sức khỏe", "Chính trực"];
    // Suppose Tự do and Gia đình both have 2 wins, and Tự do beat Gia đình directly
    const scores = { "Gia đình": 2, "Tự do": 2, "Sức khỏe": 1, "Chính trực": 1 };
    const history = [
      { pair: ["Gia đình", "Tự do"], winner: "Tự do" },
      { pair: ["Sức khỏe", "Chính trực"], winner: "Chính trực" }
    ];
    const ranking = Core.computeRanking(vals, scores, history);
    assert.deepEqual(ranking, ["Tự do", "Gia đình", "Chính trực", "Sức khỏe"]);
  });

  it("produces order-independent value signatures", () => {
    assert.equal(
      Core.valuesSignature(["Tự do", "Gia đình", "Sức khỏe"]),
      Core.valuesSignature(["Sức khỏe", "Tự do", "Gia đình"])
    );
    assert.notEqual(
      Core.valuesSignature(["Tự do", "Gia đình"]),
      Core.valuesSignature(["Tự do", "Sức khỏe"])
    );
  });
});

describe("sanitizeSavedState", () => {
  it("migrates v1 saved payloads cleanly and strips invalid fields", () => {
    const v1 = {
      version: 1,
      savedAt: "2026-10-01T10:00:00.000Z",
      step: 5,
      exps: { "exp-happy": "Đà Lạt cùng gia đình", "unknown-id": "ignored" },
      selected: ["Tự do", "Tự do", "", 123, "Gia đình", "Sức khỏe", "Tử tế riêng"],
      customValues: ["Tử tế riêng", "Tự do"],
      classify: { "Tự do": "song", "Gia đình": "invalid-class", "Sức khỏe": "khat-vong" },
      antis: ["Giả dối", "Giả dối"],
      pairs: [["Tự do", "Gia đình"], ["bad"]],
      pairIdx: 1,
      scores: { "Tự do": 1, "Gia đình": -5 },
      ranking: ["Tự do"],
      verify: { 0: true, 99: true, 1: "not-bool" },
      definitions: { "Tự do": { def: "Làm chủ thời gian", act: "Chặn 2h sáng" } }
    };

    const clean = Core.sanitizeSavedState(v1);
    assert.ok(clean);
    assert.equal(clean.version, 2);
    assert.equal(clean.step, 5);
    assert.equal(clean.maxStepReached, 5);
    assert.deepEqual(clean.exps, { "exp-happy": "Đà Lạt cùng gia đình" });
    assert.deepEqual(clean.selected, ["Tự do", "Gia đình", "Sức khỏe", "Tử tế riêng"]);
    assert.deepEqual(clean.customValues, ["Tử tế riêng"]);
    assert.deepEqual(clean.classify, { "Tự do": "song", "Sức khỏe": "khat-vong" });
    assert.deepEqual(clean.antis, ["Giả dối"]);
    assert.deepEqual(clean.pairs, [["Tự do", "Gia đình"]]);
    assert.equal(clean.pairIdx, 1);
    assert.deepEqual(clean.scores, { "Tự do": 1 });
    assert.deepEqual(clean.verify, { 0: true });
    assert.deepEqual(clean.definitions["Tự do"], { def: "Làm chủ thời gian", act: "Chặn 2h sáng" });
  });

  it("rejects corrupted or unsupported versions", () => {
    assert.equal(Core.sanitizeSavedState(null), null);
    assert.equal(Core.sanitizeSavedState({ version: 99, selected: [] }), null);
    assert.equal(Core.sanitizeSavedState({ version: 2, selected: "not-array" }), null);
  });
});

describe("buildSummaryText", () => {
  it("formats dated summary with rankings, definitions, actions, antis, and experiences", () => {
    const out = Core.buildSummaryText({
      ranking: ["Gia đình", "Tự do"],
      definitions: {
        "Gia đình": { def: "Có mặt trọn vẹn mỗi tối", act: "Không cầm điện thoại trong bữa cơm" }
      },
      aspirational: ["Sáng tạo"],
      antis: ["Giả dối"],
      experiences: [{ label: "Khoảnh khắc hạnh phúc", text: "Nấu ăn ở Đà Lạt" }],
      dateStr: "21/11/2026"
    });
    assert.match(out, /Ngày lập: 21\/11\/2026/);
    assert.match(out, /1\. GIA ĐÌNH/);
    assert.match(out, /Có mặt trọn vẹn mỗi tối/);
    assert.match(out, /Không cầm điện thoại trong bữa cơm/);
    assert.match(out, /GIÁ TRỊ KHÁT VỌNG/);
    assert.match(out, /Sáng tạo/);
    assert.match(out, /Giả dối/);
    assert.match(out, /Nấu ăn ở Đà Lạt/);
  });
});

describe("ANTI_MAP & readAntis", () => {
  it("maps every anti-value to values that exist in the value bank", () => {
    Core.ANTIS.forEach((a) => {
      assert.ok(Array.isArray(Core.ANTI_MAP[a]) && Core.ANTI_MAP[a].length, "missing map for " + a);
      Core.ANTI_MAP[a].forEach((v) => assert.ok(Core.VALUES.includes(v), v + " not in VALUES"));
    });
  });

  it("marks matches with lived values and suggests missed values only for unmatched antis", () => {
    const r = Core.readAntis(["Bị kiểm soát", "Nhàm chán", "Tự đặt"], ["Tự do"]);
    assert.equal(r.rows.length, 2);
    assert.deepEqual(r.rows[0].hit, ["Tự do"]);
    assert.deepEqual(r.missed, ["Phiêu lưu", "Khám phá", "Tò mò", "Sáng tạo"]);
  });
});

describe("findMentionedValues", () => {
  it("finds whole words written in Step 1 without partial matches", () => {
    const found = Core.findMentionedValues(["Tôi quý tự do, và gia đình."], Core.VALUES);
    assert.deepEqual(found, ["Tự do", "Gia đình"]);
    assert.deepEqual(Core.findMentionedValues(["tintin"], ["Tin cậy"]), []);
  });
});

describe("history: compareRankings, sanitizeHistory, upsertHistory", () => {
  it("reports kept (with movement), added and dropped values", () => {
    const d = Core.compareRankings(["A", "B", "C"], ["B", "A", "D"]);
    assert.deepEqual(d.kept, [{ value: "B", delta: 1 }, { value: "A", delta: -1 }]);
    assert.deepEqual(d.added, ["D"]);
    assert.deepEqual(d.dropped, ["C"]);
  });

  it("drops invalid entries, dedupes by id, sorts by date and caps length", () => {
    const raw = [
      { id: "b", date: "2026-02-01T00:00:00Z", ranking: ["X"] },
      { id: "a", date: "2025-01-01T00:00:00Z", ranking: ["Y"] },
      { id: "a", date: "2025-05-01T00:00:00Z", ranking: ["Z"] },
      { id: "c", date: "not a date", ranking: ["X"] },
      { id: "d", date: "2026-03-01T00:00:00Z", ranking: [] },
      null
    ];
    const h = Core.sanitizeHistory(raw);
    assert.deepEqual(h.map((x) => x.id), ["a", "b"]);
    const many = Array.from({ length: 15 }, (_, i) => ({ id: "j" + i, date: new Date(2026, 0, i + 1).toISOString(), ranking: ["A"] }));
    assert.equal(Core.sanitizeHistory(many).length, 10);
  });

  it("replaces the entry of the same journey instead of duplicating it", () => {
    let h = Core.upsertHistory([], { id: "j1", date: "2026-01-01T00:00:00Z", ranking: ["A"], antis: [] });
    h = Core.upsertHistory(h, { id: "j1", date: "2026-01-02T00:00:00Z", ranking: ["B"], antis: [] });
    assert.equal(h.length, 1);
    assert.deepEqual(h[0].ranking, ["B"]);
  });
});

describe("buildIcs", () => {
  const ics = Core.buildIcs({ ranking: ["Tự do", "A;b,c"], uid: "abc123", now: new Date(2026, 10, 24, 9, 0, 0) });
  const lines = ics.split("\r\n");

  it("contains 3 events with local 20:00 start times and a monthly rule", () => {
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 3);
    assert.ok(lines.includes("DTSTART:20261125T200000"));
    assert.ok(lines.includes("DTSTART:20261224T200000"));
    assert.ok(lines.includes("DTSTART:20271124T200000"));
    assert.ok(lines.includes("RRULE:FREQ=MONTHLY;COUNT=12"));
  });

  it("folds lines at 75 UTF-8 bytes and escapes special characters", () => {
    const enc = new TextEncoder();
    lines.forEach((l) => assert.ok(enc.encode(l).length <= 75, l));
    assert.ok(ics.replace(/\r\n /g, "").includes("A\\;b\\,c"));
  });
});

describe("conflictQuestions & summary", () => {
  it("personalises conflict questions and adds them plus missed values to the summary", () => {
    assert.deepEqual(Core.conflictQuestions(["A"]), []);
    const q = Core.conflictQuestions(["A", "B", "C"]);
    assert.equal(q.length, 3);
    assert.ok(q[2].includes("“C”") && q[2].includes("“A”"));
    const text = Core.buildSummaryText({ ranking: ["A", "B"], missed: ["Tò mò"], dateStr: "01/01/2026" });
    assert.ok(text.includes("CÓ THỂ ĐÃ BỎ SÓT"));
    assert.ok(text.includes("BA CÂU TỰ SOI XUNG ĐỘT"));
  });

  it("keeps a valid journeyId and rejects a malformed one when restoring", () => {
    assert.equal(Core.sanitizeSavedState({ version: 2, selected: [], journeyId: "abc123def" }).journeyId, "abc123def");
    assert.equal(Core.sanitizeSavedState({ version: 2, selected: [], journeyId: "<script>" }).journeyId, "");
  });
});

describe("buildIcs: tháng ngắn không làm nhảy lịch", () => {
  const monthly = (ics) => {
    const lines = ics.split("\r\n");
    const i = lines.findIndex((l) => l.startsWith("RRULE:"));
    return { start: lines[i - 2], rule: lines[i] };
  };

  it("làm bài 31/01 thì nhắc tháng đầu là cuối tháng 2, lặp vào ngày cuối tháng", () => {
    const ics = Core.buildIcs({ ranking: ["A"], uid: "x1", now: new Date(2027, 0, 31, 9) });
    const m = monthly(ics);
    assert.equal(m.start, "DTSTART:20270228T200000");
    assert.equal(m.rule, "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=12");
    assert.ok(ics.split("\r\n").includes("DTSTART:20280131T200000"));
  });

  it("làm bài 30/03 thì nhắc vào 30/04 (ngày cuối tháng 4)", () => {
    const m = monthly(Core.buildIcs({ ranking: ["A"], uid: "x2", now: new Date(2027, 2, 30, 9) }));
    assert.equal(m.start, "DTSTART:20270430T200000");
    assert.match(m.rule, /BYMONTHDAY=-1/);
  });

  it("làm bài 29/02 năm nhuận thì nhắc năm sau vào 28/02, không phải 01/03", () => {
    const ics = Core.buildIcs({ ranking: ["A"], uid: "x3", now: new Date(2028, 1, 29, 9) });
    assert.ok(ics.split("\r\n").includes("DTSTART:20290228T200000"));
    assert.equal(monthly(ics).start, "DTSTART:20280331T200000");
  });

  it("ngày 1–28 giữ luật hằng tháng bình thường", () => {
    const m = monthly(Core.buildIcs({ ranking: ["A"], uid: "x4", now: new Date(2027, 0, 28, 9) }));
    assert.equal(m.start, "DTSTART:20270228T200000");
    assert.equal(m.rule, "RRULE:FREQ=MONTHLY;COUNT=12");
  });

  it("addMonthsClamped kẹp về cuối tháng", () => {
    const d = Core.addMonthsClamped(new Date(2027, 4, 31), 1, 20);
    assert.equal(d.getMonth(), 5);
    assert.equal(d.getDate(), 30);
    assert.equal(d.getHours(), 20);
  });
});

describe("sanitizeSavedState: savedAt, rev, cycleAsked", () => {
  it("giữ savedAt hợp lệ và rev, bỏ giá trị hỏng, bản cũ không có rev vẫn đọc được", () => {
    const ok = Core.sanitizeSavedState({ version: 2, selected: [], savedAt: "2026-12-01T10:00:00.000Z", rev: 7.6, cycleAsked: ["a\u001fb", 3] });
    assert.equal(ok.savedAt, "2026-12-01T10:00:00.000Z");
    assert.equal(ok.rev, 7);
    assert.deepEqual(ok.cycleAsked, ["a\u001fb"]);
    const bad = Core.sanitizeSavedState({ version: 2, selected: [], savedAt: "hôm qua", rev: -2 });
    assert.equal(bad.savedAt, null);
    assert.equal(bad.rev, 0);
    const old = Core.sanitizeSavedState({ version: 1, selected: ["Tự do"] });
    assert.equal(old.rev, 0);
    assert.deepEqual(old.cycleAsked, []);
  });
});

describe("reviewNudge: nhắc soi lại trong trang", () => {
  const done = new Date("2026-01-01T12:00:00Z");
  const hist = [{ id: "j1", date: done.toISOString(), ranking: ["A", "B", "C", "D", "E", "F"], antis: [] }];
  const after = (days) => new Date(done.getTime() + days * 86400000);

  it("chưa đủ 24 giờ thì không nhắc, không có lịch sử thì không nhắc", () => {
    assert.equal(Core.reviewNudge(hist, null, after(0.9)), null);
    assert.equal(Core.reviewNudge([], null, after(40)), null);
  });

  it("đủ 24 giờ hiện mốc 1 kèm top 5", () => {
    const n = Core.reviewNudge(hist, null, after(1));
    assert.equal(n.tier, 1);
    assert.equal(n.days, 1);
    assert.deepEqual(n.top, ["A", "B", "C", "D", "E"]);
  });

  it("đã ẩn mốc 1 thì chờ tới 30 ngày, rồi 365 ngày", () => {
    assert.equal(Core.reviewNudge(hist, { id: "j1", tier: 1 }, after(10)), null);
    const n30 = Core.reviewNudge(hist, { id: "j1", tier: 1 }, after(31));
    assert.equal(n30.tier, 2);
    assert.equal(n30.days, 31);
    assert.equal(Core.reviewNudge(hist, { id: "j1", tier: 2 }, after(200)), null);
    assert.equal(Core.reviewNudge(hist, { id: "j1", tier: 2 }, after(400)).tier, 3);
    assert.equal(Core.reviewNudge(hist, { id: "j1", tier: 3 }, after(900)), null);
  });

  it("lần làm mới hơn thì mốc đã ẩn của lần cũ không còn tác dụng", () => {
    assert.equal(Core.reviewNudge(hist, { id: "cu", tier: 3 }, after(2)).tier, 1);
  });
});

describe("findPreferenceCycle & applyHeadToHead", () => {
  const h = (a, b, w) => ({ pair: [a, b], winner: w });

  it("không có vòng lặp thì trả về null", () => {
    const hist = [h("A", "B", "A"), h("B", "C", "B"), h("A", "C", "A")];
    assert.equal(Core.findPreferenceCycle(["A", "B", "C"], hist), null);
  });

  it("phát hiện A>B, B>C, C>A và chọn cặp đang ngược thứ hạng", () => {
    const hist = [h("A", "B", "A"), h("B", "C", "B"), h("C", "A", "C"), h("A", "D", "A"), h("B", "D", "B"), h("C", "D", "C")];
    const r = Core.findPreferenceCycle(["A", "B", "C", "D"], hist);
    assert.ok(r);
    assert.deepEqual(r.cycle, ["A", "B", "C"]);
    assert.deepEqual(r.pair, ["A", "C"]);
    assert.equal(r.key, Core.pairKey("C", "A"));
    assert.equal(Core.findPreferenceCycle(["A", "B", "C", "D"], hist, [r.key]), null);
    // Giữ nguyên lựa chọn cũ rồi xếp lại: vòng vẫn còn nhưng không hỏi lại lần nữa
    assert.equal(Core.findPreferenceCycle(["C", "A", "B", "D"], hist, [r.key]), null);
  });

  it("vòng lặp chiều ngược thì ưu tiên cặp sát nhau ở hạng cao hơn", () => {
    const hist = [h("A", "B", "B"), h("B", "C", "C"), h("A", "C", "A")];
    const r = Core.findPreferenceCycle(["A", "B", "C"], hist);
    assert.deepEqual(r.pair, ["A", "B"]);
  });

  it("applyHeadToHead đưa người thắng lên ngay trên người thua", () => {
    assert.deepEqual(Core.applyHeadToHead(["A", "B", "C", "D"], "C", "A"), ["C", "A", "B", "D"]);
    assert.deepEqual(Core.applyHeadToHead(["A", "B", "C"], "A", "C"), ["A", "B", "C"]);
    assert.deepEqual(Core.applyHeadToHead(["A", "B"], "X", "A"), ["A", "B"]);
  });
});

describe("index.html: FAQ JSON-LD khớp nguyên văn phần hiển thị", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const plain = (x) => x.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

  it("mỗi câu hỏi hiển thị có đúng câu trả lời trong JSON-LD và ngược lại", () => {
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld["@graph"].find((g) => g["@type"] === "FAQPage").mainEntity;
    const block = html.match(/<div class="faq">([\s\S]*?)<\/section>/)[1];
    const visible = [...block.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/g)]
      .map((m) => ({ q: plain(m[1]), a: plain(m[2]) }));
    assert.equal(faq.length, visible.length);
    faq.forEach((item, i) => {
      assert.equal(item.name, visible[i].q);
      assert.equal(item.acceptedAnswer.text, visible[i].a);
    });
  });

  it("trang chủ chỉ nạp sẵn 4 script, supabase để pro-loader nạp sau", () => {
    const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(scripts, ["assets/js/data.js", "assets/js/app.js", "assets/js/native-reminders.js", "assets/js/pro-loader.js"]);
    assert.ok(!/supabase-js/.test(html));
  });
});
