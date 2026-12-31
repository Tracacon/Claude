-- Tageskasse ohne Passwort: Ein Admin bestätigt die Anfrage in der Benachrichtigung, dann ist die Person sofort freigegeben.
-- Die Tageskasse ist ein festes Gerät: Die Freigabe gilt, bis die Person „Tageskasse verlassen“ tippt oder sich abmeldet,
-- höchstens bis 4 Stunden nach Ende des Events. Danach braucht es eine neue Anfrage.
-- Die Person bekommt dadurch keine Admin-Rechte, nur die echte Tageskasse dieses Events.
-- Setzt 20261226090000_kasse_zugang.sql voraus. Darf mehrmals laufen.

do $$ begin
  if to_regclass('public.kasse_access') is null then
    raise exception 'Zuerst 20261226090000_kasse_zugang.sql ausführen';
  end if;
end $$;

alter table public.kasse_access add column if not exists ended_at timestamptz;
alter table public.kasse_access drop constraint if exists kasse_access_status_check;
alter table public.kasse_access add constraint kasse_access_status_check
  check (status in ('pending', 'approved', 'denied', 'unlocked', 'expired', 'ended'));
-- Alte Einmal-Passwörter verfallen; bestehende Freigaben gelten weiter
update public.kasse_access set status = 'expired', code = null where status = 'approved';

-- Freigegeben, nicht verlassen, Event höchstens 4 Stunden vorbei (intern)
create or replace function public.kasse_access_ok(p_user uuid, p_event uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p_user and role = 'admin')
      or exists (select 1 from public.kasse_access k join public.events e on e.id = k.event_id
                  where k.user_id = p_user and k.event_id = p_event and k.status = 'unlocked'
                    and clock_timestamp() <= e.ends_at + interval '4 hours')
$$;
revoke all on function public.kasse_access_ok(uuid, uuid) from public, anon, authenticated;

-- Abgelaufene Freigaben beenden (intern)
create or replace function public.kasse_access_tidy(p_user uuid, p_event uuid) returns void
language sql security definer set search_path = '' as $$
  update public.kasse_access set status = 'ended', ended_at = clock_timestamp()
   where user_id = p_user and event_id = p_event and status = 'unlocked' and not public.kasse_access_ok(p_user, p_event);
$$;
revoke all on function public.kasse_access_tidy(uuid, uuid) from public, anon, authenticated;

-- Stand für das eigene Konto: admin | unlocked | pending | denied | none
create or replace function public.kasse_access_status(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kasse_access%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_admin() then return jsonb_build_object('state', 'admin'); end if;
  if public.kasse_access_ok(auth.uid(), p_event) then return jsonb_build_object('state', 'unlocked'); end if;
  perform public.kasse_access_tidy(auth.uid(), p_event);
  select * into k from public.kasse_access where user_id = auth.uid() and event_id = p_event
   order by requested_at desc limit 1;
  if not found or k.status not in ('pending', 'denied') then return jsonb_build_object('state', 'none'); end if;
  return jsonb_build_object('state', k.status, 'requestedAt', k.requested_at, 'decidedAt', k.decided_at);
end;
$$;

-- Anfrage wie bisher; eine beendete Freigabe zählt nicht mehr
create or replace function public.kasse_access_request(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_me uuid := auth.uid();
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.is_admin() or public.kasse_access_ok(v_me, p_event) then return public.kasse_access_status(p_event); end if;
  if not exists (select 1 from public.events where id = p_event and published and clock_timestamp() <= ends_at + interval '4 hours') then
    return jsonb_build_object('error', 'inactive');
  end if;
  perform public.kasse_access_tidy(v_me, p_event);
  if exists (select 1 from public.kasse_access where user_id = v_me and event_id = p_event and status = 'pending') then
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

-- Admin bestätigt (sofort freigegeben) oder lehnt ab
create or replace function public.kasse_access_decide(p_id uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k public.kasse_access%rowtype; v_name text;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into k from public.kasse_access where id = p_id for update;
  if not found then return jsonb_build_object('error', 'missing'); end if;
  select nickname into v_name from public.profiles where id = k.user_id;
  if k.status <> 'pending' then
    return jsonb_build_object('status', k.status, 'code', null, 'nickname', v_name, 'already', true);
  end if;
  -- Eine ältere Freigabe desselben Kontos für dieses Event endet; es gilt die neue
  update public.kasse_access set status = 'ended', ended_at = clock_timestamp()
   where user_id = k.user_id and event_id = k.event_id and status = 'unlocked';
  if p_approve then
    update public.kasse_access set status = 'unlocked', decided_by = auth.uid(), decided_at = clock_timestamp(),
      unlocked_at = clock_timestamp(), code = null where id = p_id;
  else
    update public.kasse_access set status = 'denied', decided_by = auth.uid(), decided_at = clock_timestamp() where id = p_id;
  end if;
  update public.notifications set read_at = coalesce(read_at, now()) where kasse_access_id = p_id and kind::text = 'kasse_request';
  if k.user_id <> auth.uid() then
    insert into public.notifications (user_id, actor_id, kind, kasse_access_id) values (k.user_id, auth.uid(), 'kasse_answer', p_id);
  end if;
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1, false, ''kasse'', $2, null, $3)'
      using k.event_id, case when p_approve then 'access_approve' else 'access_deny' end, jsonb_build_object('name', v_name);
  end if;
  return jsonb_build_object('status', case when p_approve then 'unlocked' else 'denied' end, 'code', null, 'nickname', v_name, 'user', k.user_id);
end;
$$;

-- Tageskasse verlassen; p_event null = alle Events (beim Abmelden)
create or replace function public.kasse_access_leave(p_event uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if auth.uid() is null then return jsonb_build_object('state', 'none'); end if;
  for r in update public.kasse_access set status = 'ended', ended_at = clock_timestamp()
            where user_id = auth.uid() and status in ('unlocked', 'pending') and (p_event is null or event_id = p_event)
            returning event_id, status loop
    if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
      execute 'select public.staff_log_add($1, false, ''kasse'', ''access_end'', null, null)' using r.event_id;
    end if;
  end loop;
  -- Offene Anfragen bei den Admins als erledigt markieren
  update public.notifications n set read_at = coalesce(n.read_at, now())
    from public.kasse_access k
   where n.kasse_access_id = k.id and k.user_id = auth.uid() and k.status = 'ended' and n.kind::text = 'kasse_request';
  return jsonb_build_object('state', 'none');
end;
$$;

revoke all on function public.kasse_access_leave(uuid) from public, anon;
grant execute on function public.kasse_access_leave(uuid) to authenticated;

-- Das alte Einmal-Passwort gibt es nicht mehr
create or replace function public.kasse_access_unlock(p_event uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  return public.kasse_access_status(p_event);
end;
$$;
