-- Zeitlich begrenzter Messe-Preischeck. Keine Aktivierung durch diese Migration.
-- Alle Zähler und Zugangsschlüssel sind ausschließlich über service_role erreichbar.
create table if not exists public.messe_scan_events (
  event_id uuid primary key references public.events(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  opens_at timestamptz not null,
  closes_at timestamptz not null check (closes_at > opens_at),
  enabled boolean not null default false,
  scan_max integer not null default 25000 check (scan_max between 1 and 50000),
  ai_max integer not null default 20000 check (ai_max between 2 and 50000),
  scans integer not null default 0 check (scans >= 0),
  ai_calls integer not null default 0 check (ai_calls >= 0)
);
create table if not exists public.messe_scan_attempts (
  event_id uuid not null references public.messe_scan_events(event_id) on delete cascade,
  attempt_id uuid not null,
  guest_hash text not null check (guest_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  ai_at timestamptz,
  ai_calls integer not null default 0 check (ai_calls between 0 and 2),
  primary key (event_id, attempt_id)
);
create index if not exists messe_scan_attempt_time on public.messe_scan_attempts(event_id, created_at);
create index if not exists messe_scan_guest_time on public.messe_scan_attempts(event_id, guest_hash, created_at);
create index if not exists messe_scan_ai_time on public.messe_scan_attempts(event_id, ai_at) where ai_at is not null;
alter table public.messe_scan_events enable row level security;
alter table public.messe_scan_attempts enable row level security;
revoke all on public.messe_scan_events, public.messe_scan_attempts from public, anon, authenticated;

-- Nur ein tatsächlich veröffentlichter, derzeit freigeschalteter Veranstaltungstermin.
-- Code wird als Hash übergeben; es werden keine Fotos oder IP-Adressen gespeichert.
create or replace function public.messe_scan_access(p_code_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('event_id', m.event_id, 'closes_at', m.closes_at)
  from public.messe_scan_events m join public.events e on e.id = m.event_id
  where m.code_hash = p_code_hash and m.enabled and e.published
    and now() >= greatest(m.opens_at, e.starts_at) and now() < least(m.closes_at, e.ends_at);
$$;
create or replace function public.messe_scan_active(p_event uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.messe_scan_events m join public.events e on e.id=m.event_id
    where m.event_id=p_event and m.enabled and e.published
      and now() >= greatest(m.opens_at,e.starts_at) and now() < least(m.closes_at,e.ends_at));
$$;

-- Vor JEDEM kostenpflichtigen Aufruf. Der kurze Event-Lock serialisiert ausschließlich
-- die Zulassung, nicht Bilderkennung/HTTP. Rollierende 60 Sekunden, nicht Kalender-Minuten.
create or replace function public.claim_messe_scan(p_event uuid, p_guest text, p_attempt uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.messe_scan_events%rowtype; t timestamptz;
begin
  if p_guest is null or p_guest !~ '^[0-9a-f]{64}$' or p_attempt is null then return 'closed'; end if;
  select * into m from public.messe_scan_events where event_id=p_event for update;
  if not found or not public.messe_scan_active(p_event) then return 'closed'; end if;
  t := clock_timestamp();
  -- Auch nach einer Lock-Wartezeit keine neue Arbeit nach Ende zulassen.
  if t >= m.closes_at or not exists(select 1 from public.events e where e.id=p_event and e.published and t>=e.starts_at and t<e.ends_at) then return 'closed'; end if;
  if m.scans >= m.scan_max then return 'full'; end if;
  -- Nur kurze technische Kennungen für die rollierende Prüfung behalten. Summenzähler sind separat.
  delete from public.messe_scan_attempts where event_id=p_event and created_at < t - interval '3 minutes';
  if exists(select 1 from public.messe_scan_attempts where event_id=p_event and attempt_id=p_attempt) then return 'busy'; end if;
  if (select count(*) from public.messe_scan_attempts where event_id=p_event and created_at > t - interval '60 seconds') >= 600 then return 'busy'; end if;
  if exists(select 1 from public.messe_scan_attempts where event_id=p_event and guest_hash=p_guest and created_at > t - interval '2 seconds') then return 'busy'; end if;
  insert into public.messe_scan_attempts(event_id,attempt_id,guest_hash,created_at) values(p_event,p_attempt,p_guest,t);
  update public.messe_scan_events set scans=scans+1 where event_id=p_event;
  return 'ok';
end; $$;

-- Nur einmal je zugelassenem Versuch, maximal 2 Anfragen für Ganzbild und Kartenrand.
-- Freiraum zu 300 Aufrufen/min für den normalen Scanner, keine automatische Wiederholung.
create or replace function public.claim_messe_scan_ai(p_event uuid, p_guest text, p_attempt uuid, p_calls integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare m public.messe_scan_events%rowtype; t timestamptz;
begin
  if p_calls is null or p_calls not between 1 and 2 then return false; end if;
  select * into m from public.messe_scan_events where event_id=p_event for update;
  if not found or not public.messe_scan_active(p_event) then return false; end if;
  t := clock_timestamp();
  if t >= m.closes_at or not exists(select 1 from public.events e where e.id=p_event and e.published and t>=e.starts_at and t<e.ends_at) then return false; end if;
  if m.ai_calls + p_calls > m.ai_max then return false; end if;
  if coalesce((select sum(ai_calls) from public.messe_scan_attempts where event_id=p_event and ai_at > t - interval '60 seconds'),0) + p_calls > 240 then return false; end if;
  update public.messe_scan_attempts set ai_at=t, ai_calls=p_calls
    where event_id=p_event and attempt_id=p_attempt and guest_hash=p_guest and ai_at is null and created_at > t - interval '2 minutes';
  if not found then return false; end if;
  update public.messe_scan_events set ai_calls=ai_calls+p_calls where event_id=p_event;
  return true;
end; $$;

revoke all on function public.messe_scan_access(text), public.messe_scan_active(uuid), public.claim_messe_scan(uuid,text,uuid), public.claim_messe_scan_ai(uuid,text,uuid,integer) from public, anon, authenticated;
grant execute on function public.messe_scan_access(text), public.messe_scan_active(uuid), public.claim_messe_scan(uuid,text,uuid), public.claim_messe_scan_ai(uuid,text,uuid,integer) to service_role;
