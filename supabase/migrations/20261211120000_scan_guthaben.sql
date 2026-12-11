-- Tracacon App: Scan-Guthaben mit Belohnungen (Stufe 1, ohne Bezahlen).
-- Im SQL Editor von Supabase ausführen (nach 20261210120000_testfoto_ganz.sql). Darf auch mehrmals laufen.
--
-- Jedes Mitglied hat ein Guthaben an Scans. Ein Scan kostet 1 Scan vom Guthaben.
-- Team und Admins scannen ohne Guthaben (zum Testen).
-- Guthaben gibt es automatisch (wird beim Öffnen des Scanners nachgebucht):
--   * 50 Scans zum Start (einmalig)
--   * 30 Scans jeden Monat (ab dem Monat nach dem Start)
--   * 100 Scans für jeden Check-in auf einem Tracacon-Event (QR-Code am Eingang)
--   * 1 Scan für je 5 gescannte Karten, die jemand bestätigt und in seine Sammlung legt
--     (höchstens so viele Karten, wie gescannt wurden; hilft später beim Trainieren des eigenen Scanners)
-- Die bisherige Tagesgrenze (claim_card_scan) bleibt unverändert als Notbremse bestehen.

create table if not exists public.scan_credit (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  balance   integer not null default 0 check (balance >= 0),
  -- verbrauchte Scans insgesamt
  used      integer not null default 0 check (used >= 0),
  -- bestätigte gescannte Karten insgesamt (nie mehr als used)
  confirmed integer not null default 0 check (confirmed >= 0)
);

-- Jede Belohnung genau einmal (z. B. einmal je Monat, einmal je Event)
create table if not exists public.scan_credit_rewards (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  reason     text not null check (reason in ('start', 'monat', 'event')),
  ref        text not null check (length(ref) <= 64),
  amount     integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (user_id, reason, ref)
);

alter table public.scan_credit enable row level security;
alter table public.scan_credit_rewards enable row level security;
-- Nur über die Funktionen unten erreichbar
revoke all on public.scan_credit from anon, authenticated;
revoke all on public.scan_credit_rewards from anon, authenticated;

-- Fällige Belohnungen nachbuchen (intern)
create or replace function public._scan_credit_refresh(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month text := to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM');
  v_start_month text;
  v_add integer;
begin
  insert into public.scan_credit (user_id) values (p_user) on conflict (user_id) do nothing;

  with neu as (
    -- Startguthaben
    insert into public.scan_credit_rewards (user_id, reason, ref, amount)
    values (p_user, 'start', 'start', 50)
    on conflict (user_id, reason, ref) do nothing
    returning amount
  )
  select coalesce(sum(amount), 0) into v_add from neu;

  -- Monatsguthaben, aber nicht im selben Monat wie das Startguthaben
  select to_char(created_at at time zone 'Europe/Berlin', 'YYYY-MM') into v_start_month
    from public.scan_credit_rewards where user_id = p_user and reason = 'start';
  if v_start_month is distinct from v_month then
    with neu as (
      insert into public.scan_credit_rewards (user_id, reason, ref, amount)
      values (p_user, 'monat', v_month, 30)
      on conflict (user_id, reason, ref) do nothing
      returning amount
    )
    select v_add + coalesce(sum(amount), 0) into v_add from neu;
  end if;

  -- Event-Check-ins
  with neu as (
    insert into public.scan_credit_rewards (user_id, reason, ref, amount)
    select p_user, 'event', c.event_id::text, 100 from public.checkins c where c.user_id = p_user
    on conflict (user_id, reason, ref) do nothing
    returning amount
  )
  select v_add + coalesce(sum(amount), 0) into v_add from neu;

  if v_add > 0 then
    update public.scan_credit set balance = balance + v_add where user_id = p_user;
  end if;
end;
$$;

-- Mein Guthaben (bucht fällige Belohnungen nach). unlimited = Team/Admin.
create or replace function public.my_scan_credit()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_balance integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if public.is_team() then
    return jsonb_build_object('unlimited', true, 'balance', null);
  end if;
  if not exists (select 1 from public.profiles where id = v_user and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  perform public._scan_credit_refresh(v_user);
  select balance into v_balance from public.scan_credit where user_id = v_user;
  return jsonb_build_object('unlimited', false, 'balance', v_balance);
end;
$$;

-- Einen Scan vom Guthaben abbuchen. Gibt das neue Guthaben zurück (null = Team/Admin, ohne Guthaben).
create or replace function public.use_scan_credit()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_balance integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if public.is_team() then
    return null;
  end if;
  if not exists (select 1 from public.profiles where id = v_user and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  perform public._scan_credit_refresh(v_user);
  update public.scan_credit set balance = balance - 1, used = used + 1
   where user_id = v_user and balance > 0
  returning balance into v_balance;
  if v_balance is null then
    raise exception 'scan_credit_empty' using errcode = 'P0001';
  end if;
  return v_balance;
end;
$$;

-- Gescannte Karten wurden bestätigt (in die Sammlung gelegt): je 5 Karten 1 Scan zurück.
-- Zählt höchstens so viele Karten, wie das Mitglied gescannt hat. Gibt das neue Guthaben zurück.
create or replace function public.confirm_scanned_cards(p_count integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_before integer;
  v_after integer;
  v_balance integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if public.is_team() then
    return null;
  end if;
  select confirmed into v_before from public.scan_credit where user_id = v_user for update;
  if v_before is null then
    return null;
  end if;
  update public.scan_credit
     set confirmed = least(used, confirmed + greatest(0, least(coalesce(p_count, 0), 300)))
   where user_id = v_user
  returning confirmed into v_after;
  update public.scan_credit set balance = balance + (v_after / 5 - v_before / 5)
   where user_id = v_user
  returning balance into v_balance;
  return v_balance;
end;
$$;

revoke all on function public._scan_credit_refresh(uuid) from public, anon, authenticated;
revoke all on function public.my_scan_credit() from public, anon;
grant execute on function public.my_scan_credit() to authenticated;
revoke all on function public.use_scan_credit() from public, anon;
grant execute on function public.use_scan_credit() to authenticated;
revoke all on function public.confirm_scanned_cards(integer) from public, anon;
grant execute on function public.confirm_scanned_cards(integer) to authenticated;
