-- Combine Eventim total, actual paid E-number admissions, non-scanner manual entries,
-- actual exits and admin correction. Includes the preceding scanner RPC repair.
-- No retroactive counts: prior admits may already have been manually ticked.
-- Start a fresh rehearsal after installation. No existing records are reset or modified.
begin;
set local lock_timeout='5s';
do $$begin
 if to_regclass('public.entry_hall_scans') is null or to_regclass('public.entry_hall_guests') is null or to_regclass('public.entry_wait_groups') is null then
  raise exception 'First apply 20261225230000_hallenzaehler_stationen.sql and 20261229100000_belegungsmonitor_gast.sql and 20270101020000_einlass_warteliste_verknuepft.sql';
 end if;
end;$$;

-- Only the transition from not admitted to actually admitted counts a paid E-person.
-- Keep it after the privacy cleanup of temporary waitlist links, and remove it when
-- its canonical E-number is deleted in a rehearsal reset (FK cascade).
create table if not exists public.entry_hall_paid_admissions (
 event_id uuid not null,
 rehearsal boolean not null,
 desk boolean not null default false check(not desk),
 number integer not null,
 counted_at timestamptz not null default clock_timestamp(),
 primary key(event_id,rehearsal,desk,number),
 foreign key(event_id,rehearsal,desk,number) references public.entry_numbers(event_id,rehearsal,desk,number) on delete cascade
);
alter table public.entry_hall_paid_admissions enable row level security;
revoke all on public.entry_hall_paid_admissions from public,anon,authenticated;

create or replace function public.entry_hall_count_paid_admission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.admitted and not old.admitted and not new.desk and exists (
   select 1 from public.entry_wait_groups g where g.event_id=new.event_id and g.rehearsal=new.rehearsal
     and g.source in ('cash','sale','direct_cash') and new.number between g.first_number and g.last_number
 ) then
   insert into public.entry_hall_paid_admissions(event_id,rehearsal,number)
     values(new.event_id,new.rehearsal,new.number) on conflict do nothing;
 end if;
 return new;
end;$$;
revoke all on function public.entry_hall_count_paid_admission() from public,anon,authenticated;
drop trigger if exists entry_hall_count_paid_admission on public.entry_numbers;
create trigger entry_hall_count_paid_admission after update of admitted on public.entry_numbers
 for each row when (new.admitted and not old.admitted) execute function public.entry_hall_count_paid_admission();

