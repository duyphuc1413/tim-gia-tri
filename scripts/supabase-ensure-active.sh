#!/usr/bin/env bash
# Bảo đảm project Supabase đang chạy: nếu bị tạm dừng (gói Free tự dừng khi lâu không hoạt động)
# thì gọi Management API bật lại và chờ tới khi sẵn sàng.
# Cần env: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF.
set -euo pipefail

API="https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}"
AUTH=(-H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}")

status() {
  curl -sS "${AUTH[@]}" "$API" | python3 -c 'import sys,json; print(json.load(sys.stdin).get("status","UNKNOWN"))'
}

s=$(status)
echo "Trạng thái project: $s"

if [ "$s" = "INACTIVE" ] || [ "$s" = "PAUSED" ]; then
  echo "Project đang tạm dừng, gửi yêu cầu bật lại…"
  code=$(curl -sS -o /tmp/restore.txt -w "%{http_code}" -X POST "${AUTH[@]}" "$API/restore")
  cat /tmp/restore.txt; echo
  if [ "$code" -ge 300 ]; then
    echo "::error::Không bật lại được project (HTTP $code). Vào dashboard Supabase để bật tay."
    exit 1
  fi
fi

# Chờ tới khi project sẵn sàng (tối đa ~10 phút)
for i in $(seq 1 60); do
  s=$(status)
  if [ "$s" = "ACTIVE_HEALTHY" ]; then
    echo "Project sẵn sàng."
    # Kết nối pooler cần thêm chút thời gian sau khi bật lại
    [ "$i" -gt 1 ] && sleep 60
    exit 0
  fi
  echo "Đang chờ ($s)…"
  sleep 10
done

echo "::error::Project chưa sẵn sàng sau 10 phút (trạng thái: $s)."
exit 1
