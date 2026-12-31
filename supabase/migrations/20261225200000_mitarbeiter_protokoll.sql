-- Protokoll für Tageskasse und Einlass: Welches Konto hat wann was gemacht?
-- Im SQL Editor von Supabase ausführen. Darf auch mehrmals laufen. Verkäufe, Nummern und Preise bleiben unverändert.
--
-- Die Einträge schreibt die Datenbank selbst, sobald sich etwas ändert. Kein Gerät kann daran vorbei arbeiten.
-- Lesen können nur Admins. Ändern oder löschen kann sie niemand über die App.
begin;
set local lock_timeout = '5s';

create table if not exists public.staff_log (
  id        bigint generated always as identity primary key,
  event_id  uuid not null references public.events (id) on delete cascade,
  rehearsal boolean not null,
  area      text not null check (area in ('kasse', 'einlass')),
  action    text not null,
  number    integer,
  detail    jsonb not null default '{}'::jsonb,
  -- Beides leer: von der App selbst ausgelöst, etwa der Aufruf nach Ablauf eines Einlassstopps
  user_id   uuid references public.profiles (id) on delete set null,
  user_name text,
  at        timestamptz not null default now()
);
create index if not exists staff_log_event on public.staff_log (event_id, rehearsal, id desc);
alter table public.staff_log enable row level security;
revoke all on public.staff_log from public, anon, authenticated;

create or replace function public.staff_log_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Erlaubt ist nur, was beim Löschen eines Kontos oder Termins von selbst passiert.
  if pg_trigger_depth() = 1 then raise exception 'staff_log_immutable'; end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists staff_log_guard on public.staff_log;
create trigger staff_log_guard before update or delete on public.staff_log
  for each row execute function public.staff_log_guard();

