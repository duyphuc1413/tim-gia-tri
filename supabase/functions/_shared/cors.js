/**
 * CORS headers cho các Edge Function được gọi từ frontend GitHub Pages.
 */

function readAllowLocalhostEnv() {
  try {
    const deno = globalThis.Deno;
    return !!(deno && deno.env && deno.env.get("ALLOW_LOCALHOST") === "1");
  } catch {
    return false;
  }
}

/**
 * - Chỉ phản hồi Origin nằm trong SITE_URL (allowedOriginEnv).
 * - localhost / 127.0.0.1 chỉ được phép khi env ALLOW_LOCALHOST === "1" (hoặc opts.allowLocalhost).
 * - Thiếu SITE_URL: KHÔNG trả "*" — bỏ hẳn Access-Control-Allow-Origin để trình duyệt chặn.
 */
export function getCorsHeaders(req, allowedOriginEnv, opts = {}) {
  const reqOrigin = req.headers.get("origin") || "";
  const allowed = [];
  if (allowedOriginEnv) {
    try {
      allowed.push(new URL(allowedOriginEnv).origin);
    } catch {
      allowed.push(String(allowedOriginEnv).replace(/\/+$/, ""));
    }
  }
  const allowLocalhost =
    typeof opts.allowLocalhost === "boolean" ? opts.allowLocalhost : readAllowLocalhostEnv();
  const isLocal = allowLocalhost && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin);
  const origin =
    reqOrigin && (allowed.includes(reqOrigin) || isLocal) ? reqOrigin : allowed[0] || "";

  const headers = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

export function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders
    }
  });
}
