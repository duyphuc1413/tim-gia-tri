-- 0005: hàm ping nhẹ cho workflow giữ project hoạt động (không đọc dữ liệu người dùng).
create or replace function public.ping()
returns timestamptz
language sql
stable
set search_path = public
as $$ select now() $$;

revoke all on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
