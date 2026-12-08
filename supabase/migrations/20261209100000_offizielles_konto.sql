-- Tracacon App: offizielles Konto „tracacon.de“ für Neuigkeiten im Feed.
-- Der GitHub-Ablauf „Beitrag“ (scripts/beitrag) legt das Konto an und veröffentlicht Beiträge mit dem geheimen Schlüssel.
-- Der Schlüssel darf die Tabellen nicht direkt lesen oder schreiben; dafür gibt es nur diese drei Funktionen,
-- und die wirken ausschließlich auf das Konto „tracacon.de“.
-- Einmal im SQL Editor von Supabase ausführen (nach 20261209090000_bulk.sql).

-- Kennung des offiziellen Kontos (null, solange es nicht angelegt ist)
create or replace function public.official_account()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.profiles where lower(nickname) = 'tracacon.de';
$$;

-- Profil eines frisch angelegten Login-Kontos zum offiziellen Konto machen (nur, solange es noch keinen Nickname hat
-- und es „tracacon.de“ noch nicht gibt)
create or replace function public.setup_official_account(p_user uuid, p_bio text, p_website text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.official_account() is not null then
    raise exception 'already_exists' using errcode = '23505';
  end if;
  update public.profiles
     set nickname = 'tracacon.de',
         age_confirmed_at = now(),
         terms_accepted_at = now(),
         bio = left(nullif(btrim(p_bio), ''), 500),
         website = case when p_website ~ '^https://' and char_length(p_website) <= 200 then p_website end
   where id = p_user and nickname is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Beitrag des offiziellen Kontos (Fotos liegen schon im Speicher, Ordner des Kontos). Gleicher Text: kein zweiter Beitrag.
create or replace function public.publish_official_post(p_caption text, p_photos uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid := public.official_account();
  v_caption text := btrim(coalesce(p_caption, ''));
  v_n int := coalesce(array_length(p_photos, 1), 0);
  v_id uuid;
  g int;
begin
  if v_author is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select id into v_id from public.posts where author_id = v_author and caption = v_caption limit 1;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'created', false);
  end if;
  if v_n not between 1 and 10 then
    raise exception 'photo_required' using errcode = '22023';
  end if;
  if char_length(v_caption) > 2200 then
    raise exception 'caption_too_long' using errcode = '22023';
  end if;
  for g in 1 .. v_n loop
    if not exists (select 1 from storage.objects o where o.bucket_id = 'post-photos' and o.name = v_author::text || '/' || p_photos[g]::text || '.jpg') then
      raise exception 'photo_missing' using errcode = '22023';
    end if;
  end loop;
  insert into public.posts (author_id, caption) values (v_author, v_caption) returning id into v_id;
  insert into public.post_photos (id, post_id, position) select p_photos[s.i], v_id, s.i - 1 from generate_series(1, v_n) as s(i);
  return jsonb_build_object('id', v_id, 'created', true);
end;
$$;

revoke execute on function public.official_account() from public, anon, authenticated;
revoke execute on function public.setup_official_account(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.publish_official_post(text, uuid[]) from public, anon, authenticated;
grant execute on function public.official_account() to service_role;
grant execute on function public.setup_official_account(uuid, text, text) to service_role;
grant execute on function public.publish_official_post(text, uuid[]) to service_role;
