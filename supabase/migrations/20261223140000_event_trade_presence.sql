-- Freiwillige, kurzlebige Tauschbereitschaft. Check-in, Los und Gewinnspiel bleiben unverändert.
begin;

create table if not exists public.event_trade_presence (
  event_id uuid not null,
  user_id uuid not null,
  available_until timestamptz not null,
  primary key (event_id, user_id),
  foreign key (event_id, user_id) references public.checkins (event_id, user_id) on delete cascade
);
alter table public.event_trade_presence enable row level security;
revoke all on public.event_trade_presence from public, anon, authenticated;

-- Kein Rollenprivileg: Auch ein Teammitglied braucht seinen eigenen Check-in.
create or replace function public._event_trade_gate(p_event uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or not exists
      (select 1 from public.profiles p where p.id = auth.uid() and p.nickname is not null)
      then 'sign_in'
    when not exists (select 1 from public.events e
      where e.id = p_event and e.published and e.starts_at <= now() and now() < e.ends_at)
      then 'inactive'
    when not exists (select 1 from public.checkins c
      where c.event_id = p_event and c.user_id = auth.uid() and c.checked_in_at <= now())
      then 'checkin'
    else 'ready'
  end;
$$;

-- Ein privates Profil bleibt für Außenstehende unsichtbar, auch nach explizitem Tausch-Opt-in.
create or replace function public._event_trade_visible(p_event uuid, p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.event_trade_presence s join public.profiles p on p.id = s.user_id
    where s.event_id = p_event and s.user_id = p_target and p.id <> auth.uid()
      and s.available_until > now() and p.nickname is not null
      and not public.is_blocked_between(auth.uid(), p.id)
      and (p.profile_visibility = 'public' or exists (
        select 1 from public.follows f
        where f.follower_id = auth.uid() and f.following_id = p.id and f.status = 'accepted'
      ))
  );
$$;

create or replace function public.event_trade_roster(p_event uuid, p_page int default 1)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  status text := public._event_trade_gate(p_event);
  my_until timestamptz;
  people jsonb;
  page_num int := greatest(1, least(coalesce(p_page, 1), 10000));
begin
  if status <> 'ready' then return jsonb_build_object('status', status); end if;

  select s.available_until into my_until from public.event_trade_presence s
    where s.event_id = p_event and s.user_id = auth.uid() and s.available_until > now();

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nickname', x.nickname)
    order by x.normalized, x.id), '[]'::jsonb) into people
  from (
    select p.id, p.nickname, lower(p.nickname) normalized
    from public.event_trade_presence s join public.profiles p on p.id = s.user_id
    where s.event_id = p_event and s.available_until > now() and public._event_trade_visible(p_event, p.id)
    order by lower(p.nickname), p.id limit 37 offset (page_num - 1) * 36
  ) x;
  return jsonb_build_object('status', status, 'available_until', my_until, 'people', people);
end;
$$;

create or replace function public.event_trade_set_presence(p_event uuid, p_visible boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare
  status text;
  ends timestamptz;
  me uuid := auth.uid();
begin
  if me is null then return 'sign_in'; end if;
  -- Ein Widerruf bleibt auch nach Messeschluss möglich.
  if p_visible is false then
    delete from public.event_trade_presence where event_id = p_event and user_id = me;
    return 'withdrawn';
  end if;
  if p_visible is not true then return 'unavailable'; end if;
  status := public._event_trade_gate(p_event);
  if status <> 'ready' then return status; end if;
  select e.ends_at into ends from public.events e where e.id = p_event and e.published;
  if ends is null or ends <= now() then return 'inactive'; end if;

  delete from public.event_trade_presence s where s.user_id = me and s.available_until <= now();
  insert into public.event_trade_presence (event_id, user_id, available_until)
    values (p_event, me, least(ends, now() + interval '1 hour'))
    on conflict (event_id, user_id) do update set available_until = excluded.available_until;
  return 'ready';
end;
$$;

create or replace function public.event_trade_open_chat(p_event uuid, p_target uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if public._event_trade_gate(p_event) <> 'ready'
     or not public._event_trade_visible(p_event, p_target) then
    raise exception 'event_trade_unavailable' using errcode = '42501';
  end if;
  return public.start_direct_conversation(p_target);
end;
$$;

-- Freigabesignal für einen Link. Die Abfrage nutzt die vorhandenen Leserechte auf öffentliche Termine.
-- Kein Zugriff auf Profile, Check-ins oder Tauschstatus; auch Teamkonten sehen hier keine privaten Termine.
create or replace function public.event_trade_available(p_event uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.events e
    where e.id = p_event and e.published and e.starts_at <= now() and now() < e.ends_at);
$$;

revoke all on function public.event_trade_available(uuid) from public, anon, authenticated;
grant execute on function public.event_trade_available(uuid) to anon, authenticated;

revoke all on function public._event_trade_gate(uuid), public._event_trade_visible(uuid, uuid),
  public.event_trade_roster(uuid, int), public.event_trade_set_presence(uuid, boolean),
  public.event_trade_open_chat(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_trade_roster(uuid, int), public.event_trade_set_presence(uuid, boolean),
  public.event_trade_open_chat(uuid, uuid) to authenticated;

commit;
