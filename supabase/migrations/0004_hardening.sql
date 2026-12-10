-- Tìm Giá Trị — Gia cố bảo mật & tính đúng đắn backend.
-- Chạy sau 0001–0003. Viết để chạy an toàn trên CSDL đang có dữ liệu:
-- idempotent (drop ... if exists / create or replace), constraint mới dùng NOT VALID
-- khi dữ liệu cũ có thể vi phạm, không xóa dữ liệu.
--
-- Băm danh tính dùng hàm dựng sẵn sha256(bytea) của PostgreSQL 11+
-- (không phụ thuộc pgcrypto / schema `extensions`).

-- =====================================================================
-- 1. PROFILES: quyền UPDATE, giới hạn display_name (H1)
-- =====================================================================
-- Người dùng chỉ được tự sửa display_name và reminder_opt_in.
-- reminder_email KHÔNG còn sửa được từ client (email nhắc luôn gửi tới email đã xác thực).
revoke update on public.profiles from authenticated;
revoke insert, update, delete on public.profiles from anon;
grant update (display_name, reminder_opt_in) on public.profiles to authenticated;

alter table public.profiles drop constraint if exists profiles_display_name_len;
alter table public.profiles
  add constraint profiles_display_name_len
  check (char_length(display_name) <= 80) not valid;

-- =====================================================================
-- 2. CHỐNG LẤY LẠI DÙNG THỬ (M1) + ĐỒNG BỘ EMAIL/SĐT (L7)
-- =====================================================================
-- Lưu băm sha256 của email (chữ thường) / SĐT (chỉ chữ số) đã từng nhận dùng thử.
-- KHÔNG khóa ngoại tới auth.users: xóa tài khoản không xóa dấu vết đã dùng thử.
create table if not exists public.trial_claims (
  identity_hash text primary key,
  claimed_at timestamptz not null default now()
);

alter table public.trial_claims enable row level security;
revoke all on public.trial_claims from anon, authenticated;
-- Không tạo policy: chỉ service_role / hàm SECURITY DEFINER truy cập.

create or replace function public.trial_identity_hashes(p_email text, p_phone text)
returns text[]
language sql
stable
set search_path = public
as $$
  select array_remove(array[
    case
      when nullif(lower(trim(coalesce(p_email, ''))), '') is not null
        then 'e:' || encode(sha256(convert_to(lower(trim(p_email)), 'UTF8')), 'hex')
    end,
    case
      when nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '') is not null
        then 'p:' || encode(sha256(convert_to(regexp_replace(p_phone, '\D', '', 'g'), 'UTF8')), 'hex')
    end
  ], null);
$$;

revoke all on function public.trial_identity_hashes(text, text) from public, anon, authenticated;

-- Ghi nhận danh tính của các tài khoản đang có (để xóa tài khoản rồi đăng ký lại không được dùng thử lần nữa)
insert into public.trial_claims (identity_hash, claimed_at)
select h, p.created_at
from public.profiles p
cross join lateral unnest(public.trial_identity_hashes(p.email, p.phone)) as h
on conflict (identity_hash) do nothing;

-- Định nghĩa mới nhất trước đây: 0001_init.sql (0002/0003 không đổi hàm này).
-- Giữ nguyên hành vi cũ (tạo hồ sơ, display_name từ metadata, reminder_email = email, on conflict do nothing),
-- chỉ thêm: kiểm tra trial_claims, cắt display_name <= 80 ký tự, ghi claim khi cấp dùng thử.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hashes text[];
  v_claimed boolean := false;
begin
  v_hashes := public.trial_identity_hashes(new.email, new.phone);

  if coalesce(array_length(v_hashes, 1), 0) > 0 then
    select exists (
      select 1 from public.trial_claims where identity_hash = any(v_hashes)
    ) into v_claimed;
  end if;

  insert into public.profiles (id, email, phone, display_name, reminder_email, trial_ends_at)
  values (
    new.id,
    new.email,
    new.phone,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 80),
    new.email,
    case when v_claimed then now() else now() + interval '3 days' end
  )
  on conflict (id) do nothing;

  if not v_claimed and coalesce(array_length(v_hashes, 1), 0) > 0 then
    insert into public.trial_claims (identity_hash)
    select unnest(v_hashes)
    on conflict (identity_hash) do nothing;
  end if;

  return new;
end;
$$;

-- Trigger on_auth_user_created (0001) vẫn trỏ tới hàm này, không cần tạo lại.

-- L7: đồng bộ profiles.email / phone khi auth.users đổi email / SĐT
create or replace function public.handle_user_identity_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set email = new.email,
      phone = new.phone
  where id = new.id;

  -- Danh tính mới gắn vào tài khoản cũng tính là đã dùng thử
  insert into public.trial_claims (identity_hash)
  select unnest(public.trial_identity_hashes(new.email, new.phone))
  on conflict (identity_hash) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_identity_changed on auth.users;
