-- Nach 20261218090000_kasse.sql. Keine Verkäufe, Preise oder bestehenden Aufrufe ändern.
begin;
set local lock_timeout = '5s';

-- Die Rechte der bestehenden Dienste bleiben beim Ersetzen der Funktionen erhalten.
do $$
begin
  if to_regprocedure('public.pos_desk_action(uuid,boolean,text,integer,uuid)') is null
     or to_regprocedure('public.pos_state(uuid,boolean,time)') is null
     or to_regprocedure('public.entry_status_v3(uuid,boolean,boolean,boolean)') is null
     or to_regprocedure('public.entry_status_uncoupled(uuid,boolean,boolean,boolean)') is null then
    raise exception 'Zuerst die Einlass-Reparatur und anschließend 20261218090000_kasse.sql prüfen.';
  end if;
end;
$$;

alter table public.entry_numbers add column if not exists paid_deferred_at timestamptz;

-- Gemeinsame Definition für die Anzeige, das Team und die Prüfung unter Sperre.
create or replace function public.pos_paid_groups(p_event uuid, p_rehearsal boolean)
returns table (number integer, persons integer, called boolean, deferred boolean)
language sql stable set search_path = '' as $$
  select n.number, s.persons, n.paid_call_at is not null, n.paid_deferred_at is not null
  from public.entry_numbers n join public.pos_sales s on
    s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
  where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and not n.admitted
    and n.missed_at_call is null and s.voided_at is null
$$;

-- Das ist die Anzeigegrenze, keine Aussage über die Hallenbelegung.
create or replace function public.pos_call_limit()
returns integer language sql immutable set search_path = '' as $$ select 20 $$;
revoke all on function public.pos_paid_groups(uuid,boolean), public.pos_call_limit() from public, anon, authenticated;

