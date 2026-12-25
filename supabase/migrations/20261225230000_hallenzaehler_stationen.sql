-- Hallenzähler mit Zählstellen (Entscheidung Daniel, 25.12.2026). Nach 20261225220000_einlass_ordnen.sql.
-- Belegung = gescannte Tickets (vom Team regelmäßig nachgetragen)
--          + Personen mit Bändchen am Eingang (Zählstelle „Bändchen“)
--          − Personen am Ausgang (Zählstelle „Ausgang“)
--          + Korrektur durch Admins.
-- Jedes Teammitglied wählt seine Zählstelle und zählt live, auch mehrere gleichzeitig. Jeder Tipp bleibt mit Konto gespeichert.
-- Der bisherige Zählerstand bleibt als Korrektur erhalten. Mehrfach ausführbar.
begin;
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

commit;
