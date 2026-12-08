-- Vor dem Veröffentlichen der App ausführen. Den Wechsel danach mit
-- supabase/rollout/sicherheitsgrenzen-aktivieren.sql abschließen.

create table if not exists public.card_scan_daily_totals (
  day date primary key,
  used integer not null check (used >= 0)
);
alter table public.card_scan_daily_totals enable row level security;
revoke all on public.card_scan_daily_totals from public, anon, authenticated;

create or replace function public.claim_card_scan_for(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Europe/Berlin')::date;
  v_used integer;
begin
  if not exists (select 1 from public.profiles where id = p_user and nickname is not null) then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Dieselbe Sperre gilt für alle Konten. Prüfung und Abbuchung laufen in einer Transaktion.
  perform pg_catalog.pg_advisory_xact_lock(672019, v_day - date '2000-01-01');
  delete from public.card_scans where day < v_day - 7;
  delete from public.card_scan_daily_totals where day < v_day - 7;
  insert into public.card_scan_daily_totals (day, used)
  select v_day, coalesce(sum(scans), 0)::integer from public.card_scans where day = v_day
  on conflict (day) do nothing;

  -- Das Gesamtkontingent bleibt verbraucht, auch wenn ein Konto gelöscht wird.
  update public.card_scan_daily_totals set used = used + 1
  where day = v_day and used < 2000;
  if not found then
    raise exception 'scan_busy' using errcode = 'P0001';
  end if;

  insert into public.card_scans as c (user_id, day, scans)
  values (p_user, v_day, 1)
  on conflict (user_id, day) do update set scans = c.scans + 1
    where c.scans < 200
  returning c.scans into v_used;

  if v_used is null then
    raise exception 'scan_limit_reached' using errcode = 'P0001';
  end if;
  return 200 - v_used;
end;
$$;
revoke all on function public.claim_card_scan_for(uuid) from public, anon, authenticated;
grant execute on function public.claim_card_scan_for(uuid) to service_role;

-- Hält die vorherige App-Version während der Umstellung funktionsfähig.
create or replace function public.claim_card_scan()
returns integer
language sql
security definer
set search_path = ''
as $$ select public.claim_card_scan_for(auth.uid()); $$;

-- Die App und Supabase wenden dieselben Sichtbarkeitsregeln auf die Bilddateien an.
create or replace function public.can_read_app_photo(p_bucket text, p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_photo uuid;
begin
  if p_bucket is null or p_bucket not in ('listing-photos', 'post-photos')
     or p_path is null
     or p_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(_t)?\.jpg$' then
    return false;
  end if;
  v_owner := pg_catalog.split_part(p_path, '/', 1)::uuid;
  v_photo := substring(p_path from 38 for 36)::uuid;

  if v_owner = auth.uid() then return true; end if;
  if p_bucket = 'post-photos' then
    return exists (
      select 1 from public.post_photos ph join public.posts p on p.id = ph.post_id
      where ph.id = v_photo and p.author_id = v_owner and public.can_view_post(p.id)
    );
  end if;

  return exists (
    select 1 from public.listing_photos ph join public.listings l on l.id = ph.listing_id
    where ph.id = v_photo and l.owner_id = v_owner and ph.owner_id = v_owner
      and (
        public.is_team()
        or (
          not public.is_blocked_between(auth.uid(), v_owner)
          and (
            public.can_view_listing(l.id)
            or (l.status = 'done' and exists (
              select 1 from public.conversations c
              where c.listing_id = l.id and c.seller_id = v_owner and c.buyer_id = auth.uid()
            ))
          )
        )
      )
  ) or exists (
    select 1 from public.binders b
    where b.owner_id = v_owner and b.cover_image = v_photo
      and (public.is_team() or (
        public.binder_visible(b.id) and public.can_view_profile(v_owner)
        and not public.is_blocked_between(auth.uid(), v_owner)
      ))
  );
end;
$$;
revoke all on function public.can_read_app_photo(text, text) from public, anon, authenticated;
grant execute on function public.can_read_app_photo(text, text) to anon, authenticated;
grant select on storage.objects to anon;

drop policy if exists app_photos_read_visible on storage.objects;
create policy app_photos_read_visible on storage.objects
  for select to anon, authenticated
  using (bucket_id in ('listing-photos', 'post-photos') and public.can_read_app_photo(bucket_id, name));
