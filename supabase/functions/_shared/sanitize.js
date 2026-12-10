/**
 * Hàm thuần (chạy được trên Deno Edge Functions và Node 20+) để:
 * - escape HTML trước khi chèn giá trị người dùng vào email;
 * - cắt gọn dữ liệu gửi lên luận giải AI và dựng prompt có giới hạn độ dài.
 */

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const AI_LIMITS = Object.freeze({
  maxBodyBytes: 20 * 1024,
  maxListItems: 15,
  maxItemChars: 40,
  maxDefChars: 300,
  maxLabelChars: 60,
  maxExpTextChars: 350,
  maxExperiences: 6,
  maxPromptChars: 6000,
  maxOutputTokens: 1500
});

function clip(value, max) {
  if (typeof value !== "string") return "";
  const s = value.replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max) : s;
}

function cleanList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (out.length >= AI_LIMITS.maxListItems) break;
    const v = clip(item, AI_LIMITS.maxItemChars);
    if (v) out.push(v);
  }
  return out;
}

/**
 * Chuẩn hóa payload luận giải AI: chỉ giữ đúng kiểu dữ liệu mong đợi và cắt độ dài từng trường.
 */
export function sanitizeAnalysisPayload(raw) {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const ranking = cleanList(input.ranking);
  const antis = cleanList(input.antis);

  const definitions = {};
  const rawDefs = input.definitions && typeof input.definitions === "object" ? input.definitions : {};
  for (const key of ranking) {
    const d = Object.prototype.hasOwnProperty.call(rawDefs, key) ? rawDefs[key] : null;
    if (!d || typeof d !== "object") continue;
    const def = clip(d.def, AI_LIMITS.maxDefChars);
    const act = clip(d.act, AI_LIMITS.maxDefChars);
    if (def || act) definitions[key] = { def, act };
  }

  const experiences = [];
  if (Array.isArray(input.experiences)) {
    for (const e of input.experiences) {
      if (experiences.length >= AI_LIMITS.maxExperiences) break;
      if (!e || typeof e !== "object") continue;
      const text = clip(e.text, AI_LIMITS.maxExpTextChars);
      if (!text) continue;
      experiences.push({ label: clip(e.label, AI_LIMITS.maxLabelChars), text });
    }
  }

  return { ranking, antis, definitions, experiences };
}

function clipBlock(text, max) {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

/**
 * Dựng prompt luận giải từ payload ĐÃ sanitize. Tổng độ dài luôn <= AI_LIMITS.maxPromptChars.
 */
export function buildAnalysisPrompt(input) {
  const rank = (input.ranking || []).slice(0, 5);
  const antis = (input.antis || []).slice(0, 6);
  const defs = input.definitions || {};
  const exps = (input.experiences || []).slice(0, AI_LIMITS.maxExperiences);

  const rankText = clipBlock(
    rank
      .map((v, i) => {
        const d = defs[v] || {};
        return `#${i + 1} ${v}${d.def ? ` — Định nghĩa: ${d.def}` : ""}${d.act ? ` — Hành động tuần này: ${d.act}` : ""}`;
      })
      .join("\n"),
    2000
  );

  const antisText = clipBlock(antis.join(", "), 300);

  const expText = clipBlock(
    exps
      .filter((e) => e && e.text)
      .map((e) => `- ${e.label || "Khoảnh khắc"}: ${e.text}`)
      .join("\n"),
    2000
  );

  const prompt = `Bạn là chuyên gia khai vấn (Life & Career Coach) người Việt Nam, sắc sảo, ấm áp, thực tế, không sáo rỗng.
Dựa trên bảng giá trị cốt lõi thật của người dùng dưới đây, hãy viết một bản luận giải cá nhân hóa sâu sắc bằng tiếng Việt.

TOP 5 GIÁ TRỊ CỐT LÕI:
${rankText || "(chưa có)"}

NHỮNG ĐIỀU KHÔNG CHỊU NỔI (ANTI-VALUES):
${antisText || "(chưa chọn)"}

BẰNG CHỨNG SỐNG (BƯỚC 1):
${expText || "(chưa ghi)"}

Trả về DUY NHẤT JSON hợp lệ (không markdown fence) theo đúng schema:
{
  "headline": "Một câu định vị ngắn gọn, đắt giá (dưới 18 từ)",
  "sections": [
    { "title": "1. Bản sắc cốt lõi từ bằng chứng sống", "body": "3-4 câu phân tích sâu gắn trực tiếp với bằng chứng sống của họ" },
    { "title": "2. Điểm căng nội tâm & điểm mù cần soi", "body": "3-4 câu chỉ ra xung đột tiềm ẩn giữa giá trị #1 và #2/#3" },
    { "title": "3. Bẫy kiệt sức & môi trường phù hợp", "body": "3-4 câu nối anti-values với môi trường làm việc/quan hệ nên tránh và nên chọn" },
    { "title": "4. Gợi ý thực hành đắt giá trong 30 ngày tới", "body": "3-4 câu cụ thể, đo được, bám sát định nghĩa của họ" }
  ]
}`;

  return prompt.length > AI_LIMITS.maxPromptChars ? prompt.slice(0, AI_LIMITS.maxPromptChars) : prompt;
}

/** Số lượt luận giải AI tối đa trong 24 giờ theo loại tài khoản. */
export function aiDailyLimit(isPaid) {
  return isPaid ? 15 : 3;
}
