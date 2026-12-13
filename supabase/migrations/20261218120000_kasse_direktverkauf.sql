-- Nach 20261218110000_kasse_einlassbloecke.sql. Keine bestehenden Verkäufe verändern.
begin;
set local lock_timeout='5s';
do $$
begin
  if to_regprocedure('public.pos_entry_block_action(uuid,boolean,text,integer,integer)') is null then
    raise exception 'Zuerst 20261218110000_kasse_einlassbloecke.sql anwenden.';
  end if;
end;
$$;
alter table public.pos_sales add column if not exists ticket_code text;
create unique index if not exists pos_unique_ticket_code on public.pos_sales(event_id,rehearsal,ticket_code)
  where ticket_code is not null;
create table if not exists public.pos_direct_admissions (
  event_id uuid not null, rehearsal boolean not null, number integer not null,
  admitted_at timestamptz not null default clock_timestamp(), team_member uuid references public.profiles(id) on delete set null,
  primary key(event_id,rehearsal,number),
  foreign key(event_id,rehearsal,number) references public.pos_sales(event_id,rehearsal,number) on delete restrict
);
alter table public.pos_direct_admissions enable row level security;
revoke all on public.pos_direct_admissions from public,anon,authenticated;

create or replace function public.pos_cash_waiting(p_event uuid,p_rehearsal boolean)
returns integer language sql stable set search_path = '' as $$
  select count(*)::int from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk
    and not n.admitted and n.missed_at_call is null and not exists(
      select 1 from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.queue_number=n.number)
$$;
create or replace function public.pos_direct_admitted_persons(p_event uuid,p_rehearsal boolean)
returns integer language sql stable set search_path = '' as $$
  select coalesce(sum(s.persons),0)::int from public.pos_sales s join public.pos_direct_admissions a using(event_id,rehearsal,number)
    where s.event_id=p_event and s.rehearsal=p_rehearsal
$$;
revoke all on function public.pos_cash_waiting(uuid,boolean),public.pos_direct_admitted_persons(uuid,boolean) from public,anon,authenticated;

create or replace function public.pos_sell(p_event uuid, p_rehearsal boolean, p_request uuid, p_number integer, p_lines jsonb, p_method text, p_at time default null, p_tier text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tier text;
  v_label text;
  v_last integer;
  v_total integer;
  v_persons integer;
  v_count integer;
  v_ok boolean;
  v_sum integer;
  v_existing public.pos_sales%rowtype;
  q public.entry_queues%rowtype;
  v_next integer;
  v_created timestamptz;
  v_code text;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_request is null or p_number is null or p_number<0 or p_method is null or p_method not in ('bar', 'karte')
     or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 10 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from public.events where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  -- Nachfrage und Verkauf teilen eine Sperre; Belegnummer und Wartenummer sind getrennt.
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  select * into v_existing from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
  if found then
    if v_existing.cashier is distinct from auth.uid() or v_existing.queue_number is distinct from nullif(p_number,0) or (p_number=0 and v_existing.ticket_code is null) then return jsonb_build_object('error','stale'); end if;
    return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_existing.number,'persons',v_existing.persons,'totalCents',v_existing.total_cents,'ticketCode',v_existing.ticket_code),'replay',true,'next',q.cash_number);
  end if;
  if not p_rehearsal then
    perform 1 from public.pos_settings where event_id=p_event and prices_confirmed_at is not null for share;
    if not found then return jsonb_build_object('error','prices_unconfirmed'); end if;
    if not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled)
      or not exists(select 1 from public.events where id=p_event and statement_timestamp() between starts_at and ends_at)
    then return jsonb_build_object('error','control_locked'); end if;
  end if;
  if q.cash_managed is distinct from true or q.closed then return jsonb_build_object('error','desk_closed'); end if;
  if p_number=0 then
    -- Dieselbe Sperre wie Nummernausgabe und Kassieren: kein Überholen einer aktiven Warteschlange.
    if q.cash_number is not null or public.pos_cash_waiting(p_event,p_rehearsal)>0 then
      return jsonb_build_object('error','queue_waiting','next',q.cash_number);
    end if;
  elsif q.cash_number is distinct from p_number then return jsonb_build_object('error','stale','next',q.cash_number); end if;
  if exists(select 1 from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number=p_number) then
    return jsonb_build_object('error','stale');
  end if;
  insert into public.pos_counters (event_id,rehearsal) values (p_event,p_rehearsal) on conflict do nothing;
  select last_number into v_last from public.pos_counters where event_id=p_event and rehearsal=p_rehearsal for update;

  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  if v_tier is null then return jsonb_build_object('error', 'no_prices'); end if;
  -- Die Stufe, die das Gerät angezeigt hat, muss noch gelten (sonst zeigte der Bildschirm einen anderen Preis).
  if p_tier is distinct from v_tier then return jsonb_build_object('error', 'tier_changed'); end if;
  select label into v_label from public.pos_tiers where event_id = p_event and key = v_tier;

  begin
    select count(*), count(distinct x.key), coalesce(bool_and(x.key is not null and x.qty is not null and x.qty between 1 and 50 and x.cents is not null and x.cents between 0 and 100000), false)
      into v_count, v_persons, v_ok from jsonb_to_recordset(p_lines) as x(key text, qty integer,cents integer);
  exception when others then
    return jsonb_build_object('error', 'invalid');
  end;
  if v_ok is distinct from true or v_count <> v_persons then return jsonb_build_object('error', 'invalid'); end if;
  select count(*), sum(i.cents * x.qty), sum(x.qty) into v_persons, v_total, v_sum
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  if v_persons <> v_count then return jsonb_build_object('error', 'invalid_item'); end if;
  if exists(select 1 from jsonb_to_recordset(p_lines) as x(key text,cents integer)
      join public.pos_items i on i.event_id=p_event and i.tier_key=v_tier and i.key=x.key
      where i.cents is distinct from x.cents) then return jsonb_build_object('error','price_changed'); end if;
  v_persons := v_sum;

  v_created:=clock_timestamp();
  if p_number=0 then
    v_code:='TK-'||to_char(v_created at time zone 'Europe/Berlin','DDMMYY-HH24MI')||'-'||
      lpad(v_persons::text,greatest(2,length(v_persons::text)),'0')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  end if;
  insert into public.pos_sales (event_id, rehearsal, number, request_id, cashier, tier_key, tier_label, method, total_cents, persons, queue_number, created_at, ticket_code)
    values (p_event, p_rehearsal, v_last+1, p_request, auth.uid(), v_tier, v_label, p_method, v_total, v_persons, nullif(p_number,0), v_created, v_code);
  insert into public.pos_sale_lines (event_id, rehearsal, number, item_key, label, age_label, unit_cents, qty)
    select p_event, p_rehearsal, v_last+1, i.key, i.label, i.age_label, i.cents, x.qty
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  update public.pos_counters set last_number = v_last+1 where event_id = p_event and rehearsal = p_rehearsal;

  if p_number>0 then v_next := public.pos_call_next(p_event,p_rehearsal); end if;
  return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_last+1,'totalCents',v_total,'persons',v_persons,'ticketCode',v_code),'next',v_next);
