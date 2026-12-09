-- Nur im getrennten Supabase-Testprojekt ausführen.
-- Danach die UUID des dedizierten normalen Testkontos als Zeile in scanner_measurement_readers eintragen.
create table if not exists public.scanner_measurement_readers (
  user_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.scanner_measurement_readers enable row level security;
revoke all on public.scanner_measurement_readers from public, anon, authenticated;

create or replace function public.is_scanner_measurement_reader()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.scanner_measurement_readers r
    join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid() and p.role::text = 'member'
  );
$$;
revoke all on function public.is_scanner_measurement_reader() from public, anon, authenticated;
grant execute on function public.is_scanner_measurement_reader() to authenticated;

create or replace function public.scanner_measurement_feedback(p_limit integer)
returns table (id bigint, game text, truth text, chosen text, note text, photo text, detail text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_scanner_measurement_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select f.id, f.game, f.truth, f.chosen, f.note, f.photo, f.detail
    from public.scan_feedback f
    where f.photo is not null
    order by f.id desc
    limit least(1000, greatest(1, coalesce(p_limit, 300)));
end;
$$;
revoke all on function public.scanner_measurement_feedback(integer) from public, anon, authenticated;
grant execute on function public.scanner_measurement_feedback(integer) to authenticated;

drop policy if exists scan_tests_measurement_read on storage.objects;
create policy scan_tests_measurement_read on storage.objects
  for select to authenticated
  using (bucket_id = 'scan-tests' and (select public.is_scanner_measurement_reader()));
