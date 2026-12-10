"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const Daily = require("../assets/js/daily-core.js");

describe("TimGiaTriDaily: 30-day prompts, streak & daily .ics reminder", () => {
  it("contains 30 daily prompts and personalizes placeholders with Top 5 and antis", () => {
    assert.equal(Daily.DAILY_PROMPTS.length, 30);
    const p = Daily.getDailyPrompt(
      new Date("2026-01-01T10:00:00"),
      ["Tự do", "Gia đình", "Chính trực"],
      ["Giả dối"]
    );
    assert.equal(p.cycleDay, 1);
    assert.equal(p.totalCycle, 30);
    assert.ok(p.question.includes("Tự do"));
    assert.ok(!p.question.includes("{top1}"));
  });

  it("computes current streak, longest streak, and 14-day history accurately", () => {
    const today = new Date("2026-11-24T20:00:00");
    const logs = [
      { dateKey: "2026-11-24" },
      { dateKey: "2026-11-23" },
      { dateKey: "2026-11-22" },
      { dateKey: "2026-11-15" },
      { dateKey: "2026-11-14" },
      { dateKey: "2026-11-13" },
      { dateKey: "2026-11-12" }
    ];
    const st = Daily.computeStreak(logs, today);
    assert.equal(st.doneToday, true);
    assert.equal(st.currentStreak, 3);
    assert.equal(st.longestStreak, 4);
    assert.equal(st.totalDays, 7);
    assert.equal(st.last14Days.length, 14);
    assert.equal(st.last14Days[13].isToday, true);
    assert.equal(st.last14Days[13].done, true);
  });

  it("generates a valid daily recurring RFC 5545 .ics calendar reminder", () => {
    const ics = Daily.buildDailyReminderIcs({
      hour: 20,
      minute: 30,
      topValues: ["Tự do", "Gia đình"],
      siteUrl: "https://duyphuc1413.github.io/tim-gia-tri",
      startDate: new Date("2026-11-24T10:00:00Z")
    });
    assert.ok(ics.includes("BEGIN:VCALENDAR"));
    assert.ok(ics.includes("RRULE:FREQ=DAILY"));
    assert.ok(ics.includes("T203000"));
    assert.ok(ics.includes("daily.html"));
    assert.ok(ics.includes("Tự do"));
  });

  it("parses HH:MM reminder times without shifting :00 minutes or the 00 hour", () => {
    assert.deepEqual(
      [Daily.parseTimeValue("08:00").hour, Daily.parseTimeValue("08:00").minute],
      [8, 0]
    );
    const midnight = Daily.parseTimeValue("00:15");
    assert.equal(midnight.hour, 0);
    assert.equal(midnight.minute, 15);
    assert.equal(midnight.valid, true);
    assert.equal(Daily.parseTimeValue("00:00").text, "00:00");
    assert.equal(Daily.parseTimeValue("7:05").text, "07:05");
    assert.equal(Daily.parseTimeValue("21:45:00").text, "21:45");
    const bad = Daily.parseTimeValue("25:99");
    assert.equal(bad.valid, false);
    assert.equal(bad.text, "20:30");
    assert.equal(Daily.parseTimeValue("").valid, false);
    assert.equal(Daily.parseTimeValue(null).text, "20:30");
  });

  it("builds the .ics with DTEND rolling to the next day and a stable UID", () => {
    const start = new Date(2026, 11, 31, 9, 0, 0);
    const late = Daily.buildDailyReminderIcs({ hour: 23, minute: 55, startDate: start });
    assert.ok(late.includes("DTSTART:20261231T235500"));
    assert.ok(late.includes("DTEND:20270101T000500"), late);

    const midnight = Daily.buildDailyReminderIcs({ hour: 0, minute: 0, startDate: start });
    assert.ok(midnight.includes("DTSTART:20261231T000000"));
    assert.ok(midnight.includes("DTEND:20261231T001000"));

    const uid = (ics) => ics.split("\r\n").find((l) => l.startsWith("UID:"));
    const a = Daily.buildDailyReminderIcs({ hour: 7, minute: 30, startDate: start });
    const b = Daily.buildDailyReminderIcs({ hour: 21, minute: 0, startDate: new Date(2027, 0, 5, 9) });
    assert.equal(uid(a), uid(b));
    const seq = (ics) => Number(ics.split("\r\n").find((l) => l.startsWith("SEQUENCE:")).slice(9));
    assert.ok(seq(b) > seq(a));
  });

  it("counts «Ngày X/30» from the user's own start day, not the day of year", () => {
    const today = new Date(2026, 11, 10, 9);
    assert.equal(Daily.resolveStartKey("", [], today), "2026-12-10");
    assert.equal(Daily.resolveStartKey("2026-12-08", [{ dateKey: "2026-12-01" }], today), "2026-12-01");
    assert.equal(Daily.resolveStartKey("rác", [{ dateKey: "2026-12-09" }], today), "2026-12-09");

    assert.equal(Daily.getCycleDay("2026-12-10", today), 1);
    assert.equal(Daily.getCycleDay("2026-12-01", today), 10);
    assert.equal(Daily.getCycleDay("2026-11-10", today), 1); // 30 ngày sau quay vòng
    assert.equal(Daily.getCycleDay("2026-11-11", today), 30);

    const p = Daily.getDailyPrompt(today, ["Tự do"], [], 0, "2026-12-10");
    assert.equal(p.cycleDay, 1);
    assert.equal(p.index, 0);
    const shifted = Daily.getDailyPrompt(today, ["Tự do"], [], 2, "2026-12-10");
    assert.equal(shifted.cycleDay, 1, "đổi câu hỏi không làm đổi số ngày");
    assert.equal(shifted.index, 2);
    assert.equal(p.focusValue, "Tự do");
  });

  it("finds yesterday's answer and summarizes 1–5 scores per Top 5 value over 30 days", () => {
    const today = new Date(2026, 11, 10, 20);
    const ranking = ["Tự do", "Gia đình", "Chính trực"];
    const logs = [
      { dateKey: "2026-12-10", answer: "nay", score: 5, focusValue: "Tự do" },
      { dateKey: "2026-12-09", answer: "hôm qua", score: 3, focusValue: "Gia đình" },
      { dateKey: "2026-12-08", answer: "x", score: 4, question: "Giữ «Tự do» thế nào?" },
      { dateKey: "2026-12-07", answer: "x", score: 2, focusValue: null, question: "Câu chung" },
      { dateKey: "2026-10-01", answer: "cũ quá", score: 1, focusValue: "Tự do" },
      { dateKey: "2026-12-06", answer: "x", score: 9, focusValue: "Tự do" }
    ];
    assert.equal(Daily.getYesterdayEntry(logs, today).answer, "hôm qua");
    assert.equal(Daily.getYesterdayEntry([], today), null);

    const sum = Daily.summarizeValueScores(logs, ranking, today, 30);
    assert.equal(sum.days.length, 30);
    assert.equal(sum.days[29], "2026-12-10");
    assert.equal(sum.series.length, 3);
    const tuDo = sum.series[0];
    assert.equal(tuDo.value, "Tự do");
    assert.deepEqual(tuDo.points.map((p) => p.score), [4, 5]);
    assert.equal(tuDo.avg, 4.5);
    assert.equal(tuDo.points[1].dayIndex, 29);
    assert.equal(sum.series[1].avg, 3);
    assert.equal(sum.series[2].count, 0);
    assert.equal(sum.series[2].avg, null);
    assert.equal(sum.overall.count, 4); // bỏ ngày ngoài 30 ngày và điểm không hợp lệ
  });
});