create trigger on_auth_user_identity_changed
  after update of email, phone on auth.users
  for each row
  when (old.email is distinct from new.email or old.phone is distinct from new.phone)
  execute function public.handle_user_identity_change();

-- =====================================================================
-- 3. GIỚI HẠN TẦN SUẤT LUẬN GIẢI AI (H2)
-- =====================================================================
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_user_created
  on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
-- Không tạo policy cho client.

-- Đếm + ghi nhận 1 lượt trong cùng giao dịch (khóa advisory theo user để chống gọi song song).
create or replace function public.consume_ai_quota(p_user_id uuid, p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lim integer := greatest(0, least(coalesce(p_limit, 0), 1000));
  v_used integer;
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'used', 0, 'limit', v_lim);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_usage:' || p_user_id::text, 0));

  select count(*)::int into v_used
  from public.ai_usage
  where user_id = p_user_id
    and created_at > now() - interval '24 hours';

  if v_used >= v_lim then
    return jsonb_build_object('allowed', false, 'used', v_used, 'limit', v_lim);
  end if;

  insert into public.ai_usage (user_id) values (p_user_id);
  return jsonb_build_object('allowed', true, 'used', v_used + 1, 'limit', v_lim);
end;
$$;

revoke all on function public.consume_ai_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, integer) to service_role;

-- =====================================================================
-- 4. ORDERS: chỉ bán monthly/yearly (M3), giữ lịch sử khi xóa user (M6)
-- =====================================================================
-- M3: đơn mới chỉ được là monthly/yearly; đơn 'lifetime' cũ (trước khi ngừng bán) vẫn hợp lệ.
alter table public.orders drop constraint if exists orders_plan_check;
alter table public.orders
  add constraint orders_plan_check
  check (
    plan in ('monthly', 'yearly')
    or (plan = 'lifetime' and created_at < timestamptz '2026-12-10 00:00:00+07')
  ) not valid;

do $$
begin
  alter table public.orders validate constraint orders_plan_check;
exception when check_violation then
  raise notice 'orders_plan_check để NOT VALID: có đơn cũ không khớp, cần rà soát thủ công.';
end $$;

-- M6: xóa tài khoản không xóa đơn hàng (giữ lịch sử doanh thu) — user_id chuyển thành NULL.
alter table public.orders alter column user_id drop not null;

do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.orders'::regclass
      and c.contype = 'f'
      and c.confrelid = 'auth.users'::regclass
  loop
    execute format('alter table public.orders drop constraint %I', v_conname);
  end loop;
end $$;

alter table public.orders
  add constraint orders_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- Định nghĩa mới nhất trước đây: 0003_growth.sql. Thay đổi: từ chối plan không còn bán.
