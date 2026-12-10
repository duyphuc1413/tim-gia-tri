"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

async function loadShared(file) {
  const full = path.resolve(__dirname, "..", "supabase", "functions", "_shared", file);
  return import(pathToFileURL(full).href);
}

function fakeReq(origin) {
  return { headers: { get: (k) => (k.toLowerCase() === "origin" ? origin : null) } };
}

describe("CORS (_shared/cors.js)", () => {
  const SITE = "https://duyphuc1413.github.io/tim-gia-tri";

  it("echoes the configured site origin only", async () => {
    const { getCorsHeaders } = await loadShared("cors.js");
    const ok = getCorsHeaders(fakeReq("https://duyphuc1413.github.io"), SITE, { allowLocalhost: false });
    assert.equal(ok["Access-Control-Allow-Origin"], "https://duyphuc1413.github.io");
    const evil = getCorsHeaders(fakeReq("https://evil.example"), SITE, { allowLocalhost: false });
    assert.equal(evil["Access-Control-Allow-Origin"], "https://duyphuc1413.github.io");
  });

  it("never returns '*' when SITE_URL is missing", async () => {
    const { getCorsHeaders } = await loadShared("cors.js");
    const h = getCorsHeaders(fakeReq("https://evil.example"), "", { allowLocalhost: false });
    assert.equal("Access-Control-Allow-Origin" in h, false);
    const h2 = getCorsHeaders(fakeReq(""), "");
    assert.notEqual(h2["Access-Control-Allow-Origin"], "*");
  });

  it("allows localhost only when explicitly enabled", async () => {
    const { getCorsHeaders } = await loadShared("cors.js");
    const off = getCorsHeaders(fakeReq("http://localhost:8080"), SITE, { allowLocalhost: false });
    assert.equal(off["Access-Control-Allow-Origin"], "https://duyphuc1413.github.io");
    const on = getCorsHeaders(fakeReq("http://localhost:8080"), SITE, { allowLocalhost: true });
    assert.equal(on["Access-Control-Allow-Origin"], "http://localhost:8080");
    // Không có Deno env trong Node -> mặc định tắt
    const dflt = getCorsHeaders(fakeReq("http://127.0.0.1:5500"), SITE);
    assert.equal(dflt["Access-Control-Allow-Origin"], "https://duyphuc1413.github.io");
  });
});

describe("HTML escaping & AI input limits (_shared/sanitize.js)", () => {
  it("escapes HTML special characters", async () => {
    const { escapeHtml } = await loadShared("sanitize.js");
    assert.equal(
      escapeHtml(`<a href="x">Tom & 'Jerry'</a>`),
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;"
    );
    assert.equal(escapeHtml(null), "");
  });

  it("clips every analysis field and drops wrong types", async () => {
    const { sanitizeAnalysisPayload, AI_LIMITS } = await loadShared("sanitize.js");
    const long = "x".repeat(5000);
    const ranking = Array.from({ length: 40 }, (_, i) => `Giá trị ${i} ${long}`);
    const definitions = {};
    for (const r of ranking) definitions[r.slice(0, 40)] = { def: long, act: long };
    const clean = sanitizeAnalysisPayload({
      ranking: [...ranking, 123, null],
      antis: ranking,
      definitions,
      experiences: Array.from({ length: 20 }, () => ({ label: long, text: long }))
    });
    assert.equal(clean.ranking.length, AI_LIMITS.maxListItems);
    assert.ok(clean.ranking.every((v) => typeof v === "string" && v.length <= 40));
    assert.equal(clean.antis.length, AI_LIMITS.maxListItems);
    for (const d of Object.values(clean.definitions)) {
      assert.ok(d.def.length <= 300 && d.act.length <= 300);
    }
    assert.equal(clean.experiences.length, AI_LIMITS.maxExperiences);
    assert.ok(clean.experiences.every((e) => e.label.length <= 60 && e.text.length <= 350));

    const junk = sanitizeAnalysisPayload("not an object");
    assert.deepEqual(junk.ranking, []);
  });

  it("keeps the prompt under the global character budget", async () => {
    const { sanitizeAnalysisPayload, buildAnalysisPrompt, AI_LIMITS } = await loadShared("sanitize.js");
    const long = "ẩ".repeat(5000);
    const ranking = Array.from({ length: 15 }, (_, i) => `${i}${long}`);
    const definitions = {};
    for (const r of ranking) definitions[r.slice(0, 40)] = { def: long, act: long };
    const clean = sanitizeAnalysisPayload({
      ranking,
      antis: ranking,
      definitions,
      experiences: Array.from({ length: 10 }, () => ({ label: long, text: long }))
    });
    const prompt = buildAnalysisPrompt(clean);
    assert.ok(prompt.length <= AI_LIMITS.maxPromptChars, `prompt length ${prompt.length}`);
    assert.ok(prompt.includes('"sections"'), "schema instructions must survive clipping");
  });

  it("uses 3 AI runs per day for trial and 15 for paid accounts", async () => {
    const { aiDailyLimit } = await loadShared("sanitize.js");
    assert.equal(aiDailyLimit(false), 3);
    assert.equal(aiDailyLimit(true), 15);
  });
});

