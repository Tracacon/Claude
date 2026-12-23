-- Profil-Highlights: Binder, Beiträge und einzelne Sammlungskarten/Inserate.
-- Vorhandene Highlights bleiben erhalten. Ein Highlight ist nur ein Verweis,
-- keine Änderung am Inhalt, seiner Sichtbarkeit oder seinen Fotos.
begin;

alter table public.profile_highlights alter column binder_id drop not null;
alter table public.profile_highlights add column if not exists post_id uuid references public.posts(id) on delete cascade;
alter table public.profile_highlights add column if not exists listing_id uuid references public.listings(id) on delete cascade;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.profile_highlights'::regclass and conname = 'profile_highlights_one_target') then
    alter table public.profile_highlights add constraint profile_highlights_one_target check (num_nonnulls(binder_id,post_id,listing_id)=1);
  end if;
end $$;
create unique index if not exists profile_highlights_post_unique on public.profile_highlights(post_id) where post_id is not null;
create unique index if not exists profile_highlights_listing_unique on public.profile_highlights(listing_id) where listing_id is not null;

create or replace function public.save_content_highlight(p_kind text, p_target uuid, p_title text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_default text;
  v_title text;
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  -- Ein gemeinsames Limit gilt auch bei gleichzeitiger Bedienung auf zwei Geräten.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_me::text,0));
  case p_kind
    when 'binder' then
      select b.name into v_default from public.binders b where b.id=p_target and b.owner_id=v_me;
    when 'post' then
      select coalesce(nullif(btrim(p.caption),''),'Beitrag') into v_default from public.posts p where p.id=p_target and p.author_id=v_me and p.hidden_at is null;
    when 'listing' then
      select l.title into v_default from public.listings l where l.id=p_target and l.owner_id=v_me and l.status::text in ('collection','active','reserved');
    else raise exception 'not_found' using errcode = 'P0002';
  end case;
  if v_default is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  v_title := left(coalesce(nullif(btrim(p_title),''),v_default),20);
  select id into v_id from public.profile_highlights
   where owner_id=v_me and (case p_kind when 'binder' then binder_id when 'post' then post_id else listing_id end)=p_target;
  if v_id is not null then
    update public.profile_highlights set title=coalesce(nullif(left(btrim(p_title),20),''),title) where id=v_id and owner_id=v_me;
    return v_id;
  end if;
  if (select count(*) from public.profile_highlights where owner_id=v_me)>=20 then
    raise exception 'too_many_highlights' using errcode='54000';
  end if;
  insert into public.profile_highlights(owner_id,binder_id,post_id,listing_id,title,position)
  values(v_me,case when p_kind='binder' then p_target end,case when p_kind='post' then p_target end,case when p_kind='listing' then p_target end,v_title,
    coalesce((select max(position)+1 from public.profile_highlights where owner_id=v_me),0))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.save_content_highlight(text,uuid,text) from public,anon;
grant execute on function public.save_content_highlight(text,uuid,text) to authenticated;

-- Alte App-Version bleibt während der SQL-/App-Auslieferung funktionsfähig.
create or replace function public.save_highlight(p_binder uuid,p_title text)
returns uuid language sql security definer set search_path='' as $$
  select public.save_content_highlight('binder',p_binder,p_title);
$$;

create or replace function public.profile_highlights_v2(p_nickname text)
returns table(id uuid,binder_id uuid,target_id uuid,kind text,title text,color text,cover_image uuid,card_photo uuid,post_photo uuid,card_image text,owner_id uuid)
language sql stable security definer set search_path='' as $$
  select h.id,b.id,coalesce(h.binder_id,h.post_id,h.listing_id),
         case when b.id is not null then 'binder' when p.id is not null then 'post' when l.status::text='collection' then 'card' else 'listing' end,
         h.title,coalesce(b.color,'night'),b.cover_image,
         case when b.id is not null then (select ph.id from public.listings bl join public.listing_photos ph on ph.listing_id=bl.id and ph.position=0
           where bl.binder_id=b.id and bl.owner_id=h.owner_id and public.can_view_listing(bl.id) order by bl.pocket limit 1)
         when l.id is not null then (select ph.id from public.listing_photos ph where ph.listing_id=l.id order by ph.position limit 1) end,
         (select ph.id from public.post_photos ph where ph.post_id=p.id order by ph.position limit 1),
         l.card_image,h.owner_id
    from public.profile_highlights h
    join public.profiles pr on pr.id=h.owner_id
    left join public.binders b on b.id=h.binder_id and b.owner_id=h.owner_id
    left join public.posts p on p.id=h.post_id and p.author_id=h.owner_id
    left join public.listings l on l.id=h.listing_id and l.owner_id=h.owner_id
    where lower(pr.nickname)=lower(p_nickname)
      and public.can_view_profile(pr.id)
      and (
        (b.id is not null and public.binder_visible(b.id))
        or (p.id is not null and p.hidden_at is null and public.can_view_post(p.id))
        or (l.id is not null and public.can_view_listing(l.id)
            and (l.status::text<>'collection' or public.binder_visible(l.binder_id)))
      )
    order by h.position,h.created_at;
$$;
revoke execute on function public.profile_highlights_v2(text) from public;
grant execute on function public.profile_highlights_v2(text) to anon,authenticated;

-- Eigene Inhalte finden. Kein Zugriff auf Inhalte anderer Konten.
create or replace function public.my_highlight_candidates(p_kind text,p_query text default '')
returns table(target_id uuid,title text,kind text,photo_id uuid,card_image text)
language sql stable security definer set search_path='' as $$
  select l.id,l.title,case when l.status::text='collection' then 'card' else 'listing' end,
    (select ph.id from public.listing_photos ph where ph.listing_id=l.id order by ph.position limit 1),l.card_image
  from public.listings l
  where l.owner_id=auth.uid() and ((p_kind='card' and l.status::text='collection') or (p_kind='listing' and l.status::text in ('active','reserved')))
    and (coalesce(p_query,'')='' or position(lower(left(p_query,100)) in lower(l.title))>0)
  union all
  select p.id,coalesce(nullif(left(btrim(p.caption),100),''),'Beitrag'),'post',
    (select ph.id from public.post_photos ph where ph.post_id=p.id order by ph.position limit 1),null
  from public.posts p
  where p.author_id=auth.uid() and p.hidden_at is null and p_kind='post'
    and (coalesce(p_query,'')='' or position(lower(left(p_query,100)) in lower(p.caption))>0)
  limit 60;
$$;
revoke execute on function public.my_highlight_candidates(text,text) from public,anon;
grant execute on function public.my_highlight_candidates(text,text) to authenticated;

commit;
