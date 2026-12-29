-- 50 zugelassene Scan-Versuche pro signiertem Browser je Messe, unabhängig vom regulären Gast-/Benutzerkonto.
-- Vor Aktivierung des Messe-Modus ausführen. Kein Event wird aktiviert und keine Zähler werden zurückgesetzt.
-- Neue Tabelle behält nur die zufällige Browserkennung und Anzahl; keine Fotos, IPs oder Kontodaten.
create table if not exists public.messe_scan_guest_usage (
  event_id uuid not null references public.messe_scan_events(event_id) on delete cascade,
  guest_hash text not null check (guest_hash ~ '^[0-9a-f]{64}$'),
  used integer not null check (used between 1 and 50),
  primary key (event_id, guest_hash)
);
alter table public.messe_scan_guest_usage enable row level security;
revoke all on public.messe_scan_guest_usage from public, anon, authenticated;
-- Alte Zähler sind nach drei Minuten nicht vollständig rekonstruierbar: nur vor erster Nutzung umstellen.
-- Eine Wiederholung nach Benutzung mit dieser Migration ist zulässig (Summen stimmen überein).
do $$ begin
  if exists(select 1 from public.messe_scan_events m where m.scans <> coalesce((select sum(g.used) from public.messe_scan_guest_usage g where g.event_id=m.event_id),0)) then
    raise exception 'Messe-Scan-Zähler nicht vollständig rekonstruierbar; Migration vor Aktivierung ausführen.';
  end if;
end $$;

create or replace function public.messe_scan_left(p_event uuid,p_guest text)
returns integer language sql stable security definer set search_path = '' as $$
  select case when p_guest ~ '^[0-9a-f]{64}$' and public.messe_scan_active(p_event)
    then greatest(0, 50-coalesce((select used from public.messe_scan_guest_usage where event_id=p_event and guest_hash=p_guest),0))
    else null end;
$$;

-- Bestehende RPC bleibt abwärtskompatibel; unter demselben Event-Lock zählt sie auch den Browser.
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
  if coalesce((select used from public.messe_scan_guest_usage where event_id=p_event and guest_hash=p_guest),0) >= 50 then return 'guest_empty'; end if;
  -- Nur kurze technische Kennungen für die rollierende Prüfung behalten. Summenzähler sind separat.
  delete from public.messe_scan_attempts where event_id=p_event and created_at < t - interval '3 minutes';
  if exists(select 1 from public.messe_scan_attempts where event_id=p_event and attempt_id=p_attempt) then return 'busy'; end if;
  if (select count(*) from public.messe_scan_attempts where event_id=p_event and created_at > t - interval '60 seconds') >= 600 then return 'busy'; end if;
  if exists(select 1 from public.messe_scan_attempts where event_id=p_event and guest_hash=p_guest and created_at > t - interval '2 seconds') then return 'busy'; end if;
  insert into public.messe_scan_attempts(event_id,attempt_id,guest_hash,created_at) values(p_event,p_attempt,p_guest,t);
  insert into public.messe_scan_guest_usage as g(event_id,guest_hash,used) values(p_event,p_guest,1)
  on conflict(event_id,guest_hash) do update set used=g.used+1;
  update public.messe_scan_events set scans=scans+1 where event_id=p_event;
  return 'ok';
end; $$;

-- Der neue Worker erhält Zulassung und verbleibende Versuche in einer Transaktion ohne zusätzliche Netzwerk-RPC.
create or replace function public.claim_messe_scan_with_left(p_event uuid,p_guest text,p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare outcome text; remaining integer;
begin
  outcome := public.claim_messe_scan(p_event,p_guest,p_attempt);
  if outcome in ('ok','guest_empty') then remaining := public.messe_scan_left(p_event,p_guest); end if;
  return jsonb_build_object('status',outcome,'left',remaining);
end; $$;
revoke all on function public.messe_scan_left(uuid,text), public.claim_messe_scan_with_left(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.messe_scan_left(uuid,text), public.claim_messe_scan_with_left(uuid,text,uuid) to service_role;
