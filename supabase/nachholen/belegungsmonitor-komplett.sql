-- BELEGUNGSMONITOR + WARTELISTE – sichere Nachhol-SQL für die Fehlermeldung P0001.
-- Eine Transaktion, vorhandene Zählstände, Scannerstände und Nummern bleiben erhalten.
-- Die alte, noch nicht in Zählstellen übernommene Belegung wird einmalig als Korrektur erhalten.
-- Voraussetzungen: Kassen-/Einlassbasis mit entry_hall, entry_numbers und desk_wait_claims.
-- Keine Probe zurücksetzen, kein Backfill historischer E-Einlässe, keine Freigabe.
-- Nur diese Datei ausführen, anschließend Oberfläche neu laden und frische Probe.
begin;
set local lock_timeout='5s';
do $$begin
 if to_regclass('public.entry_hall') is null or to_regclass('public.entry_numbers') is null
    or to_regclass('public.desk_wait_claims') is null or to_regclass('public.pos_tickets') is null then
  raise exception 'Die Kassen-/Einlassbasis fehlt: bitte die Tabellen entry_hall, entry_numbers, desk_wait_claims und pos_tickets prüfen.';
 end if;
end;$$;

-- ===== 20261225230000_hallenzaehler_stationen.sql =====
-- Hallenzähler mit Zählstellen (Entscheidung Daniel, 25.12.2026). Nach 20261225220000_einlass_ordnen.sql.
-- Belegung = gescannte Tickets (vom Team regelmäßig nachgetragen)
--          + Personen mit Bändchen am Eingang (Zählstelle „Bändchen“)
--          − Personen am Ausgang (Zählstelle „Ausgang“)
--          + Korrektur durch Admins.
-- Jedes Teammitglied wählt seine Zählstelle und zählt live, auch mehrere gleichzeitig. Jeder Tipp bleibt mit Konto gespeichert.
-- Der bisherige Zählerstand bleibt als Korrektur erhalten. Mehrfach ausführbar.
set local lock_timeout = '5s';
do $$
begin
  if to_regclass('public.entry_hall') is null or to_regprocedure('public.entry_hall_active(uuid,boolean)') is null then
    raise exception 'Zuerst 20261225220000_einlass_ordnen.sql anwenden.';
  end if;
end;
$$;

-- Bisheriger Stand wird zur Korrektur, damit nichts verloren geht
alter table public.entry_hall add column if not exists correction integer not null default 0;
update public.entry_hall set correction = correction + inside, inside = 0 where inside <> 0;

-- Wer zählt gerade wo? seen_at wird vom Gerät alle paar Sekunden aufgefrischt.
create table if not exists public.entry_hall_counters (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  station text not null check (station in ('band', 'out')),
  seen_at timestamptz not null default clock_timestamp(),
  primary key (event_id, rehearsal, user_id)
);
alter table public.entry_hall_counters enable row level security;
revoke all on public.entry_hall_counters from public, anon, authenticated;

-- Jeder Tipp einzeln: band = rein mit Bändchen, out = raus. delta negativ = vertippt.
create table if not exists public.entry_hall_ticks (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  user_id uuid references public.profiles(id) on delete set null,
  station text not null check (station in ('band', 'out')),
  delta integer not null check (delta between -10 and 10 and delta <> 0),
  at timestamptz not null default clock_timestamp()
);
create index if not exists entry_hall_ticks_event on public.entry_hall_ticks (event_id, rehearsal);
alter table public.entry_hall_ticks enable row level security;
revoke all on public.entry_hall_ticks from public, anon, authenticated;

-- Stand des Ticketscanners, jedes Nachtragen einzeln. Es gilt der neueste Eintrag.
create table if not exists public.entry_hall_scans (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  scanned integer not null check (scanned between 0 and 100000),
  user_id uuid references public.profiles(id) on delete set null,
  at timestamptz not null default clock_timestamp()
);
create index if not exists entry_hall_scans_event on public.entry_hall_scans (event_id, rehearsal, id desc);
alter table public.entry_hall_scans enable row level security;
revoke all on public.entry_hall_scans from public, anon, authenticated;

-- Alles für die Übersicht. Ohne Rechteprüfung, deshalb nicht freigegeben.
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

