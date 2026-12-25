-- Tageskasse nur mit Freigabe: Teammitglieder fragen an, ein Admin gibt über die Benachrichtigung frei oder lehnt ab.
-- Bei Freigabe bekommt das Teammitglied ein Einmal-Passwort (6 Ziffern, 12 Stunden gültig, höchstens 5 Versuche).
-- Damit ist die echte Tageskasse dieses Events für dieses Konto offen, bis 4 Stunden nach Ende. Die Probe bleibt frei,
-- Admins brauchen kein Passwort. Verkaufen ohne Freigabe lehnt die Datenbank ab (Auslöser auf pos_sales).
-- Darf mehrmals laufen.

alter type public.notification_kind add value if not exists 'kasse_request';
alter type public.notification_kind add value if not exists 'kasse_answer';

create table if not exists public.kasse_access (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'unlocked', 'expired')),
  requested_at timestamptz not null default clock_timestamp(),
  decided_by   uuid references public.profiles (id) on delete set null,
  decided_at   timestamptz,
  code         text check (code is null or code ~ '^[0-9]{6}$'),
  code_until   timestamptz,
  tries        integer not null default 0,
  unlocked_at  timestamptz
);
-- Pro Konto und Event höchstens eine offene Anfrage oder ein offenes Passwort
create unique index if not exists kasse_access_open on public.kasse_access (event_id, user_id) where status in ('pending', 'approved');
create index if not exists kasse_access_user on public.kasse_access (user_id, event_id, requested_at desc);
alter table public.kasse_access enable row level security;
revoke all on public.kasse_access from public, anon, authenticated;

alter table public.notifications add column if not exists kasse_access_id uuid references public.kasse_access (id) on delete cascade;

-- Darf dieses Konto an die echte Tageskasse dieses Events? (intern)
create or replace function public.kasse_access_ok(p_user uuid, p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and role = 'admin')
      or exists (select 1 from public.kasse_access k join public.events e on e.id = k.event_id
                  where k.user_id = p_user and k.event_id = p_event and k.status = 'unlocked'
                    and clock_timestamp() <= e.ends_at + interval '4 hours')
$$;
revoke all on function public.kasse_access_ok(uuid, uuid) from public, anon, authenticated;

