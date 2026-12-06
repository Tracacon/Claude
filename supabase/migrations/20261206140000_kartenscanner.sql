-- Tracacon App: KI-Kartenscanner – Tagesgrenze für Scans.
-- Im SQL Editor von Supabase ausführen (nach 20261206130000_suchauftrag.sql). Darf auch mehrmals laufen.
--
-- Jeder Scan geht an die Bilderkennung von Cloudflare. Davon ist jeden Tag nur eine bestimmte
-- Menge kostenlos. Damit wir darunter bleiben, zählt die App die Scans:
--   * höchstens 30 Scans pro Mitglied und Tag
--   * höchstens 1000 Scans pro Tag für alle zusammen
-- Der Tag wechselt um Mitternacht deutscher Zeit. Gespeichert wird nur die Anzahl, kein Foto.

create table if not exists public.card_scans (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day     date not null,
  scans   integer not null default 0 check (scans >= 0),
  primary key (user_id, day)
);

create index if not exists card_scans_day_idx on public.card_scans (day);

alter table public.card_scans enable row level security;
-- Nur über die Funktionen unten erreichbar
revoke all on public.card_scans from anon, authenticated;

-- Einen Scan verbrauchen. Gibt zurück, wie viele Scans heute noch frei sind.
create or replace function public.claim_card_scan()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day  date := (now() at time zone 'Europe/Berlin')::date;
  v_used integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Alte Zählerstände braucht niemand mehr
  delete from public.card_scans where day < v_day - 7;

  select coalesce(sum(scans), 0) into v_used from public.card_scans where day = v_day;
  if v_used >= 1000 then
    raise exception 'scan_busy' using errcode = 'P0001';
  end if;

  v_used := null;
  insert into public.card_scans as c (user_id, day, scans)
  values (v_user, v_day, 1)
  on conflict (user_id, day) do update set scans = c.scans + 1
    where c.scans < 30
  returning c.scans into v_used;

  if v_used is null then
    raise exception 'scan_limit_reached' using errcode = 'P0001';
  end if;
  return 30 - v_used;
end;
$$;

-- Wie viele Scans habe ich heute noch?
create or replace function public.my_card_scans_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, 30 - coalesce((
    select scans from public.card_scans
     where user_id = auth.uid() and day = (now() at time zone 'Europe/Berlin')::date
  ), 0));
$$;

revoke all on function public.claim_card_scan() from public, anon;
grant execute on function public.claim_card_scan() to authenticated;
revoke all on function public.my_card_scans_left() from public, anon;
grant execute on function public.my_card_scans_left() to authenticated;