-- p_auto: ohne Konto festhalten. p_once: je Vorgang nur ein Eintrag, auch wenn viele Zeilen betroffen sind.
create or replace function public.staff_log_add(p_event uuid, p_rehearsal boolean, p_area text, p_action text,
  p_number integer, p_detail jsonb, p_auto boolean default false, p_once boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text;
begin
  if not exists (select 1 from public.events where id = p_event) then return; end if;
  if p_once and exists (select 1 from public.staff_log where event_id = p_event and rehearsal = p_rehearsal
      and action = p_action and at = now()) then return; end if;
  -- Gäste können hier nie auftauchen, nur Konten aus dem Team
  if not p_auto then
    select id, coalesce(nickname, '?') into v_id, v_name from public.profiles where id = auth.uid() and role in ('team', 'admin');
  end if;
  insert into public.staff_log (event_id, rehearsal, area, action, number, detail, user_id, user_name)
    values (p_event, p_rehearsal, p_area, p_action, p_number, coalesce(p_detail, '{}'::jsonb), v_id, v_name);
end;
$$;
revoke all on function public.staff_log_add(uuid, boolean, text, text, integer, jsonb, boolean, boolean) from public, anon, authenticated;

create or replace function public.staff_log_sales()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.staff_log_add(new.event_id, new.rehearsal, 'kasse', 'sale', new.number,
      jsonb_build_object('cents', new.total_cents, 'method', new.method, 'persons', new.persons));
  elsif old.voided_at is null and new.voided_at is not null then
    perform public.staff_log_add(new.event_id, new.rehearsal, 'kasse', 'void', new.number,
      jsonb_build_object('cents', new.total_cents, 'reason', new.void_reason));
  end if;
  return null;
end;
$$;
drop trigger if exists staff_log_sales on public.pos_sales;
create trigger staff_log_sales after insert or update on public.pos_sales
  for each row execute function public.staff_log_sales();

create or replace function public.staff_log_direct()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.staff_log_add(new.event_id, new.rehearsal, 'einlass', 'ticket_admit', new.number, null);
  return null;
end;
$$;
drop trigger if exists staff_log_direct on public.pos_direct_admissions;
create trigger staff_log_direct after insert on public.pos_direct_admissions
  for each row execute function public.staff_log_direct();

create or replace function public.staff_log_queue()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_area text := case when old.desk then 'kasse' else 'einlass' end;
  -- Der Einlassstopp ist abgelaufen und die geplante erste Gruppe wird von selbst aufgerufen
  v_auto boolean := old.first_batch > 0 and coalesce(old.stop_until <= clock_timestamp(), false);
  v_action text; v_number integer; v_detail jsonb;
begin
  if tg_op = 'DELETE' then
    if old.rehearsal then perform public.staff_log_add(old.event_id, true, 'kasse', 'reset', null, null, false, true); end if;
    return null;
  end if;
  if new.closed is distinct from old.closed then
    v_action := case when new.closed then 'close' else 'open' end;
  elsif new.called_through > old.called_through then
    v_action := 'call'; v_number := new.called_through; v_detail := jsonb_build_object('from', new.last_call_from);
  elsif new.issued > old.issued then
    v_action := 'issue'; v_number := new.issued;
  elsif v_auto or old.desk or new.admitted <> old.admitted or new.missed <> old.missed or new.revision = old.revision then
    return null; -- eingelassen und nicht erschienen: siehe staff_log_number
  elsif new.stop_until = 'infinity' then
    if old.stop_until = 'infinity' then return null; end if;
    v_action := 'hold';
  elsif old.stop_until = 'infinity' then
    v_action := 'release';
  elsif new.stop_until is distinct from old.stop_until and new.initial_seconds > 0 then
    if new.adjustment_minutes <> 0 then
      v_action := 'adjust'; v_detail := jsonb_build_object('minutes', new.adjustment_minutes);
    else
      v_action := 'stop'; v_detail := jsonb_build_object('minutes', new.initial_seconds / 60);
    end if;
  elsif new.first_batch is distinct from old.first_batch and new.stop_until is not distinct from old.stop_until then
    v_action := 'plan'; v_detail := jsonb_build_object('count', new.first_batch);
  else
    v_action := 'open';
  end if;
  perform public.staff_log_add(new.event_id, new.rehearsal, v_area, v_action, v_number, v_detail, v_auto and v_action = 'call');
  return null;
end;
$$;
drop trigger if exists staff_log_queue on public.entry_queues;
create trigger staff_log_queue after update or delete on public.entry_queues
  for each row execute function public.staff_log_queue();

create or replace function public.staff_log_number()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_action text; v_area text := 'einlass';
begin
  if new.admitted and not old.admitted then v_action := 'admit';
  elsif new.missed_at_call is not null and old.missed_at_call is null then
    v_action := 'miss'; if new.desk then v_area := 'kasse'; end if;
  elsif new.missed_at_call is null and old.missed_at_call is not null then v_action := 'unmiss';
  elsif new.paid_call_at is not null and old.paid_call_at is null then v_action := 'paid_call';
  elsif new.paid_deferred_at is not null and old.paid_deferred_at is null then v_action := 'paid_defer';
  else return null; end if;
  perform public.staff_log_add(new.event_id, new.rehearsal, v_area, v_action, new.number, jsonb_build_object('desk', new.desk));
  return null;
end;
$$;
drop trigger if exists staff_log_number on public.entry_numbers;
create trigger staff_log_number after update on public.entry_numbers
  for each row execute function public.staff_log_number();

-- Preise, Freigabe und Einlasszeiten gelten für den Echtbetrieb
create or replace function public.staff_log_prices()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.staff_log_add(new.event_id, false, 'kasse', 'prices', null, null, false, true);
  return null;
end;
$$;
drop trigger if exists staff_log_prices on public.pos_tiers;
create trigger staff_log_prices after insert on public.pos_tiers
  for each row execute function public.staff_log_prices();

create or replace function public.staff_log_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.prices_confirmed_at is not null and new.prices_confirmed_at is distinct from old.prices_confirmed_at then
    perform public.staff_log_add(new.event_id, false, 'kasse', 'prices_confirm', null, null);
  end if;
  if new.control_enabled is distinct from old.control_enabled then
    perform public.staff_log_add(new.event_id, false, 'kasse', case when new.control_enabled then 'control_on' else 'control_off' end, null, null);
  end if;
  return null;
end;
$$;
drop trigger if exists staff_log_settings on public.pos_settings;
create trigger staff_log_settings after update on public.pos_settings
  for each row execute function public.staff_log_settings();

create or replace function public.staff_log_times()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.staff_log_add(new.event_id, false, 'einlass', 'times', null, null);
  return null;
end;
$$;
drop trigger if exists staff_log_times on public.entry_times;
create trigger staff_log_times after insert or update on public.entry_times
  for each row execute function public.staff_log_times();

revoke all on function public.staff_log_guard(), public.staff_log_sales(), public.staff_log_direct(), public.staff_log_queue(),
  public.staff_log_number(), public.staff_log_prices(), public.staff_log_settings(), public.staff_log_times() from public, anon, authenticated;

-- Bisherige Verkäufe und Stornos einmalig nachtragen; das Konto war dort schon gespeichert.
insert into public.staff_log (event_id, rehearsal, area, action, number, detail, user_id, user_name, at)
  select x.event_id, x.rehearsal, 'kasse', x.action, x.number, x.detail, p.id, p.nickname, x.at
  from (
    select event_id, rehearsal, 'sale' as action, number, jsonb_build_object('cents', total_cents, 'method', method, 'persons', persons) as detail, cashier as who, created_at as at from public.pos_sales
    union all
    select event_id, rehearsal, 'void', number, jsonb_build_object('cents', total_cents, 'reason', void_reason), voided_by, voided_at from public.pos_sales where voided_at is not null
  ) x left join public.profiles p on p.id = x.who
  where not exists (select 1 from public.staff_log)
  order by x.at;

-- Für Admins: wer war dabei, und die Einträge in Seiten zu 100, neueste zuerst
create or replace function public.staff_log_read(p_event uuid, p_rehearsal boolean, p_area text default null, p_user uuid default null, p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(to_jsonb(g) order by g.first) from (
        select l.user_id as id, l.user_name as name, min(l.at) as first, max(l.at) as last, count(*) as actions,
          count(*) filter (where l.action = 'sale') as sales,
          coalesce(sum((l.detail->>'cents')::bigint) filter (where l.action = 'sale'), 0) as cents
        from public.staff_log l
        where l.event_id = p_event and l.rehearsal = p_rehearsal and l.user_name is not null and (p_area is null or l.area = p_area)
        group by l.user_id, l.user_name
      ) g), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'area', l.area, 'action', l.action, 'number', l.number, 'detail', l.detail, 'name', l.user_name, 'at', l.at) order by l.id desc)
      from (
        select * from public.staff_log s
        where s.event_id = p_event and s.rehearsal = p_rehearsal and (p_area is null or s.area = p_area)
          and (p_user is null or s.user_id = p_user) and (p_before is null or s.id < p_before)
        order by s.id desc limit 100
      ) l), '[]'::jsonb));
end;
$$;
revoke all on function public.staff_log_read(uuid, boolean, text, uuid, bigint) from public, anon, authenticated;
grant execute on function public.staff_log_read(uuid, boolean, text, uuid, bigint) to authenticated;
commit;