-- Stand für das eigene Konto: admin | unlocked | approved (Passwort eingeben) | pending | denied | none
create or replace function public.kasse_access_status(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kasse_access%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_admin() then return jsonb_build_object('state', 'admin'); end if;
  if public.kasse_access_ok(auth.uid(), p_event) then return jsonb_build_object('state', 'unlocked'); end if;
  -- Abgelaufene Passwörter zählen nicht mehr
  update public.kasse_access set status = 'expired', code = null
   where user_id = auth.uid() and event_id = p_event and status = 'approved' and code_until < clock_timestamp();
  select * into k from public.kasse_access where user_id = auth.uid() and event_id = p_event and status <> 'unlocked'
   order by requested_at desc limit 1;
  if not found or k.status = 'expired' then return jsonb_build_object('state', 'none'); end if;
  return jsonb_build_object('state', k.status, 'requestedAt', k.requested_at, 'decidedAt', k.decided_at, 'codeUntil', k.code_until);
end;
$$;

-- Teammitglied fragt an. Alle Admins bekommen eine Benachrichtigung mit „Freigeben“ und „Ablehnen“.
create or replace function public.kasse_access_request(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_me uuid := auth.uid();
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_admin() or public.kasse_access_ok(v_me, p_event) then return public.kasse_access_status(p_event); end if;
  if not exists (select 1 from public.events where id = p_event and published and clock_timestamp() <= ends_at + interval '4 hours') then
    return jsonb_build_object('error', 'inactive');
  end if;
  perform public.kasse_access_status(p_event); -- räumt abgelaufene Passwörter weg
  if exists (select 1 from public.kasse_access where user_id = v_me and event_id = p_event and status in ('pending', 'approved')) then
    return public.kasse_access_status(p_event);
  end if;
  insert into public.kasse_access (event_id, user_id) values (p_event, v_me) returning id into v_id;
  insert into public.notifications (user_id, actor_id, kind, kasse_access_id)
  select p.id, v_me, 'kasse_request', v_id from public.profiles p where p.role = 'admin' and p.id <> v_me;
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1, false, ''kasse'', ''access_request'', null, null)' using p_event;
  end if;
  return public.kasse_access_status(p_event);
end;
$$;

-- Admin gibt frei (Einmal-Passwort) oder lehnt ab. Gibt {status, code, nickname} zurück.
create or replace function public.kasse_access_decide(p_id uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kasse_access%rowtype; v_code text; v_name text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into k from public.kasse_access where id = p_id for update;
  if not found then return jsonb_build_object('error', 'missing'); end if;
  select nickname into v_name from public.profiles where id = k.user_id;
  if k.status <> 'pending' then
    -- Schon entschieden (z. B. von einem anderen Admin): nichts ändern, aber den Stand zeigen
    return jsonb_build_object('status', k.status, 'code', case when k.status = 'approved' then k.code end, 'nickname', v_name, 'already', true);
  end if;
  if p_approve then
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    update public.kasse_access set status = 'approved', decided_by = auth.uid(), decided_at = clock_timestamp(),
      code = v_code, code_until = clock_timestamp() + interval '12 hours', tries = 0 where id = p_id;
  else
    update public.kasse_access set status = 'denied', decided_by = auth.uid(), decided_at = clock_timestamp() where id = p_id;
  end if;
  -- Die Anfrage ist erledigt: bei allen Admins als gelesen markieren, dann die Antwort ans Teammitglied
  update public.notifications set read_at = coalesce(read_at, now()) where kasse_access_id = p_id and kind::text = 'kasse_request';
  if k.user_id <> auth.uid() then
    insert into public.notifications (user_id, actor_id, kind, kasse_access_id) values (k.user_id, auth.uid(), 'kasse_answer', p_id);
  end if;
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1, false, ''kasse'', $2, null, $3)'
      using k.event_id, case when p_approve then 'access_approve' else 'access_deny' end, jsonb_build_object('name', v_name);
  end if;
  return jsonb_build_object('status', case when p_approve then 'approved' else 'denied' end, 'code', v_code, 'nickname', v_name, 'user', k.user_id);
end;
$$;

-- Teammitglied gibt das Einmal-Passwort ein. Richtig: Tageskasse offen. Falsch: höchstens 5 Versuche.
create or replace function public.kasse_access_unlock(p_event uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kasse_access%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_admin() or public.kasse_access_ok(auth.uid(), p_event) then return public.kasse_access_status(p_event); end if;
  select * into k from public.kasse_access where user_id = auth.uid() and event_id = p_event and status = 'approved' for update;
  if not found or k.code_until < clock_timestamp() then
    perform public.kasse_access_status(p_event);
    return jsonb_build_object('error', 'no_code');
  end if;
  if k.code is distinct from regexp_replace(coalesce(p_code, ''), '\s', '', 'g') then
    update public.kasse_access set tries = tries + 1,
      status = case when tries + 1 >= 5 then 'expired' else status end,
      code = case when tries + 1 >= 5 then null else code end
     where id = k.id;
    return jsonb_build_object('error', case when k.tries + 1 >= 5 then 'too_many' else 'wrong' end, 'left', greatest(0, 4 - k.tries));
  end if;
  update public.kasse_access set status = 'unlocked', unlocked_at = clock_timestamp(), code = null where id = k.id;
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1, false, ''kasse'', ''access_unlock'', null, null)' using p_event;
  end if;
  return public.kasse_access_status(p_event);
end;
$$;

revoke all on function public.kasse_access_status(uuid), public.kasse_access_request(uuid),
  public.kasse_access_decide(uuid, boolean), public.kasse_access_unlock(uuid, text) from public, anon;
grant execute on function public.kasse_access_status(uuid), public.kasse_access_request(uuid),
  public.kasse_access_decide(uuid, boolean), public.kasse_access_unlock(uuid, text) to authenticated;

-- Verkaufen an der echten Tageskasse nur mit Freigabe. Die Probe bleibt frei.
create or replace function public.pos_sales_access() returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.rehearsal and auth.uid() is not null and not public.kasse_access_ok(auth.uid(), new.event_id) then
    raise exception 'kasse_locked' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists pos_sales_access on public.pos_sales;
create trigger pos_sales_access before insert on public.pos_sales for each row execute function public.pos_sales_access();

-- Benachrichtigungen: Felder für Anfragen und Antworten der Tageskasse
create or replace function public.my_notifications(p_limit int default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.item order by x.created_at desc), '[]'::jsonb)
    from (
      select n.created_at,
             jsonb_build_object(
               'id', n.id,
               'kind', n.kind,
               'created_at', n.created_at,
               'read', n.read_at is not null,
               'actor', jsonb_build_object(
                 'id', a.id,
                 'nickname', a.nickname,
                 'avatar_id', case when public.can_view_profile(a.id) then a.avatar_id end),
               'post_id', n.post_id,
               'post_author_id', p.author_id,
               'post_cover_id', (select ph.id from public.post_photos ph where ph.post_id = n.post_id order by ph.position limit 1),
               'comment', left(c.body, 120),
               'listing_id', n.listing_id,
               'listing_title', l.title,
               'listing_owner_id', l.owner_id,
               'listing_cover_id', (select lp.id from public.listing_photos lp where lp.listing_id = n.listing_id order by lp.position limit 1),
               'search_query', ss.query,
               'binder_id', n.binder_id,
               'binder_name', bd.name,
               'binder_owner_nickname', bo.nickname,
               'kasse', case when ka.id is not null then jsonb_build_object(
                 'id', ka.id,
                 'event_id', ka.event_id,
                 'event_name', ev.name,
                 'status', case when ka.status = 'approved' and ka.code_until < clock_timestamp() then 'expired' else ka.status end,
                 -- Das Passwort sieht nur das Teammitglied selbst, solange es gilt
                 'code', case when ka.user_id = auth.uid() and ka.status = 'approved' and ka.code_until >= clock_timestamp() then ka.code end,
                 'code_until', ka.code_until) end,
               'my_follow', (select f.status::text from public.follows f where f.follower_id = auth.uid() and f.following_id = a.id),
               'request_open', n.kind = 'follow_request'
                 and exists (select 1 from public.follows f where f.follower_id = a.id and f.following_id = auth.uid() and f.status = 'pending')
             ) as item
        from public.notifications n
        join public.profiles a on a.id = n.actor_id and a.nickname is not null
        left join public.posts p on p.id = n.post_id
        left join public.post_comments c on c.id = n.comment_id
        left join public.listings l on l.id = n.listing_id
        left join public.saved_searches ss on ss.id = n.saved_search_id
        left join public.binders bd on bd.id = n.binder_id
        left join public.profiles bo on bo.id = bd.owner_id
        left join public.kasse_access ka on ka.id = n.kasse_access_id
        left join public.events ev on ev.id = ka.event_id
       where n.user_id = auth.uid()
         and not public.is_blocked_between(auth.uid(), n.actor_id)
       order by n.created_at desc
       limit least(greatest(coalesce(p_limit, 50), 1), 100)
    ) x;
