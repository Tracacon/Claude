-- Station counts: replay-safe batches, keeping the existing single ledger and paid E-number totals untouched.
do $$
begin
  if to_regclass('public.entry_hall_ticks') is null or to_regclass('public.entry_hall_guests') is null then
    raise exception 'First apply supabase/nachholen/belegungsmonitor-komplett.sql';
  end if;
end $$;

alter table public.entry_hall_ticks add column if not exists team_op uuid;
create unique index if not exists entry_hall_team_tick_operation
  on public.entry_hall_ticks(event_id,rehearsal,user_id,team_op) where team_op is not null;

-- Batch shape and bounds are checked in SQL too: an authenticated client can call RPCs directly.
create or replace function public.entry_hall_ops_valid(p_ops jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
begin
  if p_ops is null or jsonb_typeof(p_ops)<>'array' then return false; end if;
  if jsonb_array_length(p_ops) not between 1 and 100 then return false; end if;
  if exists(select 1 from jsonb_array_elements(p_ops) x where jsonb_typeof(x)<>'object'
    or coalesce(x->>'op','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or coalesce(x->>'delta','') not in ('-1','1','5')) then return false; end if;
  return (select count(distinct lower(x->>'op'))=count(*) from jsonb_array_elements(p_ops) x);
end $$;
revoke all on function public.entry_hall_ops_valid(jsonb) from public,anon,authenticated;

create or replace function public.entry_hall_tick_many(p_event uuid,p_rehearsal boolean,p_station text,p_ops jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_count integer; v_id uuid; v_delta integer; v_existing public.entry_hall_ticks%rowtype; o jsonb;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_station is null or p_station not in ('band','out') or not public.entry_hall_ops_valid(p_ops) then return jsonb_build_object('error','invalid'); end if;
  -- Same account/event/mode serializes concurrent/replayed batches, including different stations.
  perform pg_advisory_xact_lock(hashtextextended('hall-team-batch:'||p_event::text||p_rehearsal::text||v_uid::text,0));
  if not public.entry_hall_active(p_event,p_rehearsal) then return jsonb_build_object('error','inactive'); end if;
  select coalesce(sum(delta),0) into v_count from public.entry_hall_ticks
    where event_id=p_event and rehearsal=p_rehearsal and user_id=v_uid and station=p_station;
  -- Validate every operation before changing anything. Replayed operations do not change the result.
  for o in select value from jsonb_array_elements(p_ops) loop
    v_id:=(o->>'op')::uuid; v_delta:=(o->>'delta')::integer;
    select * into v_existing from public.entry_hall_ticks where event_id=p_event and rehearsal=p_rehearsal and user_id=v_uid and team_op=v_id;
    if found then
      if v_existing.station is distinct from p_station or v_existing.delta is distinct from v_delta then return jsonb_build_object('error','invalid'); end if;
    else
      if v_count+v_delta<0 then return jsonb_build_object('error','invalid'); end if;
      v_count:=v_count+v_delta;
    end if;
  end loop;
  insert into public.entry_hall_ticks(event_id,rehearsal,user_id,station,delta,team_op)
    select p_event,p_rehearsal,v_uid,p_station,(ops.value->>'delta')::integer,(ops.value->>'op')::uuid from jsonb_array_elements(p_ops) as ops(value)
    on conflict (event_id,rehearsal,user_id,team_op) where team_op is not null do nothing;
  insert into public.entry_hall_counters(event_id,rehearsal,user_id,station) values(p_event,p_rehearsal,v_uid,p_station)
    on conflict(event_id,rehearsal,user_id) do update set station=excluded.station,seen_at=clock_timestamp();
  return public.entry_hall_get(p_event,p_rehearsal);
end $$;
revoke all on function public.entry_hall_tick_many(uuid,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.entry_hall_tick_many(uuid,boolean,text,jsonb) to authenticated;

create or replace function public.entry_hall_guest_tick_many(p_event uuid,p_session text,p_guest uuid,p_place text,p_ops jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_hall_guests%rowtype; v_count integer; v_id uuid; v_delta integer; v_station text; v_existing public.entry_hall_ticks%rowtype; o jsonb;
begin
  if p_session is null or p_session !~ '^[0-9a-f]{64}$' or p_guest is null or p_place is null or p_place not in ('entrance','exit')
    or not public.entry_hall_ops_valid(p_ops) then return jsonb_build_object('error','invalid'); end if;
  select * into g from public.entry_hall_guests where event_id=p_event and session_hash=p_session and id=p_guest and redeemed_at is not null
    and revoked_at is null and expires_at>clock_timestamp() for update;
  if not found or not public.entry_hall_active(g.event_id,g.rehearsal) then return jsonb_build_object('error','expired'); end if;
  if g.place is distinct from p_place then return jsonb_build_object('error','invalid'); end if;
  select coalesce(sum(delta),0) into v_count from public.entry_hall_ticks where guest_id=g.id and guest_place=g.place;
  for o in select value from jsonb_array_elements(p_ops) loop
    v_id:=(o->>'op')::uuid; v_delta:=(o->>'delta')::integer;
    select * into v_existing from public.entry_hall_ticks where guest_id=g.id and guest_op=v_id;
    if found then
      if v_existing.guest_place is distinct from p_place or v_existing.delta is distinct from v_delta then return jsonb_build_object('error','invalid'); end if;
    else
      if v_count+v_delta<0 then return jsonb_build_object('error','invalid'); end if;
      v_count:=v_count+v_delta;
    end if;
  end loop;
  v_station:=case when g.place='entrance' then 'band' else 'out' end;
  insert into public.entry_hall_ticks(event_id,rehearsal,user_id,station,delta,guest_id,guest_place,guest_op)
    select g.event_id,g.rehearsal,null,v_station,(ops.value->>'delta')::integer,g.id,g.place,(ops.value->>'op')::uuid from jsonb_array_elements(p_ops) as ops(value)
    on conflict (guest_id,guest_op) where guest_id is not null do nothing;
  update public.entry_hall_guests set seen_at=clock_timestamp() where id=g.id;
  return jsonb_build_object('id',g.id,'rehearsal',g.rehearsal,'place',g.place,'count',v_count,'expires',g.expires_at);
end $$;
revoke all on function public.entry_hall_guest_tick_many(uuid,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.entry_hall_guest_tick_many(uuid,text,uuid,text,jsonb) to service_role;