-- Lesen. me = eigenes Konto, mine = eigene Zählstelle.
create or replace function public.entry_hall_get(p_event uuid, p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  return public.entry_hall_state(p_event, p_rehearsal) || jsonb_build_object('me', auth.uid(), 'mine',
    (select station from public.entry_hall_counters where event_id = p_event and rehearsal = p_rehearsal and user_id = auth.uid()));
end;
$$;

-- Zählstelle wählen (band, out) oder verlassen (null). Das Gerät ruft es regelmäßig auf, damit alle sehen, wer gerade zählt.
create or replace function public.entry_hall_join(p_event uuid, p_rehearsal boolean, p_station text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or (p_station is not null and p_station not in ('band', 'out')) then return jsonb_build_object('error', 'invalid'); end if;
  if p_station is null then
    delete from public.entry_hall_counters where event_id = p_event and rehearsal = p_rehearsal and user_id = auth.uid();
  else
    if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
    insert into public.entry_hall_counters (event_id, rehearsal, user_id, station) values (p_event, p_rehearsal, auth.uid(), p_station)
      on conflict (event_id, rehearsal, user_id) do update set station = excluded.station, seen_at = clock_timestamp();
  end if;
  return public.entry_hall_get(p_event, p_rehearsal);
end;
$$;

-- Ein Tipp an der eigenen Zählstelle. delta −10 … 10, nicht 0.
create or replace function public.entry_hall_tick(p_event uuid, p_rehearsal boolean, p_station text, p_delta integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_station is null or p_station not in ('band', 'out') or p_delta is null or p_delta = 0 or p_delta not between -10 and 10 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_hall_ticks (event_id, rehearsal, user_id, station, delta) values (p_event, p_rehearsal, auth.uid(), p_station, p_delta);
  insert into public.entry_hall_counters (event_id, rehearsal, user_id, station) values (p_event, p_rehearsal, auth.uid(), p_station)
    on conflict (event_id, rehearsal, user_id) do update set station = excluded.station, seen_at = clock_timestamp();
  return public.entry_hall_get(p_event, p_rehearsal);
end;
$$;

-- Neuer Stand des Ticketscanners (Gesamtzahl gescannter Tickets, nicht der Zuwachs)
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

-- Admins: Belegung auf eine Zahl setzen (über die Korrektur) und Höchstzahl. p_capacity null = keine Höchstzahl.
-- Eine automatische Freigabe des Einlasses gibt es nicht: Die Zahl ist eine Schätzung, freigeben entscheidet ein Mensch.
create or replace function public.entry_hall_set(p_event uuid, p_rehearsal boolean, p_inside integer, p_capacity integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_now integer; v_fix integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_inside is null or p_inside not between 0 and 100000 or (p_capacity is not null and p_capacity not between 1 and 100000) then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_hall (event_id, rehearsal) values (p_event, p_rehearsal) on conflict do nothing;
  perform 1 from public.entry_hall where event_id = p_event and rehearsal = p_rehearsal for update;
  -- Belegung ohne Korrektur, ohne Untergrenze
  select coalesce((select scanned from public.entry_hall_scans where event_id = p_event and rehearsal = p_rehearsal order by id desc limit 1), 0)
    + coalesce((select sum(case station when 'band' then delta else -delta end) from public.entry_hall_ticks where event_id = p_event and rehearsal = p_rehearsal), 0)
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

-- Älterer Knopf (+1/−1 ohne Zählstelle), solange noch alte Seiten offen sind: rein = Bändchen, raus = Ausgang
create or replace function public.entry_hall_change(p_event uuid, p_rehearsal boolean, p_delta integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_delta is null or p_delta = 0 or p_delta not between -10 and 10 then return jsonb_build_object('error', 'invalid'); end if;
  return public.entry_hall_tick(p_event, p_rehearsal, case when p_delta > 0 then 'band' else 'out' end, abs(p_delta));
end;
$$;

revoke all on function public.entry_hall_get(uuid, boolean), public.entry_hall_join(uuid, boolean, text), public.entry_hall_tick(uuid, boolean, text, integer),
  public.entry_hall_scan(uuid, boolean, integer), public.entry_hall_set(uuid, boolean, integer, integer), public.entry_hall_change(uuid, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.entry_hall_get(uuid, boolean), public.entry_hall_join(uuid, boolean, text), public.entry_hall_tick(uuid, boolean, text, integer),
  public.entry_hall_scan(uuid, boolean, integer), public.entry_hall_set(uuid, boolean, integer, integer), public.entry_hall_change(uuid, boolean, integer)
  to authenticated;

-- Probe neu starten: auch Zählstellen, Tipps und Scannerstände der Probe weg
create or replace function public.entry_rehearsal_cleanup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.rehearsal and not old.desk then
    delete from public.entry_hall where event_id = old.event_id and rehearsal;
    delete from public.entry_pause_reasons where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_counters where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_ticks where event_id = old.event_id and rehearsal;
    delete from public.entry_hall_scans where event_id = old.event_id and rehearsal;
  end if;
  return old;
end;
$$;
revoke all on function public.entry_rehearsal_cleanup() from public, anon, authenticated;

-- Nachbesserung zu 20261225220000: Einlass einzelner Kassentickets landet jetzt wirklich im Protokoll
-- (die Prüfung suchte die Protokollfunktion mit zu wenigen Angaben und fand sie nie).
create or replace function public.pos_tickets_log() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.admitted_at is null and new.admitted_at is not null
    and to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1,$2,''einlass'',''ticket_admit'',$3,$4)'
      using new.event_id, new.rehearsal, new.sale_number, jsonb_build_object('ticket', new.code);
  end if;
  return new;
end;
$$;
revoke all on function public.pos_tickets_log() from public, anon, authenticated;


-- ===== 20261229100000_belegungsmonitor_gast.sql =====
-- Belegungsmonitor: one-time guest invitations for the counting interface only.
-- Existing totals remain: scanner total + unscanned wristband admissions - actual departures + admin corrections.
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


-- ===== 20270101020000_einlass_warteliste_verknuepft.sql =====
-- Gemeinsame E-Warteliste: pro Person kanonische Einlassnummer, pro Gruppe ein QR.
-- Kein Verkauf, keine Zahlung, keine Hallenzählung und keine Zutrittsfreigabe durch den QR.
set local lock_timeout='5s';
create table if not exists public.entry_wait_config(event_id uuid primary key references public.events(id) on delete cascade,enabled boolean not null default false);
create table if not exists public.entry_wait_groups(
 event_id uuid not null references public.events(id) on delete cascade,rehearsal boolean not null,
 request_id uuid not null, source text not null check(source in ('door','cash','sale','direct_cash')),
 desk_number integer,sale_number integer,persons int not null check(persons between 1 and 50),
 first_number integer,last_number integer, handoff_hash bytea,code_hash bytea,redeemed_at timestamptz,
 owner_id uuid references public.profiles(id) on delete set null, notify boolean not null default false,
 scan_code text not null default upper(replace(gen_random_uuid()::text,'-','')),
 warned_at timestamptz,warned_sent_at timestamptz,called_sent_at timestamptz, checked_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 primary key(event_id,rehearsal,request_id),unique(event_id,rehearsal,scan_code),
 check((first_number is null and last_number is null) or (first_number is not null and last_number=first_number+persons-1))
);
create unique index if not exists entry_wait_handoff_unique on public.entry_wait_groups(event_id,rehearsal,handoff_hash) where handoff_hash is not null;
create unique index if not exists entry_wait_private_unique on public.entry_wait_groups(event_id,rehearsal,code_hash) where code_hash is not null;
create unique index if not exists entry_wait_desk_once on public.entry_wait_groups(event_id,rehearsal,desk_number) where desk_number is not null;
create unique index if not exists entry_wait_sale_once on public.entry_wait_groups(event_id,rehearsal,sale_number) where sale_number is not null;
alter table public.entry_wait_config enable row level security;alter table public.entry_wait_groups enable row level security;
revoke all on public.entry_wait_config,public.entry_wait_groups from public,anon,authenticated;

create or replace function public.entry_wait_enabled(p_event uuid,p_rehearsal boolean) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select published and case when p_rehearsal then public.is_team() else coalesce((select enabled from public.entry_wait_config where event_id=p_event),false) end and (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at) from public.events where id=p_event),false)
$$;
create or replace function public.entry_wait_configure(p_event uuid,p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if p_enabled is null or not exists(select 1 from public.events where id=p_event and published) then return false;end if;
 insert into public.entry_wait_config(event_id,enabled) values(p_event,p_enabled) on conflict(event_id) do update set enabled=excluded.enabled;return true;
end;$$;
-- Interner Helfer: respektiert geschlossenen Einlass, verwendet identische Request-IDs wie entry_issue_many.
-- Bei offener, leerer Schlange entsteht keine unnötige E-Nummer. Bei laufender Schlange wird hinten angehängt.
create or replace function public.entry_wait_allocate(p_event uuid,p_rehearsal boolean,p_request uuid,p_count integer) returns jsonb language plpgsql set search_path='' as $$
declare q public.entry_queues%rowtype;a int;b int;n int;
begin
 select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 if not found then return null;end if;
 select min(number),max(number),count(*) into a,b,n from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and not desk and request_id in(select md5(p_request::text||':'||i)::uuid from generate_series(1,p_count)i);
 if n>0 then if n<>p_count or b-a+1<>p_count then raise exception 'entry_request_mismatch';end if;return jsonb_build_object('from',a,'to',b);end if;
 if q.closed or not coalesce(q.stop_until>clock_timestamp(),false) and q.issued<=q.admitted+q.missed then return null;end if;
 insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) select p_event,p_rehearsal,false,q.issued+i,md5(p_request::text||':'||i)::uuid from generate_series(1,p_count)i;
 update public.entry_queues set issued=q.issued+p_count where event_id=p_event and rehearsal=p_rehearsal and not desk;
 return jsonb_build_object('from',q.issued+1,'to',q.issued+p_count);
end;$$;

-- Ausgabe am Einlass: nur Admin, im bestehendem E-Nummernkreis; bei neuer Ausgabe alter ungenutzter Einmal-QR ungültig.
create or replace function public.entry_wait_issue(p_event uuid,p_rehearsal boolean,p_request uuid,p_handoff text,p_count integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;v jsonb;h bytea;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_request is null or p_handoff is null or p_handoff !~ '^[A-F0-9]{24}$' or p_count is null or p_count not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
 if found then if g.source<>'door' or g.handoff_hash is distinct from h or g.persons<>p_count then return jsonb_build_object('error','stale');end if;return jsonb_build_object('ok',true,'from',g.first_number,'to',g.last_number);end if;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,p_request,p_count);if v is null then return jsonb_build_object('error','not_stopped');end if;
 update public.entry_wait_groups set handoff_hash=null where event_id=p_event and rehearsal=p_rehearsal and source='door' and redeemed_at is null and handoff_hash is not null;
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,persons,first_number,last_number,handoff_hash,code_hash) values(p_event,p_rehearsal,p_request,'door',p_count,(v->>'from')::int,(v->>'to')::int,h,sha256(convert_to(gen_random_uuid()::text,'UTF8')));
 return jsonb_build_object('ok',true,'from',(v->>'from')::int,'to',(v->>'to')::int);
end;$$;

-- Barzahlung ist nur vom Team bestätigter Abschluss an der offenen Kasse. Beträge werden nicht gespeichert.
-- Sperrreihenfolge immer Eingang -> Kasse. Derselbe K-Abschluss bleibt idempotent.
create or replace function public.entry_wait_cash_paid(p_event uuid,p_rehearsal boolean,p_number integer,p_persons integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;r jsonb;v jsonb;req uuid;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) or p_number is null or p_number<1 or p_persons is null or p_persons not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and desk_number=p_number;
 if found then if g.source<>'cash' or g.persons<>p_persons then return jsonb_build_object('error','stale');end if;return jsonb_build_object('ok',true,'next',(select cash_number from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk),'entryFrom',g.first_number,'entryTo',g.last_number);end if;
 r:=public.pos_cash_open(p_event,p_rehearsal,p_number);if not coalesce((r->>'ok')::boolean,false) then return r;end if;
 req:=md5('cash:'||p_event::text||':'||p_rehearsal::text||':'||p_number::text)::uuid;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,req,p_persons);
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,desk_number,persons,first_number,last_number) values(p_event,p_rehearsal,req,'cash',p_number,p_persons,(v->>'from')::int,(v->>'to')::int);
 return r||jsonb_build_object('entryFrom',(v->>'from')::int,'entryTo',(v->>'to')::int);