$$;
revoke execute on function public.my_notifications(int) from public, anon;
grant execute on function public.my_notifications(int) to authenticated;

-- Mitteilungen aufs Handy: Eventname und Stand dazu (das Passwort selbst nie aufs Sperrbild)
create or replace function public.claim_push(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
begin
  with claimed as (
    update public.notifications n
       set pushed_at = now()
     where n.user_id = p_user
       and n.pushed_at is null
       and n.read_at is null
       and n.created_at > now() - interval '15 minutes'
    returning n.id, n.kind, n.actor_id, n.post_id, n.comment_id, n.listing_id, n.saved_search_id, n.binder_id, n.kasse_access_id, n.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', c.kind,
           'actor', a.nickname,
           'post_id', c.post_id,
           'listing_id', c.listing_id,
           'listing_title', left(l.title, 60),
           'search_query', left(ss.query, 40),
           'binder_id', c.binder_id,
           'binder_name', left(bd.name, 40),
           'binder_owner_nickname', bo.nickname,
           'comment', left(pc.body, 100))
         || case when ka.id is null then '{}'::jsonb else jsonb_build_object('kasse_event', left(ev.name, 60), 'kasse_status', ka.status) end
         order by c.created_at), '[]'::jsonb)
    into v_items
    from claimed c
    join public.profiles a on a.id = c.actor_id
    left join public.post_comments pc on pc.id = c.comment_id
    left join public.listings l on l.id = c.listing_id
    left join public.saved_searches ss on ss.id = c.saved_search_id
    left join public.binders bd on bd.id = c.binder_id
    left join public.profiles bo on bo.id = bd.owner_id
    left join public.kasse_access ka on ka.id = c.kasse_access_id
    left join public.events ev on ev.id = ka.event_id;

  return jsonb_build_object(
    'items', v_items,
    'locale', (select locale from public.profiles where id = p_user),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                                 from public.push_subscriptions s where s.user_id = p_user), '[]'::jsonb));
end;
$$;
revoke execute on function public.claim_push(uuid) from public, anon, authenticated;
grant execute on function public.claim_push(uuid) to service_role;

-- Probe neu starten und Event löschen bleiben unberührt; Zugänge hängen am Event (on delete cascade).
