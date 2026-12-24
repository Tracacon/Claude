-- Nach 20261219100000_einlass_kapazitaet.sql.
-- 1. Die Tageskasse verkauft immer auch ohne Wartenummer. Offene Wartenummern sperren den Verkauf nicht mehr.
-- 2. Eine Probe lässt sich neu starten: alles auf 0. Echte Verkäufe bleiben unlöschbar.
-- Bestehende Verkäufe, Nummern und Preise werden durch diese Datei nicht verändert. Mehrfach ausführbar.
begin;
set local lock_timeout='5s';
do $$
begin
  if to_regprocedure('public.pos_direct_ticket(uuid,boolean,text,boolean)') is null
    or to_regprocedure('public.entry_capacity_stop(uuid,boolean,integer,boolean)') is null then
    raise exception 'Zuerst 20261218120000_kasse_direktverkauf.sql und 20261219100000_einlass_kapazitaet.sql anwenden.';
  end if;
end;
$$;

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
  -- p_number=0: Verkauf ohne Wartenummer. Geht immer, auch wenn Nummern warten oder jemand gerade aufgerufen ist.
  if p_number>0 and q.cash_number is distinct from p_number then return jsonb_build_object('error','stale','next',q.cash_number); end if;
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

  -- Ein Verkauf ohne Nummer lässt die Warteschlange unberührt.
  if p_number>0 then v_next := public.pos_call_next(p_event,p_rehearsal); else v_next := q.cash_number; end if;
  return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_last+1,'totalCents',v_total,'persons',v_persons,'ticketCode',v_code),'next',v_next);
end;
$$;

-- Gebuchte Sätze bleiben unveränderlich. Einzige Ausnahme: Probebuchungen beim Neustart der Probe (siehe unten).
create or replace function public.pos_sales_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() = 1
     and not (old.rehearsal and coalesce(current_setting('tracacon.probe_neustart', true), '') = 'an') then
    raise exception 'pos_sales_immutable';
  end if;
  if tg_op = 'UPDATE' then
    if old.voided_at is not null
       or (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason') then
      raise exception 'pos_sales_immutable';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

-- Probe neu starten. Bewusst ohne Schalter für den Echtbetrieb: Die Funktion kennt nur Probedaten.
create or replace function public.pos_reset_rehearsal(p_event uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then return jsonb_build_object('error', 'inactive'); end if;
  -- Gleiche Reihenfolge wie überall: erst Einlass, dann Tageskasse. Laufende Buchungen werden vorher fertig.
  perform 1 from public.entry_queues where event_id = p_event and rehearsal and not desk for update;
  perform 1 from public.entry_queues where event_id = p_event and rehearsal and desk for update;
  delete from public.pos_direct_admissions where event_id = p_event and rehearsal;
  perform set_config('tracacon.probe_neustart', 'an', true);
  delete from public.pos_sales where event_id = p_event and rehearsal;
  perform set_config('tracacon.probe_neustart', '', true);
  delete from public.pos_counters where event_id = p_event and rehearsal;
  -- Nummern hängen an der Warteschlange und verschwinden mit ihr.
  delete from public.entry_queues where event_id = p_event and rehearsal;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.pos_reset_rehearsal(uuid) from public, anon, authenticated;
grant execute on function public.pos_reset_rehearsal(uuid) to authenticated;
commit;