end;$$;

-- Karte/Rehearsal: tatsächlichen bestehenden Verkauf verknüpfen; niemals Betrag oder Personenzahl vom Client glauben.
-- Identischer Request wie die bereits vorhandenen Einlassnummern des Verkaufs.
create or replace function public.entry_wait_sale_link(p_event uuid,p_rehearsal boolean,p_sale integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.pos_sales%rowtype;g public.entry_wait_groups%rowtype;v jsonb;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 select * into s from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and number=p_sale and voided_at is null;
 if not found or s.persons not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and sale_number=p_sale;
 if found then return jsonb_build_object('ok',true,'entryFrom',g.first_number,'entryTo',g.last_number);end if;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,s.request_id,s.persons);
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,desk_number,sale_number,persons,first_number,last_number) values(p_event,p_rehearsal,s.request_id,'sale',s.queue_number,s.number,s.persons,(v->>'from')::int,(v->>'to')::int);
 return jsonb_build_object('ok',true,'entryFrom',(v->>'from')::int,'entryTo',(v->>'to')::int);
end;$$;

-- Nummernlose Bar-Käufer: keine Buchung; nur wenn Eingang tatsächlich wartet, am Ende der Schlange einreihen.
create or replace function public.entry_wait_direct_cash(p_event uuid,p_rehearsal boolean,p_request uuid,p_handoff text,p_count integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;v jsonb;h bytea;ok boolean;door public.entry_queues%rowtype;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_request is null or p_handoff is null or p_handoff !~ '^[A-F0-9]{24}$' or p_count is null or p_count not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 if not p_rehearsal and to_regprocedure('public.kasse_access_ok(uuid,uuid)') is not null then execute 'select public.kasse_access_ok($1,$2)' into ok using auth.uid(),p_event;if not ok then raise exception 'kasse_locked' using errcode='42501';end if;end if;
 select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 h:=sha256(convert_to(p_handoff,'UTF8'));
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
 if found then if g.source<>'direct_cash' or g.persons<>p_count or g.handoff_hash<>h then return jsonb_build_object('error','stale');end if;return jsonb_build_object('ok',true,'from',g.first_number,'to',g.last_number,'hasPlace',true);end if;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,p_request,p_count);if v is null and door.event_id is not null and not door.closed then return jsonb_build_object('ok',true,'from',null,'to',null,'hasPlace',false);end if;
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,persons,first_number,last_number,handoff_hash,code_hash)values(p_event,p_rehearsal,p_request,'direct_cash',p_count,(v->>'from')::int,(v->>'to')::int,h,sha256(convert_to(gen_random_uuid()::text,'UTF8')));
 return jsonb_build_object('ok',true,'from',(v->>'from')::int,'to',(v->>'to')::int,'hasPlace',true);