create or replace function public.apply_paid_order(
  p_order_code bigint,
  p_webhook jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_period interval;
  v_new_paid_until timestamptz;
begin
  select * into v_order
  from public.orders
  where order_code = p_order_code
  for update;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object('found', true, 'already_paid', true, 'order_code', p_order_code);
  end if;

  if v_order.plan not in ('monthly', 'yearly') then
    return jsonb_build_object(
      'found', true,
      'already_paid', false,
      'rejected', true,
      'reason', 'unsupported_plan',
      'order_code', p_order_code,
      'plan', v_order.plan
    );
  end if;

  if v_order.user_id is null then
    return jsonb_build_object(
      'found', true,
      'already_paid', false,
      'rejected', true,
      'reason', 'user_deleted',
      'order_code', p_order_code
    );
  end if;

  v_period := case
    when v_order.plan = 'yearly' then interval '1 year'
    else interval '1 month'
  end;

  update public.orders
  set status = 'paid',
      paid_at = now(),
      raw_webhook = coalesce(p_webhook, raw_webhook)
  where order_code = p_order_code;

  update public.profiles
  set paid_until = greatest(now(), coalesce(paid_until, now())) + v_period
  where id = v_order.user_id
  returning paid_until into v_new_paid_until;

  return jsonb_build_object(
    'found', true,
    'already_paid', false,
    'order_code', p_order_code,
    'user_id', v_order.user_id,
    'plan', v_order.plan,
    'paid_until', v_new_paid_until
  );
end;
$$;

revoke all on function public.apply_paid_order(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.apply_paid_order(bigint, jsonb) to service_role;

-- L3: đơn 'pending' quá 1 giờ -> 'expired' (check status đã cho phép 'expired' từ 0001).
create or replace function public.expire_stale_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.orders
  set status = 'expired'
  where status = 'pending'
    and created_at < now() - interval '1 hour';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.expire_stale_orders() from public, anon, authenticated;
grant execute on function public.expire_stale_orders() to service_role;

create index if not exists idx_orders_status_created
  on public.orders (status, created_at);

-- =====================================================================
-- 5. PHỄU & LEAD WORKSHOP (M5)
-- =====================================================================
-- Định nghĩa mới nhất trước đây: 0003_growth.sql. Thêm: kiểm tra p_meta / p_step, mở rộng whitelist.
create or replace function public.log_funnel_event(
  p_session_id text,
  p_event_name text,
  p_step smallint default null,
  p_meta jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sid text;
  v_evt text;
  v_step smallint;
  v_meta jsonb;
begin
  v_sid := left(coalesce(trim(p_session_id), ''), 64);
  v_evt := left(coalesce(trim(p_event_name), ''), 64);
  if v_sid = '' or v_evt = '' then
    return;
  end if;
  if v_evt not in (
    'page_view',
    'step_1_start',
    'step_3_filter',
    'step_5_rank',
    'step_8_result',
    'share_card_download',
    'compare_invite_copy',
    'compare_view',
    'ai_report_generate',
    'pro_cta_click',
    'checkout_start',
    'workshop_lead_submit',
    'signup',
    'trial_start',
    'paywall_view',
    'checkout_return_success',
    'checkout_return_cancel',
    'pro_activated', 'review_nudge_open'
  ) then
    return;
  end if;

  v_step := case when p_step between 0 and 20 then p_step else null end;

  v_meta := case
    when p_meta is null or jsonb_typeof(p_meta) <> 'object' then '{}'::jsonb
    when octet_length(p_meta::text) > 1024 then jsonb_build_object('truncated', true)
    else p_meta
  end;

  insert into public.funnel_events (session_id, event_name, step, meta)
  values (v_sid, v_evt, v_step, v_meta);
end;
$$;

revoke all on function public.log_funnel_event(text, text, smallint, jsonb) from public;
grant execute on function public.log_funnel_event(text, text, smallint, jsonb) to anon, authenticated;

create index if not exists idx_workshop_leads_email_created
  on public.workshop_leads (lower(email), created_at desc);

-- Định nghĩa mới nhất trước đây: 0003_growth.sql. Thêm: chặn trùng email trong 24 giờ
-- (trả lại id lead đã có, không tạo bản ghi mới).
create or replace function public.submit_workshop_lead(
  p_name text,
  p_email text,
  p_org text default '',
  p_team_size text default '',
  p_note text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(coalesce(trim(p_name), ''), 120);
  v_email text := left(coalesce(trim(p_email), ''), 160);
  v_id uuid;
begin
  if v_name = '' or position('@' in v_email) < 2 then
    raise exception 'Vui lòng nhập đầy đủ họ tên và email hợp lệ.';
  end if;

  select id into v_id
  from public.workshop_leads
  where lower(email) = lower(v_email)
    and created_at > now() - interval '24 hours'
  order by created_at desc
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into public.workshop_leads (full_name, email, organization, team_size, note)
  values (
    v_name,
    v_email,
    left(coalesce(trim(p_org), ''), 160),
    left(coalesce(trim(p_team_size), ''), 60),
    left(coalesce(trim(p_note), ''), 1000)
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.submit_workshop_lead(text, text, text, text, text) from public;
grant execute on function public.submit_workshop_lead(text, text, text, text, text) to anon, authenticated;

-- =====================================================================
-- 6. QUYỀN THỰC THI is_pro / is_admin (L1)
-- =====================================================================
-- Client không gọi rpc is_pro/is_admin; chỉ RLS policy (role authenticated) và các hàm
-- SECURITY DEFINER (chạy với quyền chủ sở hữu) dùng tới -> giữ authenticated + service_role.
revoke execute on function public.is_pro(uuid) from public, anon;
grant execute on function public.is_pro(uuid) to authenticated, service_role;

revoke execute on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated, service_role;

-- =====================================================================
-- 7. ADMIN THU HỒI PRO: cắt luôn thời gian dùng thử (L2)
-- =====================================================================
create or replace function public.admin_revoke_pro(
  p_target_user_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  update public.profiles
  set paid_until = now(),
      trial_ends_at = least(trial_ends_at, now())
  where id = p_target_user_id;

  if not found then
    raise exception 'Không tìm thấy tài khoản người dùng.';
  end if;

  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, details)
  values (
    auth.uid(),
    'revoke_pro',
    'profile',
    p_target_user_id::text,
    jsonb_build_object('note', left(coalesce(p_note, ''), 300))
  );

  return jsonb_build_object('ok', true, 'user_id', p_target_user_id);
end;
$$;

revoke all on function public.admin_revoke_pro(uuid, text) from public, anon;
grant execute on function public.admin_revoke_pro(uuid, text) to authenticated;

-- =====================================================================
-- 8. GIỚI HẠN KÍCH THƯỚC HÀNH TRÌNH (L6)
-- =====================================================================
alter table public.journeys drop constraint if exists journeys_data_size;
alter table public.journeys
  add constraint journeys_data_size
  check (pg_column_size(data) < 200000) not valid;
