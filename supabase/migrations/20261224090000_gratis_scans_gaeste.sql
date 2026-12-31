-- Tracacon App: 10 Gratis-Scans im Preis-Check ohne Konto (Einstieg über QR-Code: /preis).
-- Im Supabase SQL Editor die vollständige Datei ausführen. Darf mehrmals laufen.
--
-- * Jeder Browser bekommt 10 Scans. Gespeichert wird nur ein Prüfwert der zufälligen Browser-Kennung, kein Name.
-- * Nicht erkannte Karten kosten nichts, höchstens 30 Versuche je Browser.
-- * Kostenschutz: höchstens 3000 Gast-Scans am Tag für alle zusammen. Je Internetanschluss 50 am Tag,
--   an Messetagen (veröffentlichter Termin läuft heute) 1500, weil sich dort viele Handys einen Anschluss teilen. Unabhängig von der Tagesgrenze der Mitglieder.
-- * Mitglieder behalten ihr Scan-Guthaben unverändert (50 zum Start usw.).
-- Nur der Server der App darf diese Tabellen und Funktionen benutzen.
begin;

create table if not exists public.guest_scans (
  guest_hash text primary key check (guest_hash ~ '^[0-9a-f]{64}$'),
  used       integer not null default 0 check (used between 0 and 10),
  attempts   integer not null default 0 check (attempts >= 0),
  last_at    timestamptz not null default now()
);
create index if not exists guest_scans_last_at on public.guest_scans (last_at);

-- network = '' zählt alle zusammen, sonst ein täglich wechselnder Prüfwert des Internetanschlusses
create table if not exists public.guest_scan_days (
  day     date not null,
  network text not null check (network = '' or network ~ '^[0-9a-f]{64}$'),
  scans   integer not null default 0 check (scans >= 0),
  primary key (day, network)
);

alter table public.guest_scans enable row level security;
alter table public.guest_scan_days enable row level security;
revoke all on public.guest_scans from anon, authenticated;
revoke all on public.guest_scan_days from anon, authenticated;

-- Wie viele Gratis-Scans hat dieser Browser noch? null = noch keine Kennung, also alle.
create or replace function public.guest_scans_left(p_guest text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select case when g.attempts >= 30 then 0 else 10 - g.used end
    from public.guest_scans g where g.guest_hash = p_guest), 10);
$$;

-- Einen Gratis-Scan zählen. Gibt zurück, wie viele danach übrig sind.
create or replace function public.claim_guest_scan(p_guest text, p_network text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Europe/Berlin')::date;
  v_left integer;
  v_count integer;
  v_network_max integer := 50;
begin
  if p_guest is null or p_guest !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_guest' using errcode = '22023';
  end if;

  delete from public.guest_scan_days where day < v_day - 1;
  delete from public.guest_scans where last_at < now() - interval '180 days';

  insert into public.guest_scans as g (guest_hash, used, attempts) values (p_guest, 1, 1)
  on conflict (guest_hash) do update
    set used = g.used + 1, attempts = g.attempts + 1, last_at = now()
    where g.used < 10 and g.attempts < 30
  returning 10 - g.used into v_left;
  if v_left is null then
    raise exception 'guest_scan_empty' using errcode = 'P0001';
  end if;

  if p_network ~ '^[0-9a-f]{64}$' then
    if exists (select 1 from public.events e
      where e.published
        and v_day between (e.starts_at at time zone 'Europe/Berlin')::date and (e.ends_at at time zone 'Europe/Berlin')::date) then
      v_network_max := 1500;
    end if;
    insert into public.guest_scan_days as d (day, network, scans) values (v_day, p_network, 1)
    on conflict (day, network) do update set scans = d.scans + 1 where d.scans < v_network_max
    returning d.scans into v_count;
    if v_count is null then
      raise exception 'guest_scan_busy' using errcode = 'P0001';
    end if;
    v_count := null;
  end if;

  insert into public.guest_scan_days as d (day, network, scans) values (v_day, '', 1)
  on conflict (day, network) do update set scans = d.scans + 1 where d.scans < 3000
  returning d.scans into v_count;
  if v_count is null then
    raise exception 'guest_scan_busy' using errcode = 'P0001';
  end if;
  return v_left;
end;
$$;

-- Karte nicht erkannt: Scan zurückgeben. Der Versuch und die Tagesgrenzen zählen weiter.
create or replace function public.refund_guest_scan(p_guest text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.guest_scans set used = greatest(0, used - 1) where guest_hash = p_guest;
  return public.guest_scans_left(p_guest);
end;
$$;

revoke all on function public.guest_scans_left(text) from public, anon, authenticated;
revoke all on function public.claim_guest_scan(text, text) from public, anon, authenticated;
revoke all on function public.refund_guest_scan(text) from public, anon, authenticated;
grant execute on function public.guest_scans_left(text) to service_role;
grant execute on function public.claim_guest_scan(text, text) to service_role;
grant execute on function public.refund_guest_scan(text) to service_role;

commit;