end;$$;
-- Bezahlte Gruppen, die während einer vollständig geschlossenen Tür ankamen, erst bei passender Regie einreihen.
create or replace function public.entry_wait_reconcile(p_event uuid,p_rehearsal boolean) returns int language plpgsql security definer set search_path='' as $$
declare g record;v jsonb;n int:=0;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return 0;end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 for g in select * from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and source in ('cash','sale','direct_cash') and first_number is null and checked_at is null and not exists(select 1 from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.number=entry_wait_groups.sale_number and s.voided_at is not null) order by created_at for update loop
  v:=public.entry_wait_allocate(p_event,p_rehearsal,g.request_id,g.persons);
  if v is not null then update public.entry_wait_groups set first_number=(v->>'from')::int,last_number=(v->>'to')::int where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;n:=n+1;end if;
 end loop;return n;
end;$$;
-- Einmalige Übergabe an Gerät, private Code-Rotation (idempotenter Retry).
create or replace function public.entry_wait_redeem(p_event uuid,p_rehearsal boolean,p_handoff text,p_private text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;h bytea;secret bytea;
begin
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_handoff is null or p_private is null or p_handoff !~ '^[A-F0-9]{24}$' or p_private !~ '^[A-F0-9]{24}$' or p_handoff=p_private then return jsonb_build_object('error','invalid');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));secret:=sha256(convert_to(p_private,'UTF8'));
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and handoff_hash=h;
 if not found then return jsonb_build_object('error','invalid');end if;
 if g.redeemed_at is not null and g.code_hash<>secret then return jsonb_build_object('error','claimed');end if;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and handoff_hash=h for update;
 if not found or g.owner_id is not null and g.owner_id is distinct from auth.uid() then return jsonb_build_object('error','invalid');end if;
 if g.redeemed_at is not null then if g.code_hash<>secret then return jsonb_build_object('error','claimed');end if;
 else update public.entry_wait_groups set code_hash=secret,redeemed_at=clock_timestamp() where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;end if;
 return jsonb_build_object('ok',true);
