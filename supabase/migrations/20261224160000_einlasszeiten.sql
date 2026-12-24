-- Einlasszeiten je Event für den Freizeitpark-Monitor: Early Access (freiwillig), regulärer Einlass,
-- Late Access (freiwillig) und Ende. Ändert nichts an Tickets, Preisen, Warteschlangen oder Kasse.
-- Mehrfach ausführbar.
begin;
set local lock_timeout = '5s';

create table if not exists public.entry_times (
  event_id uuid primary key references public.events(id) on delete cascade,
  early time,
  regular time not null,
  late time,
  ends time not null,
  updated_at timestamptz not null default now(),
  constraint entry_times_order check (
    (early is null or early < regular)
    and (late is null or late > regular) and ends > coalesce(late, regular))
);
alter table public.entry_times enable row level security;
revoke all on public.entry_times from public, anon, authenticated;

-- Öffentlich wie der Termin selbst: nur Uhrzeiten eines veröffentlichten Events.
create or replace function public.entry_times_get(p_event uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'early', to_char(t.early, 'HH24:MI'), 'regular', to_char(t.regular, 'HH24:MI'),
    'late', to_char(t.late, 'HH24:MI'), 'ends', to_char(t.ends, 'HH24:MI'))
  from public.entry_times t join public.events e on e.id = t.event_id and e.published
  where t.event_id = p_event;
$$;
revoke all on function public.entry_times_get(uuid) from public;
grant execute on function public.entry_times_get(uuid) to anon, authenticated;

create or replace function public.entry_times_save(p_event uuid, p_early time, p_regular time, p_late time, p_ends time)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then
    return jsonb_build_object('error', 'inactive');
  end if;
  if p_regular is null or p_ends is null or p_early >= p_regular or p_late <= p_regular
     or p_ends <= coalesce(p_late, p_regular) then
    return jsonb_build_object('error', 'order');
  end if;
  insert into public.entry_times as t (event_id, early, regular, late, ends)
    values (p_event, p_early, p_regular, p_late, p_ends)
    on conflict (event_id) do update set early = excluded.early, regular = excluded.regular,
      late = excluded.late, ends = excluded.ends, updated_at = now();
  return jsonb_build_object('times', public.entry_times_get(p_event));
end;
$$;
revoke all on function public.entry_times_save(uuid, time, time, time, time) from public, anon;
grant execute on function public.entry_times_save(uuid, time, time, time, time) to authenticated;
commit;
