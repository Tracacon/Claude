-- Die App zeigt nur öffentliche Profile. Die separate Homepage benötigt eine ausdrückliche Freigabe.
begin;

-- Keine Zustimmung aus dem bestehenden App-Schalter übernehmen. Die Auswahl ist privat.
create table if not exists public.website_signup_consents (
  profile_id uuid primary key references public.profiles(id) on delete cascade
);
alter table public.website_signup_consents enable row level security;
revoke all on table public.website_signup_consents from public, anon, authenticated;

create or replace function public.new_members(p_limit int default 20)
returns table (id uuid, nickname text, avatar_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- Die bisherige Rückgabeform bleibt kompatibel. Die Beitrittszeit wird nicht ausgegeben.
  select pr.id, pr.nickname, pr.avatar_id, null::timestamptz
    from public.profiles pr
   where pr.nickname is not null
     and pr.profile_visibility = 'public'
     and pr.show_signup
     and pr.created_at > now() - interval '14 days'
     and (auth.uid() is null or not public.is_blocked_between(auth.uid(), pr.id))
   order by pr.created_at desc, pr.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function public.my_website_signup()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.website_signup_consents c where c.profile_id = auth.uid());
$$;

create or replace function public.set_website_signup(p_show boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_show is true then
    insert into public.website_signup_consents(profile_id)
    select id from public.profiles where id = auth.uid() and nickname is not null
    on conflict do nothing;
  else
    delete from public.website_signup_consents where profile_id = auth.uid();
  end if;
end;
$$;

create or replace function public.website_new_members()
returns table (nickname text)
language sql
stable
security definer
set search_path = ''
as $$
  select pr.nickname
    from public.profiles pr
   where pr.nickname is not null
     and pr.profile_visibility = 'public'
     and pr.show_signup
     and exists (select 1 from public.website_signup_consents c where c.profile_id = pr.id)
     and pr.created_at > now() - interval '14 days'
   order by pr.created_at desc, pr.id desc
   limit 8;
$$;

revoke execute on function public.my_website_signup() from public, anon, authenticated;
grant execute on function public.my_website_signup() to authenticated;
revoke execute on function public.set_website_signup(boolean) from public, anon, authenticated;
grant execute on function public.set_website_signup(boolean) to authenticated;
revoke execute on function public.website_new_members() from public, anon, authenticated;
grant execute on function public.website_new_members() to anon, authenticated;

commit;
