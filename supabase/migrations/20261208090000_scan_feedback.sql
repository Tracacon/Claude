-- Rückmeldungen zur eigenen Kartenerkennung (Testseite /team/scan-test):
-- Nach jedem Testfoto tippt das Team an, welche der gezeigten Karten richtig war (oder „nicht dabei“).
-- Daraus ergibt sich die Trefferquote mit echten Fotos; die Wertungen helfen beim Nachjustieren.
-- Es werden keine Fotos gespeichert. Darf auch mehrmals laufen.

create table if not exists public.scan_feedback (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  game       text check (game in ('pokemon', 'onepiece')),
  -- gezeigte Kandidaten (Kennungen im Katalog) in der gezeigten Reihenfolge
  shown      text[] not null check (cardinality(shown) <= 20),
  -- richtige Karte oder null = nicht dabei
  chosen     text check (chosen is null or length(chosen) <= 64),
  -- Wertungen je Kandidat: [{emb, fine}, …]
  scores     jsonb not null default '[]'::jsonb
);
create index if not exists scan_feedback_created_idx on public.scan_feedback (created_at desc);

-- Zugriff nur über die Funktionen unten
alter table public.scan_feedback enable row level security;
revoke all on public.scan_feedback from anon, authenticated;

-- Rückmeldung speichern (nur Team und Verwaltung)
create or replace function public.save_scan_feedback(p_game text, p_shown text[], p_chosen text, p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and nickname is not null and role::text in ('team', 'admin')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_shown is null or cardinality(p_shown) > 20 or length(coalesce(p_chosen, '')) > 64 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into public.scan_feedback (user_id, game, shown, chosen, scores)
  values (auth.uid(), p_game, p_shown, p_chosen, coalesce(p_scores, '[]'::jsonb));
end;
$$;
revoke execute on function public.save_scan_feedback(text, text[], text, jsonb) from public, anon;
grant execute on function public.save_scan_feedback(text, text[], text, jsonb) to authenticated;

-- Trefferquote für die Testseite: wie oft war die richtige Karte auf Platz 1 / unter den gezeigten?
create or replace function public.scan_feedback_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and role::text in ('team', 'admin')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'total', count(*),
      'first', count(*) filter (where chosen is not null and chosen = shown[1]),
      'shown', count(*) filter (where chosen is not null),
      'missing', count(*) filter (where chosen is null)
    )
    from public.scan_feedback
  );
end;
$$;
revoke execute on function public.scan_feedback_stats() from public, anon;
grant execute on function public.scan_feedback_stats() to authenticated;
