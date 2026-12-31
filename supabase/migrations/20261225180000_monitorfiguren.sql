-- Tracacon App: eigene Legetrick-Figuren auf den Messe-Monitoren.
-- Im SQL Editor von Supabase ausführen. Darf auch mehrmals laufen.
--
-- Ablauf: Ein Mitglied setzt freiwillig das Häkchen in „Meine Figur“. Das Team prüft Bild und Nickname.
-- Erst danach zeigt der Monitor die Figur. Häkchen weg = Eintrag samt Bild gelöscht.
-- Eine Woche nach dem Messe-Ende werden alle Einträge des Termins automatisch gelöscht.
begin;

create table if not exists public.monitor_figures (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.events (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  -- Nickname zum Zeitpunkt der Prüfung: spätere Änderungen erscheinen nicht ungeprüft
  name        text not null,
  -- Bild als Base64 (PNG oder WebP, höchstens etwa 75 KB)
  picture     text not null check (length(picture) between 40 and 100000 and picture ~ '^[A-Za-z0-9+/]+={0,2}$'),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  consent_at  timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  unique (event_id, user_id)
);
create index if not exists monitor_figures_status on public.monitor_figures (event_id, status);
alter table public.monitor_figures enable row level security;
revoke all on public.monitor_figures from public, anon, authenticated;

-- Aufräumen: läuft bei jedem Terminabgleich mit
create or replace function public.monitor_figures_cleanup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.monitor_figures f using public.events e
   where e.id = f.event_id and e.ends_at < now() - interval '7 days';
  return null;
end;
$$;
revoke all on function public.monitor_figures_cleanup() from public, anon, authenticated;
drop trigger if exists monitor_figures_cleanup on public.events;
create trigger monitor_figures_cleanup after insert or update on public.events
  for each statement execute function public.monitor_figures_cleanup();

-- Eigener Stand: null = kein Häkchen gesetzt, „closed“ = Termin vorbei oder nicht veröffentlicht
create or replace function public.monitor_figure_mine(p_event uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.events where id = p_event and published and ends_at > now()) then 'closed'
    else (select status from public.monitor_figures where event_id = p_event and user_id = auth.uid()) end;
$$;
revoke all on function public.monitor_figure_mine(uuid) from public, anon;
grant execute on function public.monitor_figure_mine(uuid) to authenticated;

create or replace function public.monitor_figure_submit(p_event uuid, p_picture text, p_consent boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_old public.monitor_figures;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select nickname into v_name from public.profiles where id = auth.uid();
  if v_name is null then raise exception 'onboarding_required' using errcode = '42501'; end if;
  if p_consent is distinct from true then return 'consent'; end if;
  if not exists (select 1 from public.events where id = p_event and published and ends_at > now()) then return 'closed'; end if;
  if p_picture is null or length(p_picture) not between 40 and 100000 or p_picture !~ '^[A-Za-z0-9+/]+={0,2}$' then return 'picture'; end if;
  select * into v_old from public.monitor_figures where event_id = p_event and user_id = auth.uid() for update;
  -- Dasselbe Bild muss nicht noch einmal geprüft werden
  if found and v_old.picture = p_picture and v_old.name = v_name then return v_old.status; end if;
  -- Neue Kennung je Bild: ein Monitor zeigt nie ein ungeprüftes Bild unter einer geprüften Adresse
  insert into public.monitor_figures as f (event_id, user_id, name, picture)
    values (p_event, auth.uid(), v_name, p_picture)
    on conflict (event_id, user_id) do update set id = gen_random_uuid(), name = excluded.name, picture = excluded.picture,
      status = 'pending', consent_at = now(), reviewed_by = null, reviewed_at = null;
  return 'pending';
end;
$$;
revoke all on function public.monitor_figure_submit(uuid, text, boolean) from public, anon;
grant execute on function public.monitor_figure_submit(uuid, text, boolean) to authenticated;

create or replace function public.monitor_figure_withdraw(p_event uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.monitor_figures where event_id = p_event and user_id = auth.uid();
$$;
revoke all on function public.monitor_figure_withdraw(uuid) from public, anon;
grant execute on function public.monitor_figure_withdraw(uuid) to authenticated;

-- Öffentlich wie der Monitor selbst: nur freigegebene Figuren eines laufenden oder kommenden Termins
create or replace function public.monitor_figures_shown(p_event uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.reviewed_at desc), '[]'::jsonb)
  from (
    select m.id, m.name, m.reviewed_at from public.monitor_figures m
      join public.events e on e.id = m.event_id and e.published and e.ends_at > now() - interval '3 hours'
     where m.event_id = p_event and m.status = 'approved'
     order by m.reviewed_at desc limit 150
  ) f;
$$;
revoke all on function public.monitor_figures_shown(uuid) from public;
grant execute on function public.monitor_figures_shown(uuid) to anon, authenticated;

-- Bild: freigegeben für alle, sonst nur fürs Team zur Prüfung
create or replace function public.monitor_figure_picture(p_figure uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.picture from public.monitor_figures m join public.events e on e.id = m.event_id
   where m.id = p_figure
     and ((m.status = 'approved' and e.published and e.ends_at > now() - interval '3 hours') or public.is_team());
$$;
revoke all on function public.monitor_figure_picture(uuid) from public;
grant execute on function public.monitor_figure_picture(uuid) to anon, authenticated;

create or replace function public.monitor_figures_team()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'status', m.status, 'event', e.name, 'consent_at', m.consent_at)
      order by (m.status = 'pending') desc, m.consent_at desc), '[]'::jsonb)
    from public.monitor_figures m join public.events e on e.id = m.event_id
    where e.ends_at > now() - interval '7 days');
end;
$$;
revoke all on function public.monitor_figures_team() from public, anon;
grant execute on function public.monitor_figures_team() to authenticated;

create or replace function public.monitor_figure_review(p_figure uuid, p_approve boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.monitor_figures set status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now() where id = p_figure and p_approve is not null;
  return found;
end;
$$;
revoke all on function public.monitor_figure_review(uuid, boolean) from public, anon;
grant execute on function public.monitor_figure_review(uuid, boolean) to authenticated;
commit;