create or replace function public.entry_hall_state(p_event uuid, p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  h public.entry_hall%rowtype; s public.entry_hall_scans%rowtype; v_by text;
  v_band integer; v_out integer; v_sold integer; v_paid integer; v_people jsonb; v_scans jsonb; v_raw integer;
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
  select count(*) into v_paid from public.entry_hall_paid_admissions where event_id=p_event and rehearsal=p_rehearsal;
  v_raw := coalesce(s.scanned, 0) + v_band + v_paid - v_out + coalesce(h.correction, 0);
  return jsonb_build_object(
    'inside', greatest(0, v_raw), 'capacity', h.capacity, 'at', greatest(h.updated_at, s.at),
    'scanned', s.scanned, 'scannedAt', s.at, 'scannedBy', v_by,
    'band', v_band, 'paidWait', v_paid, 'out', v_out, 'correction', coalesce(h.correction, 0), 'sold', v_sold,
    'people', v_people, 'scans', v_scans, 'serverNow', clock_timestamp());
end;
$$;

create or replace function public.entry_hall_get(p_event uuid, p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  return public.entry_hall_state(p_event, p_rehearsal) || jsonb_build_object('me', auth.uid(), 'mine',
    (select station from public.entry_hall_counters where event_id = p_event and rehearsal = p_rehearsal and user_id = auth.uid()));
end;
$$;

create or replace function public.entry_hall_scan(p_event uuid, p_rehearsal boolean, p_scanned integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_scanned is null or p_scanned not between 0 and 100000 then return jsonb_build_object('error', 'invalid'); end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_hall_scans (event_id, rehearsal, scanned, user_id) values (p_event, p_rehearsal, p_scanned, auth.uid());
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1,$2,''einlass'',''hall_scan'',$3,''{}''::jsonb)' using p_event, p_rehearsal, p_scanned;
  end if;
  return public.entry_hall_get(p_event, p_rehearsal);
end;
$$;

create or replace function public.entry_hall_set(p_event uuid, p_rehearsal boolean, p_inside integer, p_capacity integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_now integer; v_fix integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or (p_inside is not null and p_inside not between 0 and 100000) or (p_capacity is not null and p_capacity not between 1 and 100000) then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_hall (event_id, rehearsal) values (p_event, p_rehearsal) on conflict do nothing;
  perform 1 from public.entry_hall where event_id = p_event and rehearsal = p_rehearsal for update;
  -- A capacity-only change must never convert a stale visible occupancy into
  -- a negative correction that cancels tickets scanned in the meantime.
  if p_inside is null then
    update public.entry_hall set capacity = p_capacity, updated_at = clock_timestamp()
      where event_id = p_event and rehearsal = p_rehearsal;
    if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
      v_now := (public.entry_hall_state(p_event,p_rehearsal)->>'inside')::integer;
      execute 'select public.staff_log_add($1,$2,''einlass'',''hall_fix'',$3,$4)'
        using p_event,p_rehearsal,v_now,jsonb_build_object('capacity',p_capacity,'capacityOnly',true);
    end if;
    return public.entry_hall_get(p_event, p_rehearsal);
  end if;
  -- Belegung ohne Korrektur, ohne Untergrenze
  select coalesce((select scanned from public.entry_hall_scans where event_id = p_event and rehearsal = p_rehearsal order by id desc limit 1), 0)
    + coalesce((select sum(case station when 'band' then delta else -delta end) from public.entry_hall_ticks where event_id = p_event and rehearsal = p_rehearsal), 0)
    + (select count(*) from public.entry_hall_paid_admissions where event_id=p_event and rehearsal=p_rehearsal)
    into v_now;
  -- Zahl ändern nur mit frischem Scannerstand (unter 10 Minuten). Sonst würde eine Korrektur noch nicht erfasste Scans
  -- ausgleichen, und beim nächsten Nachtragen zählten sie doppelt. Nur die Höchstzahl ändern geht immer.
  select correction into v_fix from public.entry_hall where event_id = p_event and rehearsal = p_rehearsal;
  if p_inside <> greatest(0, v_now + v_fix) and not exists (select 1 from public.entry_hall_scans
      where event_id = p_event and rehearsal = p_rehearsal and at > clock_timestamp() - interval '10 minutes') then
    return jsonb_build_object('error', 'scan_old');
  end if;
  if p_inside = greatest(0, v_now + v_fix) then p_inside := v_now + v_fix; end if;
  v_fix := p_inside - v_now;
  update public.entry_hall set correction = v_fix, capacity = p_capacity, updated_at = clock_timestamp()
    where event_id = p_event and rehearsal = p_rehearsal;
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1,$2,''einlass'',''hall_fix'',$3,$4)' using p_event, p_rehearsal, p_inside, jsonb_build_object('capacity', p_capacity);
  end if;
  return public.entry_hall_get(p_event, p_rehearsal);
end;
$$;

create or replace function public.entry_hall_change(p_event uuid, p_rehearsal boolean, p_delta integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_delta is null or p_delta = 0 or p_delta not between -10 and 10 then return jsonb_build_object('error', 'invalid'); end if;
  return public.entry_hall_tick(p_event, p_rehearsal, case when p_delta > 0 then 'band' else 'out' end, abs(p_delta));
end;
$$;
revoke all on function public.entry_hall_state(uuid,boolean) from public,anon,authenticated;
revoke all on function public.entry_hall_get(uuid,boolean),public.entry_hall_scan(uuid,boolean,integer),
 public.entry_hall_set(uuid,boolean,integer,integer),public.entry_hall_change(uuid,boolean,integer) from public,anon,authenticated;
grant execute on function public.entry_hall_get(uuid,boolean),public.entry_hall_scan(uuid,boolean,integer),
 public.entry_hall_set(uuid,boolean,integer,integer),public.entry_hall_change(uuid,boolean,integer) to authenticated;
commit;