end;$$;

-- Sicht auf kanonische E-Nummern ohne Änderung der Einlasszählung.
create or replace function public.entry_wait_view(g public.entry_wait_groups) returns jsonb language plpgsql stable set search_path='' as $$
declare q public.entry_queues%rowtype;ready int:=0;resolved int:=0;admitted int:=0;st text;paid boolean;
begin
 select * into q from public.entry_queues where event_id=g.event_id and rehearsal=g.rehearsal and not desk;
 paid:=g.source<>'door';
 if g.sale_number is not null and exists(select 1 from public.pos_sales where event_id=g.event_id and rehearsal=g.rehearsal and number=g.sale_number and voided_at is not null) then return jsonb_build_object('status','void','persons',g.persons,'paid',false,'from',g.first_number,'to',g.last_number,'ready',0,'admitted',0,'deskNumber',g.desk_number);end if;
 if g.first_number is not null then
  select count(*) filter(where n.admitted or n.missed_at_call is not null),count(*) filter(where n.admitted),count(*) filter(where not n.admitted and n.missed_at_call is null and n.number<=q.called_through) into resolved,admitted,ready from public.entry_numbers n where n.event_id=g.event_id and n.rehearsal=g.rehearsal and not n.desk and n.number between g.first_number and g.last_number;
 end if;
 st:=case when g.first_number is not null and resolved=g.persons then case when admitted=g.persons then 'finished' else 'resolved' end when q.event_id is null or q.closed or coalesce(q.stop_until>clock_timestamp(),false) then 'paused' when g.first_number is null and paid then 'paid_direct' when ready>0 then 'called' else 'waiting' end;
 return jsonb_build_object('status',st,'persons',g.persons,'paid',paid,'from',g.first_number,'to',g.last_number,'ready',case when st='called' then ready else 0 end,'admitted',admitted,'deskNumber',g.desk_number,'source',g.source,'checked',g.checked_at is not null);
