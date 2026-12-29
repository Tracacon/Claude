-- Belegungsmonitor: one-time guest invitations for the counting interface only.
-- Existing totals remain: scanner total + unscanned wristband admissions - actual departures + admin corrections.
begin;
set local lock_timeout='5s';
do $$ begin
  if to_regclass('public.entry_hall_ticks') is null or to_regprocedure('public.entry_hall_state(uuid,boolean)') is null then
    raise exception 'Zuerst 20261225230000_hallenzaehler_stationen.sql anwenden.';
  end if;
end $$;

create table if not exists public.entry_hall_guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  created_by uuid references public.profiles(id) on delete set null,
  invite_hash text not null unique check(invite_hash ~ '^[0-9a-f]{64}$'),
  session_hash text unique check(session_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  invite_until timestamptz not null,
  redeemed_at timestamptz,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  seen_at timestamptz,
  place text check(place in ('entrance','exit','hall-a','hall-b','restaurant-side','restaurant','chillout'))
);
alter table public.entry_hall_guests enable row level security;
revoke all on public.entry_hall_guests from public, anon, authenticated;
create index if not exists entry_hall_guests_event on public.entry_hall_guests(event_id,rehearsal);
alter table public.entry_hall_ticks add column if not exists guest_id uuid references public.entry_hall_guests(id) on delete set null;
alter table public.entry_hall_ticks add column if not exists guest_place text;
alter table public.entry_hall_ticks add column if not exists guest_op uuid;
create unique index if not exists entry_hall_guest_tick_operation on public.entry_hall_ticks(guest_id,guest_op) where guest_id is not null;
create index if not exists entry_hall_guest_ticks on public.entry_hall_ticks(guest_id,guest_place) where guest_id is not null;

-- The authenticated team can mint a short-lived invitation. No guest gets a profile or role.
create or replace function public.entry_hall_guest_invite(p_event uuid,p_rehearsal boolean,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_until timestamptz; v_expiry timestamptz; v_id uuid;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid'); end if;
  if not public.entry_hall_active(p_event,p_rehearsal) then return jsonb_build_object('error','inactive'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_event::text || p_rehearsal::text,0));
  -- Bound the open guest grants, including still valid invitations.
  if (select count(*) from public.entry_hall_guests where event_id=p_event and rehearsal=p_rehearsal and revoked_at is null
      and expires_at > clock_timestamp() and (redeemed_at is not null or invite_until > clock_timestamp())) >= 40 then
    return jsonb_build_object('error','limit');
  end if;
  v_until := clock_timestamp()+interval '5 minutes';
  select least(clock_timestamp()+case when p_rehearsal then interval '2 hours' else interval '12 hours' end,
    case when p_rehearsal then clock_timestamp()+interval '2 hours' else ends_at+interval '1 hour' end)
    into v_expiry from public.events where id=p_event and published;
  if v_expiry is null or v_expiry <= clock_timestamp() then return jsonb_build_object('error','inactive'); end if;
  insert into public.entry_hall_guests(event_id,rehearsal,created_by,invite_hash,invite_until,expires_at)
    values(p_event,p_rehearsal,auth.uid(),p_hash,least(v_until,v_expiry),v_expiry) returning id into v_id;
  return jsonb_build_object('id',v_id,'until',least(v_until,v_expiry),'expires',v_expiry);
end $$;

