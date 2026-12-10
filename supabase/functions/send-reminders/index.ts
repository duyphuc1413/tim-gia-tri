import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jsonResponse } from "../_shared/cors.js";
import { escapeHtml } from "../_shared/sanitize.js";

const RESEND_URL = "https://api.resend.com/emails";

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sendEmail(apiKey: string, from: string, to: string, subject: string, html: string) {
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ from, to: [to], subject, html })
  });
  return res.ok;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const cronSecret = Deno.env.get("CRON_SECRET") || "";
  const provided =
    req.headers.get("x-cron-secret") ||
    (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");

  if (!cronSecret || !timingSafeEqualStr(provided, cronSecret)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const admin = createClient(supabaseUrl, serviceKey);

  // Dọn đơn PayOS treo 'pending' quá 1 giờ -> 'expired' (chạy kèm cron hằng ngày)
  let expiredOrders: number | null = null;
  {
    const { data: expired, error: expireErr } = await admin.rpc("expire_stale_orders");
    if (expireErr) {
      console.error("expire_stale_orders error:", expireErr);
    } else {
      expiredOrders = typeof expired === "number" ? expired : null;
    }
  }

  const resendKey = Deno.env.get("RESEND_API_KEY") || "";
  const fromEmail = Deno.env.get("REMINDER_FROM_EMAIL") || "Tìm Giá Trị <nhacnho@timgiatri.vn>";
  const siteUrl = (Deno.env.get("SITE_URL") || "https://duyphuc1413.github.io/tim-gia-tri").replace(/\/+$/, "");
  const siteUrlHtml = escapeHtml(siteUrl);

  if (!resendKey) {
    return jsonResponse(
      { ok: true, skipped: true, reason: "RESEND_API_KEY not configured", expired_orders: expiredOrders },
      200
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const DAY_MS = 24 * 60 * 60 * 1000;
  const remindedBefore = new Date(nowMs - DAY_MS).toISOString();

  // (chưa nhắc HOẶC nhắc trước 24h) VÀ (còn dùng thử HOẶC còn gói trả phí) — viết phẳng thành 1 biểu thức or()
  const notRecent = [`last_reminded_at.is.null`, `last_reminded_at.lt."${remindedBefore}"`];
  const active = [`trial_ends_at.gt."${nowIso}"`, `paid_until.gt."${nowIso}"`];
  const activeFilter = notRecent
    .flatMap((a) => active.map((b) => `and(${a},${b})`))
    .join(",");

  const PAGE_SIZE = 500;
  let lastId: string | null = null;
  let sentCount = 0;

  // Lọc ngay trong SQL: chỉ người bật nhắc, có email, chưa được nhắc trong 24h, và còn dùng thử HOẶC còn gói trả phí.
  // Phân trang keyset theo id (không dùng offset vì last_reminded_at bị cập nhật ngay trong vòng lặp).
  while (true) {
    let query = admin
      .from("profiles")
      .select("id, display_name, email, trial_ends_at, paid_until, last_reminded_at")
      .eq("reminder_opt_in", true)
      .not("email", "is", null)
      .or(activeFilter);
    if (lastId) query = query.gt("id", lastId);

    const { data: profiles, error } = await query.order("id", { ascending: true }).limit(PAGE_SIZE);
    if (error || !profiles) {
      console.error("Fetch profiles error:", error);
      return jsonResponse({ error: "Database error", sent: sentCount }, 500);
    }
    if (profiles.length === 0) break;
    lastId = profiles[profiles.length - 1].id;

    for (const p of profiles) {
      // Chỉ gửi tới email đã xác thực của tài khoản
      const to = typeof p.email === "string" ? p.email.trim() : "";
      if (!to) continue;

      const lastRemindedMs = p.last_reminded_at ? new Date(p.last_reminded_at).getTime() : 0;
      if (lastRemindedMs && nowMs - lastRemindedMs < DAY_MS) continue;

      const name = escapeHtml(String(p.display_name || "").trim().slice(0, 80) || "bạn");
      const paidUntil = p.paid_until ? new Date(p.paid_until) : null;
      const trialEnds = new Date(p.trial_ends_at);
      const hasActivePaid = paidUntil !== null && paidUntil.getTime() > nowMs;
      const trialActive = trialEnds.getTime() > nowMs;

      let subject = "";
      let html = "";

      // 1. Dùng thử còn <= 24 giờ và chưa mua gói
      if (!hasActivePaid && trialActive && trialEnds.getTime() <= nowMs + DAY_MS) {
        subject = "Bản dùng thử Tìm Giá Trị Pro của bạn sắp hết hạn";
        html =
          `<p>Chào ${name},</p>` +
          `<p>3 ngày dùng thử <strong>Tìm Giá Trị Pro</strong> của bạn sẽ kết thúc trong vòng 24 giờ tới. ` +
          `Dữ liệu bạn đã lưu vẫn luôn xem và tải về được; để tiếp tục đồng bộ nhiều thiết bị, dùng Bước 8 BE–DO–HAVE và xuất PDF đẹp, bạn có thể chọn gói Tháng (99.000đ) hoặc Năm (790.000đ — tiết kiệm 33%).</p>` +
          `<p><a href="${siteUrlHtml}/account.html">Mở trang tài khoản &amp; nâng cấp →</a></p>`;
      }
      // 2. Gói Pro trả phí còn <= 3 ngày
      else if (hasActivePaid && paidUntil!.getTime() <= nowMs + 3 * DAY_MS) {
        const dateStr = escapeHtml(paidUntil!.toLocaleDateString("vi-VN"));
        subject = `Gói Tìm Giá Trị Pro của bạn hết hạn ngày ${paidUntil!.toLocaleDateString("vi-VN")}`;
        html =
          `<p>Chào ${name},</p>` +
          `<p>Gói <strong>Tìm Giá Trị Pro</strong> của bạn sẽ hết hạn vào ngày <strong>${dateStr}</strong>. ` +
          `Hệ thống không tự trừ tiền ngân hàng; bạn có thể gia hạn chủ động qua VietQR bất cứ lúc nào.</p>` +
          `<p><a href="${siteUrlHtml}/account.html">Gia hạn gói Pro →</a></p>`;
      }
      // 3. Nhắc soi lại bản đồ giá trị hằng tháng (cho tài khoản đang Pro)
      else if ((hasActivePaid || trialActive) && (!lastRemindedMs || nowMs - lastRemindedMs >= 28 * DAY_MS)) {
        subject = "1 giờ soi lại bản đồ giá trị tháng này";
        html =
          `<p>Chào ${name},</p>` +
          `<p>Đã đến lịch soi lại hằng tháng. Hãy dành 20–60 phút tự hỏi 3 câu ngắn:</p>` +
          `<ol><li>Tháng qua mình đã sống giá trị nào, bằng việc gì cụ thể?</li>` +
          `<li>Mình vi phạm giá trị nào, vì hoàn cảnh thật hay vì thứ tự ưu tiên đã thay đổi?</li>` +
          `<li>Có xung đột mới nào xuất hiện giữa hai giá trị hàng đầu không?</li></ol>` +
          `<p><a href="${siteUrlHtml}/#hanh-trinh">Mở lại hành trình của bạn →</a></p>` +
          `<p style="color:#666;font-size:12px">Bạn có thể tắt email nhắc nhở bất cứ lúc nào tại <a href="${siteUrlHtml}/account.html">Trang tài khoản</a>.</p>`;
      }

      if (!subject) continue;

      // Đánh dấu đã nhắc TRƯỚC khi gửi (khóa lạc quan theo giá trị cũ) để hai lần chạy song song không gửi trùng
      let claim = admin
        .from("profiles")
        .update({ last_reminded_at: nowIso })
        .eq("id", p.id);
      claim = p.last_reminded_at ? claim.eq("last_reminded_at", p.last_reminded_at) : claim.is("last_reminded_at", null);
      const { data: claimed, error: claimErr } = await claim.select("id");
      if (claimErr || !claimed || claimed.length === 0) {
        if (claimErr) console.error("Claim reminder error:", p.id, claimErr);
        continue;
      }

      const ok = await sendEmail(resendKey, fromEmail, to, subject, html);
      if (ok) {
        sentCount++;
      } else {
        // Gửi thất bại: trả lại mốc cũ để lần chạy sau thử lại
        await admin
          .from("profiles")
          .update({ last_reminded_at: p.last_reminded_at ?? null })
          .eq("id", p.id)
          .eq("last_reminded_at", nowIso);
      }
    }

    if (profiles.length < PAGE_SIZE) break;
  }

  return jsonResponse({ ok: true, sent: sentCount, expired_orders: expiredOrders }, 200);
});