describe("PayOS webhook matching (_shared/payos.js)", () => {
  it("requires the exact finite amount and matching payment link", async () => {
    const { checkPaidWebhookMatch } = await loadShared("payos.js");
    const order = { amount: 99000, payment_link_id: "abc" };
    assert.deepEqual(checkPaidWebhookMatch(order, { amount: 99000, paymentLinkId: "abc" }), { ok: true });
    assert.equal(checkPaidWebhookMatch(order, { amount: 98999, paymentLinkId: "abc" }).reason, "amount_mismatch");
    assert.equal(checkPaidWebhookMatch(order, { amount: 100000, paymentLinkId: "abc" }).reason, "amount_mismatch");
    assert.equal(checkPaidWebhookMatch(order, { amount: "abc", paymentLinkId: "abc" }).reason, "amount_mismatch");
    assert.equal(checkPaidWebhookMatch(order, { amount: Infinity, paymentLinkId: "abc" }).reason, "amount_mismatch");
    assert.equal(checkPaidWebhookMatch(order, { amount: 99000, paymentLinkId: "zzz" }).reason, "payment_link_mismatch");
    assert.equal(checkPaidWebhookMatch(order, { amount: 99000 }).reason, "payment_link_mismatch");
    // Đơn cũ chưa lưu payment_link_id: chỉ đối chiếu số tiền
    assert.deepEqual(checkPaidWebhookMatch({ amount: 790000, payment_link_id: null }, { amount: 790000 }), { ok: true });
  });

  it("generates orderCode suffix from crypto randomness", async () => {
    const { generateOrderCode, secureRandomFraction } = await loadShared("payos.js");
    for (let i = 0; i < 50; i++) {
      const r = secureRandomFraction();
      assert.ok(r >= 0 && r < 1);
    }
    const code = generateOrderCode(1795000000000);
    assert.equal(Number.isSafeInteger(code), true);
    assert.equal(Math.floor(code / 1000), 1795000000000);
  });
});

describe("Supabase SQL bundle", () => {
  it("ALL_IN_ONE.sql is the concatenation of all migrations", async () => {
    const mod = await import(
      pathToFileURL(path.resolve(__dirname, "..", "supabase", "build-all-in-one.mjs")).href
    );
    const actual = fs.readFileSync(path.resolve(__dirname, "..", "supabase", "ALL_IN_ONE.sql"), "utf8");
    assert.equal(actual, mod.buildAllInOne(), "Chạy: node supabase/build-all-in-one.mjs");
  });

  it("0004 hardening keeps only monthly/yearly for new orders and locks reminder_email", () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, "..", "supabase", "migrations", "0004_hardening.sql"),
      "utf8"
    );
    assert.match(sql, /grant update \(display_name, reminder_opt_in\) on public\.profiles to authenticated;/);
    assert.doesNotMatch(sql, /grant update \([^)]*reminder_email/);
    assert.match(sql, /if v_order\.plan not in \('monthly', 'yearly'\) then/);
    assert.match(sql, /on delete set null/);
  });
});
