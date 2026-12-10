#!/usr/bin/env node
/**
 * Sinh supabase/ALL_IN_ONE.sql bằng cách nối toàn bộ supabase/migrations/*.sql theo thứ tự tên file.
 *   node supabase/build-all-in-one.mjs          -> ghi lại ALL_IN_ONE.sql
 *   node supabase/build-all-in-one.mjs --check  -> thoát mã 1 nếu ALL_IN_ONE.sql không khớp (dùng trong CI)
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, "migrations");
const outFile = join(here, "ALL_IN_ONE.sql");

export function buildAllInOne() {
  const files = readdirSync(migrationsDir)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort();
  const parts = [
    "-- =====================================================================",
    "-- Tìm Giá Trị — ALL_IN_ONE.sql (TỰ SINH, KHÔNG SỬA TAY)",
    "-- Nối các file supabase/migrations theo thứ tự: " + files.join(", "),
    "-- Sinh lại: node supabase/build-all-in-one.mjs",
    "-- Dùng để dán một lần vào Supabase SQL Editor cho dự án MỚI.",
    "-- =====================================================================",
    ""
  ];
  for (const f of files) {
    const body = readFileSync(join(migrationsDir, f), "utf8").replace(/\s+$/, "");
    parts.push(
      "",
      "-- =====================================================================",
      `-- >>> ${f}`,
      "-- =====================================================================",
      "",
      body,
      ""
    );
  }
  return parts.join("\n");
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const expected = buildAllInOne();
  if (process.argv.includes("--check")) {
    const actual = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";
    if (actual !== expected) {
      console.error("supabase/ALL_IN_ONE.sql không khớp migrations. Chạy: node supabase/build-all-in-one.mjs");
      process.exit(1);
    }
    console.log("ALL_IN_ONE.sql khớp migrations.");
  } else {
    writeFileSync(outFile, expected);
    console.log("Đã ghi", outFile);
  }
}