-- The server alone can redeem a QR into a hashed session. One atomic UPDATE prevents reuse.
create or replace function public.entry_hall_guest_redeem(p_event uuid,p_invite text,p_session text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_hall_guests%rowtype;
begin
  if p_invite is null or p_invite !~ '^[0-9a-f]{64}$' or p_session is null or p_session !~ '^[0-9a-f]{64}$' then return jsonb_build_object('error','invalid'); end if;
  update public.entry_hall_guests set session_hash=p_session,redeemed_at=clock_timestamp(),seen_at=clock_timestamp()
  where event_id=p_event and invite_hash=p_invite and redeemed_at is null and revoked_at is null and invite_until>clock_timestamp()
    and expires_at>clock_timestamp() and public.entry_hall_active(event_id,rehearsal) returning * into g;
  if not found then return jsonb_build_object('error','expired'); end if;
  return jsonb_build_object('id',g.id,'rehearsal',g.rehearsal,'place',g.place,'count',0,'expires',g.expires_at);
end $$;

-- A guest may only count persons at their own chosen location; every operation is attributed.
-- The event determines the counting direction; emergency doors are departures only.
-- Guest response contains no scanner totals, capacity, ticket records or other staff information.
create or replace function public.entry_hall_guest_step(p_event uuid,p_session text,p_action text,p_place text,p_delta integer,p_op uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_hall_guests%rowtype; v_count integer; v_station text;
begin
  if p_session is null or p_session !~ '^[0-9a-f]{64}$' or p_action is null or p_action not in ('status','choose','tick','leave') then return jsonb_build_object('error','invalid'); end if;
  select * into g from public.entry_hall_guests where event_id=p_event and session_hash=p_session and redeemed_at is not null
    and revoked_at is null and expires_at>clock_timestamp() for update;
  if not found or not public.entry_hall_active(g.event_id,g.rehearsal) then return jsonb_build_object('error','expired'); end if;
  if p_action='leave' then
    update public.entry_hall_guests set revoked_at=clock_timestamp(),place=null where id=g.id;
    return jsonb_build_object('closed',true);
  end if;
  if p_action='choose' then
    if p_place is null or p_place not in ('entrance','exit','hall-a','hall-b','restaurant-side','restaurant','chillout') then return jsonb_build_object('error','invalid'); end if;
    -- The additional positions are only configured for the public DAS K event layout.
    if p_place not in ('entrance','exit') and p_event <> 'c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid then return jsonb_build_object('error','invalid'); end if;
    g.place:=p_place;
  elsif p_action='tick' then
    if g.place is null or p_place is distinct from g.place or p_op is null or p_delta is null or p_delta not in (-1,1,5) then return jsonb_build_object('error','invalid'); end if;
    if exists(select 1 from public.entry_hall_ticks where guest_id=g.id and guest_op=p_op and (guest_place is distinct from p_place or delta is distinct from p_delta)) then return jsonb_build_object('error','invalid'); end if;
    if not exists(select 1 from public.entry_hall_ticks where guest_id=g.id and guest_op=p_op) then
      select coalesce(sum(delta),0) into v_count from public.entry_hall_ticks where guest_id=g.id and guest_place=g.place;
      if v_count+p_delta<0 then return jsonb_build_object('error','invalid'); end if;
      v_station:=case when g.place='entrance' then 'band' else 'out' end;
      -- Uses the existing ledger, not a second total. The existing admin correction reads this same ledger.
      insert into public.entry_hall_ticks(event_id,rehearsal,user_id,station,delta,guest_id,guest_place,guest_op)
        values(g.event_id,g.rehearsal,null,v_station,p_delta,g.id,g.place,p_op);
    end if;
  end if;
  update public.entry_hall_guests set place=g.place,seen_at=clock_timestamp() where id=g.id;
  select coalesce(sum(delta),0) into v_count from public.entry_hall_ticks where guest_id=g.id and guest_place=g.place;
  return jsonb_build_object('id',g.id,'rehearsal',g.rehearsal,'place',g.place,'count',v_count,'expires',g.expires_at);
end $$;

create or replace function public.entry_hall_guest_list(p_event uuid,p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'place',place,'redeemed',redeemed_at is not null,'until',invite_until,
    'expires',expires_at,'active',seen_at>clock_timestamp()-interval '45 seconds','canRevoke',created_by=auth.uid() or public.is_admin()) order by created_at desc)
    from public.entry_hall_guests where event_id=p_event and rehearsal=p_rehearsal and revoked_at is null and expires_at>clock_timestamp()
    and (redeemed_at is not null or invite_until>clock_timestamp())),'[]'::jsonb);
end $$;