create or replace function public.pos_state(p_event uuid, p_rehearsal boolean, p_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tier text;
  v_label text;
  v_from time;
  v_next jsonb;
  v_now time;
  v_confirmed timestamptz;
  q public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then return null; end if;
  v_now := case when p_rehearsal and p_at is not null then p_at else (statement_timestamp() at time zone 'Europe/Berlin')::time end;
  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  select label, from_time into v_label, v_from from public.pos_tiers where event_id = p_event and key = v_tier;
  select jsonb_build_object('label', label, 'from', to_char(from_time, 'HH24:MI')) into v_next
    from public.pos_tiers where event_id = p_event and from_time > v_now order by from_time limit 1;
  select prices_confirmed_at into v_confirmed from public.pos_settings where event_id = p_event;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
  return jsonb_build_object(
    'serverNow', clock_timestamp(),
    'berlinTime', to_char(v_now, 'HH24:MI'),
    'rehearsal', p_rehearsal,
    'isAdmin', public.is_admin(),
    'pricesConfirmed', v_confirmed is not null,
    'open', coalesce(q.cash_managed and not q.closed,false) and v_tier is not null and
      (p_rehearsal or (v_confirmed is not null and exists (
        select 1 from public.events e join public.pos_settings z on z.event_id=e.id
        where e.id=p_event and z.control_enabled and statement_timestamp() between e.starts_at and e.ends_at))),
    'deskOpen', coalesce(q.cash_managed and not q.closed,false),
    'issued', coalesce(q.issued,0), 'called', coalesce(q.called_through,0),
    'paid', (select count(*) from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number is not null and voided_at is null),
    'admitted', coalesce(q.admitted,0),
    'admittedPersons', (select coalesce(sum(s.persons),0) from public.entry_numbers n join public.pos_sales s on
      s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.admitted),
    'entryOpen', exists(select 1 from public.entry_queues e where e.event_id=p_event and e.rehearsal=p_rehearsal and not e.desk and not e.closed and (e.stop_until is null or e.stop_until<=statement_timestamp())),
    'paidCallLimit', public.pos_call_limit(),
    -- Die nächste Gruppe bleibt auch bei vielen bereits aufgerufenen oder später kommenden Gruppen sichtbar.
    'paidWaiting', coalesce((
      with groups_paid as (select * from public.pos_paid_groups(p_event,p_rehearsal)),
      next_group as (select * from groups_paid where not called and not deferred order by number limit 1)
      select jsonb_agg(to_jsonb(g) order by g.deferred, g.called, g.number)
      from (select * from next_group union all select * from groups_paid where called or deferred) g
    ),'[]'::jsonb),
    'tier', case when v_tier is null then null else jsonb_build_object('key', v_tier, 'label', v_label, 'from', to_char(v_from, 'HH24:MI')) end,
    'nextTier', v_next,
    'items', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'age', age_label, 'cents', cents) order by sort, key)
      from public.pos_items where event_id = p_event and tier_key = v_tier), '[]'::jsonb),
    'next', case when not q.closed then q.cash_number end,
    'controlEnabled', coalesce((select control_enabled from public.pos_settings where event_id=p_event),false),
    'recent', coalesce((select jsonb_agg(r order by (r->>'number')::int desc) from (
      select jsonb_build_object('number', s.number, 'queueNumber',s.queue_number, 'admitted',exists(select 1 from public.entry_numbers n where n.event_id=s.event_id and n.rehearsal=s.rehearsal and n.desk and n.number=s.queue_number and n.admitted), 'totalCents', s.total_cents, 'persons', s.persons, 'method', s.method,
        'tier', s.tier_label, 'voided', s.voided_at is not null, 'at', s.created_at,
        'cashier', (select nickname from public.profiles where id = s.cashier),
        'lines', (select jsonb_agg(jsonb_build_object('label', l.label, 'age', l.age_label, 'qty', l.qty, 'unitCents', l.unit_cents) order by l.item_key)
                  from public.pos_sale_lines l where l.event_id = s.event_id and l.rehearsal = s.rehearsal and l.number = s.number)) as r
      from public.pos_sales s where s.event_id = p_event and s.rehearsal = p_rehearsal order by s.number desc limit 8) x), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pos_desk_action(p_event uuid,p_rehearsal boolean,p_action text,p_number integer,p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  n integer;
  door public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_action is null or p_action not in ('open','close','issue','next','miss','paid_call','paid_admit','paid_defer','paid_recall') then
    return jsonb_build_object('error','invalid');
  end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  if p_action in ('paid_call','paid_admit','paid_defer','paid_recall') then
    -- Lock order: general entry, then sales lane. Admission and a stop cannot cross.
    select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
    if not found or door.closed or door.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
  end if;
  insert into public.entry_queues(event_id,rehearsal,desk,closed,cash_managed)
    values(p_event,p_rehearsal,true,true,true) on conflict do nothing;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  if not q.cash_managed then
    if p_action not in ('issue','open','close') or q.stop_until>clock_timestamp() then return jsonb_build_object('error','legacy_queue'); end if;
    update public.entry_queues set cash_managed=true,closed=true,cash_number=null,first_batch=0,stop_until=null,last_call_from=0
      where event_id=p_event and rehearsal=p_rehearsal and desk;
    q.closed:=true; q.cash_number:=null;
  end if;
  case p_action
  when 'open' then
    if not p_rehearsal and not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled and prices_confirmed_at is not null) then
      return jsonb_build_object('error','control_locked');
    end if;
    update public.entry_queues set closed=false,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk and closed;
  when 'close' then
    update public.entry_queues set closed=true,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk and not closed;
  when 'issue' then
    if p_request is null then return jsonb_build_object('error','invalid'); end if;
    select number into n from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and desk and request_id=p_request;
    if not found then
      n:=q.issued+1;
      insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) values(p_event,p_rehearsal,true,n,p_request);
      update public.entry_queues set issued=n,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
    end if;
  when 'next' then
    if q.closed then return jsonb_build_object('error','desk_closed'); end if;
    if q.cash_number is not null then return jsonb_build_object('error','current_customer'); end if;
    n:=public.pos_call_next(p_event,p_rehearsal);
  when 'miss' then
    if q.closed or q.cash_number is null or q.cash_number is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    update public.entry_numbers set missed_at_call=q.called_through
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=q.cash_number and not admitted and missed_at_call is null;
    if not found then return jsonb_build_object('error','stale'); end if;
    update public.entry_queues set missed=missed+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
    perform public.pos_call_next(p_event,p_rehearsal);
  when 'paid_call', 'paid_recall' then
    -- Tür und Tageskasse sind bereits gesperrt. Kein zweiter Aufruf darf den letzten Platz belegen.
    if p_action='paid_recall' then
      select g.number into n from public.pos_paid_groups(p_event,p_rehearsal) g
        where g.number=p_number and g.deferred and not g.called;
    else
      select g.number into n from public.pos_paid_groups(p_event,p_rehearsal) g
        where not g.called and not g.deferred order by g.number limit 1;
    end if;
    if n is null then return jsonb_build_object('error','not_paid'); end if;
    if n is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    if (select count(*) from public.pos_paid_groups(p_event,p_rehearsal) g where g.called)
         >= public.pos_call_limit() then
      return jsonb_build_object('error','display_full');
    end if;
    update public.entry_numbers set paid_call_at=clock_timestamp(),paid_deferred_at=null
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
  when 'paid_defer' then
    -- Wartestatus und Zahlung bleiben getrennt. Nur die aktive Nummer verschwindet vom Monitor.
    select g.number into n from public.pos_paid_groups(p_event,p_rehearsal) g
      where g.number=p_number and g.called and not g.deferred;
    if not found then return jsonb_build_object('error','stale'); end if;
    update public.entry_numbers set paid_call_at=null,paid_deferred_at=clock_timestamp()
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
  when 'paid_admit' then
    update public.entry_numbers a set admitted=true
      where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and a.number=p_number and not a.admitted
        and a.missed_at_call is null and a.paid_call_at is not null and a.paid_deferred_at is null and exists(
          select 1 from public.pos_sales s where s.event_id=a.event_id and s.rehearsal=a.rehearsal and s.queue_number=a.number and s.voided_at is null);
    if not found then return jsonb_build_object('error','not_paid'); end if;
    update public.entry_queues set admitted=admitted+1,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
  end case;
  return jsonb_build_object('ok',true,'number',n);
end;
$$;

create or replace function public.entry_status_v3(p_event uuid,p_rehearsal boolean,p_team boolean,p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare base jsonb; q public.entry_queues%rowtype;
begin
  base:=public.entry_status_uncoupled(p_event,p_rehearsal,p_team,p_desk);
  if base is null then return null; end if;
  if p_desk then
    select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
    if q.cash_managed then return base||jsonb_build_object('cashManaged',true,'cashCurrent',case when not q.closed then q.cash_number end); end if;
  else
    return base||jsonb_build_object('paidCalling',coalesce((
      -- Auch offene Altbestände bleiben sichtbar. Neue Aufrufe sind in pos_desk_action begrenzt.
      select jsonb_agg(g.number order by g.number) from public.pos_paid_groups(p_event,p_rehearsal) g where g.called
    ),'[]'::jsonb));
  end if;
  return base;
end;
$$;

commit;
