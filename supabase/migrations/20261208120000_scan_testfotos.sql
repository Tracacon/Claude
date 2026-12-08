-- Testfotos für die Messung der Kartenerkennung (Scanner-Test, nur Team und Verwaltung):
-- Zu jeder Rückmeldung werden das Kartenfoto und die Nahaufnahme des unteren Rands gespeichert,
-- dazu die richtige Karte. Damit misst ein GitHub-Ablauf jede Änderung am Scanner automatisch.
-- Nur Fotos von Karten, die das Team selbst fotografiert; nicht öffentlich. Darf auch mehrmals laufen.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scan-tests', 'scan-tests', false, 3145728, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "scan_tests_insert_team" on storage.objects;
create policy "scan_tests_insert_team"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'scan-tests'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[a-z0-9]{8,16}_(karte|rand)\.jpg$'
    and exists (select 1 from public.profiles where id = auth.uid() and role::text in ('team', 'admin'))
  );

alter table public.scan_feedback add column if not exists photo text check (photo is null or length(photo) <= 120);
alter table public.scan_feedback add column if not exists detail text check (detail is null or length(detail) <= 120);
-- Richtige Karte als Verweis ("tcgdex:sv03.5-199", "optcg:OP01-077") oder null
alter table public.scan_feedback add column if not exists truth text check (truth is null or length(truth) <= 80);
-- Freitext, falls die richtige Karte nicht auswählbar war (z. B. „Glurak ex 199/165 deutsch“)
alter table public.scan_feedback add column if not exists note text check (note is null or length(note) <= 200);

drop function if exists public.save_scan_feedback(text, text[], text, jsonb);
create or replace function public.save_scan_feedback(
  p_game text, p_shown text[], p_chosen text, p_scores jsonb,
  p_photo text default null, p_detail text default null, p_truth text default null, p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder text := auth.uid()::text || '/';
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and nickname is not null and role::text in ('team', 'admin')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_shown is null or cardinality(p_shown) > 20 or length(coalesce(p_chosen, '')) > 64 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- Fotos nur aus dem eigenen Ordner
  if (p_photo is not null and left(p_photo, length(v_folder)) <> v_folder) or (p_detail is not null and left(p_detail, length(v_folder)) <> v_folder) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into public.scan_feedback (user_id, game, shown, chosen, scores, photo, detail, truth, note)
  values (auth.uid(), p_game, p_shown, p_chosen, coalesce(p_scores, '[]'::jsonb), p_photo, p_detail, left(p_truth, 80), left(p_note, 200));
end;
$$;
revoke execute on function public.save_scan_feedback(text, text[], text, jsonb, text, text, text, text) from public, anon;
grant execute on function public.save_scan_feedback(text, text[], text, jsonb, text, text, text, text) to authenticated;
