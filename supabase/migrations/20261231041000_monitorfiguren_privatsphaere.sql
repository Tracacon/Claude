-- Einlassdaten bleiben öffentlich; Gastfiguren nur auf autorisierten Monitoren.
begin;
create or replace function public.monitor_figures_shown(p_event uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.reviewed_at desc), '[]'::jsonb)
  from (
    select m.id, m.name, m.reviewed_at from public.monitor_figures m
      join public.events e on e.id = m.event_id and e.published and e.starts_at <= now() and e.ends_at > now()
     where public.is_team() and m.event_id = p_event and m.status = 'approved'
     order by m.reviewed_at desc limit 150
  ) f;
$$;
revoke all on function public.monitor_figures_shown(uuid) from public, anon, authenticated;
grant execute on function public.monitor_figures_shown(uuid) to authenticated;

-- Moderation bleibt für Team/Admin möglich, aber nur innerhalb der Aufbewahrungsfrist.
create or replace function public.monitor_figure_picture(p_figure uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.picture from public.monitor_figures m join public.events e on e.id = m.event_id
   where m.id = p_figure and public.is_team() and e.ends_at > now() - interval '7 days';
$$;
revoke all on function public.monitor_figure_picture(uuid) from public, anon, authenticated;
grant execute on function public.monitor_figure_picture(uuid) to authenticated;

-- Monitorbild: genau das angegebene aktive Event, nur freigegebene Figuren.
create or replace function public.monitor_figure_picture_display(p_event uuid,p_figure uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.picture from public.monitor_figures m join public.events e on e.id = m.event_id
   where m.id = p_figure and m.event_id = p_event and public.is_team() and m.status = 'approved'
     and e.published and e.starts_at <= now() and e.ends_at > now();
$$;
revoke all on function public.monitor_figure_picture_display(uuid,uuid) from public, anon, authenticated;
grant execute on function public.monitor_figure_picture_display(uuid,uuid) to authenticated;

-- Löschroutine ohne Terminabgleich aufrufbar. Nur Owner und Service-Rolle.
create or replace function public.monitor_figures_purge_expired()
returns void language sql security definer set search_path = '' as $$
  delete from public.monitor_figures f using public.events e
  where e.id = f.event_id and e.ends_at <= now() - interval '7 days';
$$;
revoke all on function public.monitor_figures_purge_expired() from public, anon, authenticated;
grant execute on function public.monitor_figures_purge_expired() to service_role;
create or replace function public.monitor_figures_cleanup()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.monitor_figures_purge_expired();
  return null;
end;
$$;
-- Benannter Job wird bei erneutem Ausführen aktualisiert, nicht verdoppelt.
-- Fehlt pg_cron, muss Job vor Aktivierung der Gastfiguren eingerichtet werden.
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    execute 'select cron.schedule($1,$2,$3)' using 'tracacon-monitorfiguren-purge','*/15 * * * *','select public.monitor_figures_purge_expired()';
  else
    raise notice 'Monitorfiguren: pg_cron fehlt; Löschjob vor Aktivierung einrichten.';
  end if;
end;
$$;
commit;