create or replace function public.entry_hall_guest_revoke(p_event uuid,p_rehearsal boolean,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  update public.entry_hall_guests set revoked_at=clock_timestamp(),place=null where id=p_id and event_id=p_event and rehearsal=p_rehearsal and revoked_at is null
    and (created_by=auth.uid() or public.is_admin());
  if not found then return jsonb_build_object('error','forbidden'); end if;
  return jsonb_build_object('ok',true);
end $$;

revoke all on function public.entry_hall_guest_invite(uuid,boolean,text),public.entry_hall_guest_list(uuid,boolean),public.entry_hall_guest_revoke(uuid,boolean,uuid) from public,anon,authenticated;
grant execute on function public.entry_hall_guest_invite(uuid,boolean,text),public.entry_hall_guest_list(uuid,boolean),public.entry_hall_guest_revoke(uuid,boolean,uuid) to authenticated;
revoke all on function public.entry_hall_guest_redeem(uuid,text,text),public.entry_hall_guest_step(uuid,text,text,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.entry_hall_guest_redeem(uuid,text,text),public.entry_hall_guest_step(uuid,text,text,text,integer,uuid) to service_role;

create or replace function public.entry_hall_state(p_event uuid, p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  h public.entry_hall%rowtype; s public.entry_hall_scans%rowtype; v_by text;
  v_band integer; v_out integer; v_sold integer; v_people jsonb; v_scans jsonb; v_raw integer;
begin
  select * into h from public.entry_hall where event_id = p_event and rehearsal = p_rehearsal;
  select * into s from public.entry_hall_scans where event_id = p_event and rehearsal = p_rehearsal order by id desc limit 1;
  select nickname into v_by from public.profiles where id = s.user_id;
  select coalesce(sum(delta) filter (where station = 'band'), 0), coalesce(sum(delta) filter (where station = 'out'), 0)
    into v_band, v_out from public.entry_hall_ticks where event_id = p_event and rehearsal = p_rehearsal;
  select coalesce(sum(persons), 0) into v_sold from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and voided_at is null;
  -- Alle, die zählen oder gezählt haben, mit ihren Summen
  select coalesce(jsonb_agg(jsonb_build_object('id', u.user_id, 'name', coalesce(p.nickname, '?'), 'station', c.station,
      'active', coalesce(c.seen_at > clock_timestamp() - interval '45 seconds', false),
      'band', coalesce(t.band, 0), 'out', coalesce(t.out, 0)) order by coalesce(p.nickname, '?')), '[]'::jsonb)
    into v_people
    from (select user_id from public.entry_hall_counters where event_id = p_event and rehearsal = p_rehearsal
          union select user_id from public.entry_hall_ticks where event_id = p_event and rehearsal = p_rehearsal and user_id is not null) u
    left join public.profiles p on p.id = u.user_id
    left join public.entry_hall_counters c on c.event_id = p_event and c.rehearsal = p_rehearsal and c.user_id = u.user_id
    left join (select user_id, sum(delta) filter (where station = 'band') band, sum(delta) filter (where station = 'out') out
               from public.entry_hall_ticks where event_id = p_event and rehearsal = p_rehearsal group by user_id) t on t.user_id = u.user_id;
  -- Guest records are separate identities, not user accounts or team roles.
  select v_people || coalesce(jsonb_agg(jsonb_build_object(
    'id',g.id,'name','Security ' || left(g.id::text,4),'station',case when g.place='entrance' then 'band' when g.place is not null then 'out' else null end,
    'place',g.place,'guest',true,
    'active',g.revoked_at is null and g.expires_at > clock_timestamp() and g.seen_at > clock_timestamp()-interval '45 seconds' and g.place is not null,
    'band',coalesce(t.band,0),'out',coalesce(t.out,0)) order by g.created_at),'[]'::jsonb) into v_people
  from public.entry_hall_guests g
  left join (select guest_id,sum(delta) filter(where station='band') band,sum(delta) filter(where station='out') out
    from public.entry_hall_ticks where event_id=p_event and rehearsal=p_rehearsal and guest_id is not null group by guest_id) t on t.guest_id=g.id
  where g.event_id=p_event and g.rehearsal=p_rehearsal and g.redeemed_at is not null;
  select coalesce(jsonb_agg(jsonb_build_object('scanned', x.scanned, 'at', x.at, 'by', coalesce(p.nickname, '?')) order by x.id desc), '[]'::jsonb)
    into v_scans
    from (select * from public.entry_hall_scans where event_id = p_event and rehearsal = p_rehearsal order by id desc limit 5) x
    left join public.profiles p on p.id = x.user_id;
  v_raw := coalesce(s.scanned, 0) + v_band - v_out + coalesce(h.correction, 0);
  return jsonb_build_object(
    'inside', greatest(0, v_raw), 'capacity', h.capacity, 'at', greatest(h.updated_at, s.at),
    'scanned', s.scanned, 'scannedAt', s.at, 'scannedBy', v_by,
    'band', v_band, 'out', v_out, 'correction', coalesce(h.correction, 0), 'sold', v_sold,
    'people', v_people, 'scans', v_scans, 'serverNow', clock_timestamp());
end;
$$;
revoke all on function public.entry_hall_state(uuid, boolean) from public, anon, authenticated;

create or replace function public.entry_rehearsal_cleanup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.rehearsal and not old.desk then
    delete from public.entry_hall where event_id = old.event_id and rehearsal;
    delete from public.entry_pause_reasons where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_counters where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_ticks where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_scans where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_guests where event_id = old.event_id and rehearsal;
  end if;
  return old;
end;
$$;
revoke all on function public.entry_rehearsal_cleanup() from public, anon, authenticated;

commit;