end;
$$;

-- Anstelle einer zweiten Kasse dieselben Rollen, Preisstufen und Zahlungshistorien verwenden.
do $$
begin
  if to_regprocedure('public.pos_state_before_direct(uuid,boolean,time)') is null then
    alter function public.pos_state(uuid,boolean,time) rename to pos_state_before_direct;
  end if;
  if to_regprocedure('public.pos_report_before_direct(uuid,boolean)') is null then
    alter function public.pos_report(uuid,boolean) rename to pos_report_before_direct;
  end if;
end;
$$;
revoke all on function public.pos_state_before_direct(uuid,boolean,time),public.pos_report_before_direct(uuid,boolean) from public,anon,authenticated;

create or replace function public.pos_state(p_event uuid,p_rehearsal boolean,p_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb;
begin
  b:=public.pos_state_before_direct(p_event,p_rehearsal,p_at);
  if b is null then return null; end if;
  return b||jsonb_build_object(
    'directReady',true,'cashWaiting',public.pos_cash_waiting(p_event,p_rehearsal),
    'paid',(select count(*) from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.voided_at is null),
    'admittedPersons',coalesce((b->>'admittedPersons')::int,0)+public.pos_direct_admitted_persons(p_event,p_rehearsal),
    'recent',coalesce((select jsonb_agg(r.value||jsonb_build_object('ticketCode',s.ticket_code,
      'admitted',coalesce((r.value->>'admitted')::boolean,false) or a.number is not null) order by r.ordinality)
      from jsonb_array_elements(b->'recent') with ordinality r
      join public.pos_sales s on s.event_id=p_event and s.rehearsal=p_rehearsal and s.number=(r.value->>'number')::int
      left join public.pos_direct_admissions a using(event_id,rehearsal,number)),'[]'::jsonb));
end;
$$;
create or replace function public.pos_report(p_event uuid,p_rehearsal boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb;
begin
  b:=public.pos_report_before_direct(p_event,p_rehearsal);
  return b||jsonb_build_object('admittedPersons',coalesce((b->>'admittedPersons')::int,0)+public.pos_direct_admitted_persons(p_event,p_rehearsal));
end;
$$;

-- Das Team prüft den exakten Ticketcode und bestätigt erst am Einlass. Nie über öffentliche Statusseiten.
create or replace function public.pos_direct_ticket(p_event uuid,p_rehearsal boolean,p_code text,p_admit boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.entry_queues%rowtype; s public.pos_sales%rowtype; used boolean;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_admit is null or p_code is null or upper(btrim(p_code)) !~ '^TK-[0-9]{6}-[0-9]{4}-[0-9]{2,3}-[0-9A-F]{12}$' then
    return jsonb_build_object('error','ticket_invalid');
  end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  if p_admit then
    select * into d from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
    if not found or d.closed or d.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
    -- Storno, Einlass und Buchung haben dieselbe Kassen-Sperre.
    perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk and cash_managed for update;
    if not found then return jsonb_build_object('error','ticket_invalid'); end if;
  end if;
  select * into s from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and ticket_code=upper(btrim(p_code));
  if not found then return jsonb_build_object('error','ticket_invalid'); end if;
  if s.voided_at is not null then return jsonb_build_object('error','ticket_void'); end if;
  used:=exists(select 1 from public.pos_direct_admissions where event_id=p_event and rehearsal=p_rehearsal and number=s.number);
  if p_admit then
    if used then return jsonb_build_object('error','ticket_used'); end if;
    insert into public.pos_direct_admissions(event_id,rehearsal,number,team_member) values(p_event,p_rehearsal,s.number,auth.uid());
    used:=true;
  end if;
  return jsonb_build_object('ticketCode',s.ticket_code,'persons',s.persons,'admitted',used);
end;
$$;
revoke all on function public.pos_state(uuid,boolean,time),public.pos_report(uuid,boolean),public.pos_direct_ticket(uuid,boolean,text,boolean)
  from public,anon,authenticated;
grant execute on function public.pos_state(uuid,boolean,time),public.pos_report(uuid,boolean),public.pos_direct_ticket(uuid,boolean,text,boolean)
  to authenticated;
commit;