end;$$;
-- Besucher: eigener E-Code oder der bereits verknüpfte K-Code. Kein Status eines fremden Kontos.
create or replace function public.entry_wait_status(p_event uuid,p_rehearsal boolean,p_source text,p_code text,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;c public.desk_wait_claims%rowtype;who uuid:=auth.uid();result jsonb;opt boolean;
begin
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_source not in ('entry','desk') or p_action not in ('read','bind','mute') or (p_code is not null and p_code !~ '^[A-F0-9]{24}$') then return jsonb_build_object('error','invalid');end if;
 if p_source='desk' then
  select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and cancelled_at is null and ((p_code is not null and code_hash=sha256(convert_to(p_code,'UTF8'))) or (p_code is null and owner_id=who)) order by number desc limit 1;
  if not found or c.owner_id is not null and c.owner_id is distinct from who then return jsonb_build_object('error','invalid');end if;
  select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and desk_number=c.number;
 else
  select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and ((p_code is not null and code_hash=sha256(convert_to(p_code,'UTF8'))) or (p_code is null and owner_id=who)) order by created_at desc limit 1;
 end if;
 if not found or g.request_id is null or g.owner_id is not null and g.owner_id is distinct from who then return jsonb_build_object('error','invalid');end if;
 if p_action<>'read' then
  select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id for update;
  if g.owner_id is not null and g.owner_id is distinct from who then return jsonb_build_object('error','invalid');end if;
  if p_rehearsal or who is null or not exists(select 1 from public.profiles where id=who and nickname is not null and age_confirmed_at is not null and terms_accepted_at is not null) then return jsonb_build_object('error','login');end if;
  if p_action='bind' then update public.entry_wait_groups set owner_id=who,notify=true where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;g.owner_id:=who;g.notify:=true;
  else update public.entry_wait_groups set owner_id=who,notify=false where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;g.owner_id:=who;g.notify:=false;end if;
 end if;
 opt:=case when g.owner_id is not null then g.notify else coalesce(c.notify,false) end;
 result:=public.entry_wait_view(g);
 return result||jsonb_build_object('scanCode',g.scan_code,'notify',opt,'at',clock_timestamp());
end;$$;
-- Nur Team-Prüfung, QR ist ausdrücklich KEIN Eintrittsticket, keine Mutation.
create or replace function public.entry_wait_scan(p_event uuid,p_rehearsal boolean,p_scan text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) or p_scan is null or p_scan !~ '^[A-F0-9]{32}$' then return jsonb_build_object('error','invalid');end if;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and scan_code=p_scan;
 if not found then return jsonb_build_object('error','invalid');end if;
 return public.entry_wait_view(g);
end;$$;
-- Angetroffen markieren nach separater Ticketprüfung. Kein Einlass, keine Hallen- oder E-Personenzählung.
create or replace function public.entry_wait_mark_checked(p_event uuid,p_rehearsal boolean,p_scan text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;v jsonb;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) or p_scan is null or p_scan !~ '^[A-F0-9]{32}$' then return jsonb_build_object('error','invalid');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and scan_code=p_scan for update;
 if not found then return jsonb_build_object('error','invalid');end if;
 v:=public.entry_wait_view(g);if v->>'status' not in ('called','paid_direct') then return jsonb_build_object('error','not_called');end if;
 update public.entry_wait_groups set checked_at=coalesce(checked_at,clock_timestamp()) where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;g.checked_at:=coalesce(g.checked_at,clock_timestamp());return public.entry_wait_view(g);
end;$$;
create or replace function public.entry_wait_summary(p_event uuid,p_rehearsal boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(x.v order by x.at) from (select public.entry_wait_view(g) v,created_at at from public.entry_wait_groups g where event_id=p_event and rehearsal=p_rehearsal and not (first_number is null and checked_at is not null) and public.entry_wait_view(g)->>'status' not in ('finished','resolved','void') order by created_at limit 100)x),'[]'::jsonb);
end;$$;
-- Manuelle Vorwarnung für nächste noch nicht aufgerufene Gruppe; niemals Freigabe.
create or replace function public.entry_wait_warn(p_event uuid,p_rehearsal boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare req uuid;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return false;end if;
 select g.request_id into req from public.entry_wait_groups g join public.entry_queues q on q.event_id=g.event_id and q.rehearsal=g.rehearsal and not q.desk where g.event_id=p_event and g.rehearsal=p_rehearsal and g.first_number>q.called_through and g.warned_at is null order by g.first_number limit 1 for update of g;
 if req is null then return false;end if;update public.entry_wait_groups set warned_at=clock_timestamp() where event_id=p_event and rehearsal=p_rehearsal and request_id=req;return true;
end;$$;
-- Service-only Push-Claim. Quellen der Einwilligung bleiben getrennt, nie Probe.
create or replace function public.entry_wait_push_claim(p_event uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r record;result jsonb:='[]'::jsonb;
begin
 if not public.entry_wait_enabled(p_event,false) then return result;end if;
 for r in select g.*,coalesce(g.owner_id,c.owner_id) recipient,public.entry_wait_view(g)->>'status' st from public.entry_wait_groups g left join public.desk_wait_claims c on c.event_id=g.event_id and c.rehearsal=g.rehearsal and c.desk and c.number=g.desk_number where g.event_id=p_event and not g.rehearsal and coalesce(case when g.owner_id is not null then g.notify else c.notify end,false) and coalesce(g.owner_id,c.owner_id) is not null and ((g.called_sent_at is null and public.entry_wait_view(g)->>'status'='called') or (g.warned_at>clock_timestamp()-interval '2 minutes' and g.warned_sent_at is null and public.entry_wait_view(g)->>'status' in ('paused','waiting'))) order by g.first_number limit 50 for update of g skip locked loop
  if r.st='called' then update public.entry_wait_groups set called_sent_at=clock_timestamp(),warned_sent_at=coalesce(warned_sent_at,clock_timestamp()) where event_id=p_event and not rehearsal and request_id=r.request_id;
  else update public.entry_wait_groups set warned_sent_at=clock_timestamp() where event_id=p_event and not rehearsal and request_id=r.request_id;end if;
  result:=result||jsonb_build_array(jsonb_build_object('owner',r.recipient,'from',r.first_number,'to',r.last_number,'desk',r.desk_number is not null,'kind',case when r.st='called' then 'called' else 'soon' end));
 end loop;return result;
end;$$;
create or replace function public.entry_wait_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin if old.rehearsal then delete from public.entry_wait_groups where event_id=old.event_id and rehearsal;end if;return old;end;$$;
drop trigger if exists entry_wait_cleanup on public.entry_queues;create trigger entry_wait_cleanup after delete on public.entry_queues for each row execute function public.entry_wait_cleanup();
create or replace function public.entry_wait_purge() returns int language plpgsql security definer set search_path='' as $$
declare n int;begin delete from public.entry_wait_groups g using public.events e where g.event_id=e.id and e.ends_at<clock_timestamp()-interval '1 hour';get diagnostics n=row_count;return n;end;$$;
do $$begin if to_regprocedure('cron.schedule(text,text,text)') is not null then execute 'select cron.schedule($1,$2,$3)' using 'tracacon-entry-wait-purge','*/15 * * * *','select public.entry_wait_purge()';end if;end;$$;
revoke all on function public.entry_wait_configure(uuid,boolean),public.entry_wait_reconcile(uuid,boolean),public.entry_wait_allocate(uuid,boolean,uuid,integer),public.entry_wait_issue(uuid,boolean,uuid,text,integer),public.entry_wait_cash_paid(uuid,boolean,integer,integer),public.entry_wait_sale_link(uuid,boolean,integer),public.entry_wait_direct_cash(uuid,boolean,uuid,text,integer),public.entry_wait_redeem(uuid,boolean,text,text),public.entry_wait_view(public.entry_wait_groups),public.entry_wait_status(uuid,boolean,text,text,text),public.entry_wait_scan(uuid,boolean,text),public.entry_wait_mark_checked(uuid,boolean,text),public.entry_wait_summary(uuid,boolean),public.entry_wait_warn(uuid,boolean),public.entry_wait_push_claim(uuid),public.entry_wait_enabled(uuid,boolean),public.entry_wait_cleanup(),public.entry_wait_purge() from public,anon,authenticated;
grant execute on function public.entry_wait_enabled(uuid,boolean),public.entry_wait_redeem(uuid,boolean,text,text),public.entry_wait_status(uuid,boolean,text,text,text) to anon,authenticated;
grant execute on function public.entry_wait_configure(uuid,boolean),public.entry_wait_reconcile(uuid,boolean),public.entry_wait_issue(uuid,boolean,uuid,text,integer),public.entry_wait_cash_paid(uuid,boolean,integer,integer),public.entry_wait_sale_link(uuid,boolean,integer),public.entry_wait_direct_cash(uuid,boolean,uuid,text,integer),public.entry_wait_scan(uuid,boolean,text),public.entry_wait_mark_checked(uuid,boolean,text),public.entry_wait_summary(uuid,boolean),public.entry_wait_warn(uuid,boolean) to authenticated;
grant execute on function public.entry_wait_push_claim(uuid),public.entry_wait_purge() to service_role;

-- ===== 20270101060000_belegung_warteliste.sql =====
-- Combine Eventim total, actual paid E-number admissions, non-scanner manual entries,
-- actual exits and admin correction. Includes the preceding scanner RPC repair.
-- No retroactive counts: prior admits may already have been manually ticked.
-- Start a fresh rehearsal after installation. No existing records are reset or modified.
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

-- Prüft die fertigen Bausteine vor dem Commit; keine Besucher-/Ticketdaten werden ausgegeben.
do $$begin
 if to_regclass('public.entry_hall_scans') is null or to_regclass('public.entry_hall_guests') is null
    or to_regclass('public.entry_wait_groups') is null or to_regclass('public.entry_hall_paid_admissions') is null
    or to_regprocedure('public.entry_hall_count_paid_admission()') is null
    or not exists(select 1 from pg_trigger where tgrelid='public.entry_numbers'::regclass
         and tgname='entry_hall_count_paid_admission' and tgenabled='O') then
  raise exception 'Belegungsmonitor-Nachholung unvollständig; nichts wird übernommen.';
 end if;
end;$$;
commit;
select 'Belegungsmonitor vollständig eingerichtet' as status;
