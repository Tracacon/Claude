-- Scanner-Messung (GitHub-Ablauf) liest Rückmeldungen mit Testfotos.
-- Der geheime Schlüssel (service_role) hat keine direkten Tabellenrechte, deshalb eine eigene Lesefunktion.
create or replace function public.scan_feedback_for_measurement(p_limit integer)
returns table (id bigint, game text, truth text, chosen text, note text, photo text, detail text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.game::text, f.truth, f.chosen, f.note, f.photo, f.detail
    from public.scan_feedback f
   where f.photo is not null
   order by f.id desc
   limit least(1000, greatest(1, coalesce(p_limit, 300)));
$$;
revoke all on function public.scan_feedback_for_measurement(integer) from public, anon, authenticated;
grant execute on function public.scan_feedback_for_measurement(integer) to service_role;
