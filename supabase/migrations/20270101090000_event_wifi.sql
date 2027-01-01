-- Event-specific Wi-Fi access. No venue credentials are seeded.
-- Only approved guest credentials are public; all private reads are authorized in the DB.
create table if not exists public.event_wifi (
  event_id uuid not null references public.events(id) on delete cascade,
  audience text not null check (audience in ('guest','dealer','team')),
  ssid text not null check (octet_length(ssid) between 1 and 32 and length(trim(ssid)) > 0),
  password text not null default '' check (char_length(password) <= 128),
  enabled boolean not null default false,
  public_approved boolean not null default false,
  available_from timestamptz not null,
  available_until timestamptz not null,
  primary key(event_id,audience),
  check (available_from < available_until),
  check (audience = 'guest' or not public_approved),
  check (audience <> 'guest' or not enabled or public_approved)
);
alter table public.event_wifi enable row level security;
revoke all on public.event_wifi from public, anon, authenticated;
-- No direct table policy. RPCs are the sole application interface.
create or replace function public.event_wifi_read(p_event uuid, p_credentials boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    case when p_credentials then jsonb_build_object('audience',w.audience,'ssid',w.ssid,'password',w.password)
    else jsonb_build_object('audience',w.audience) end
    order by case w.audience when 'guest' then 1 when 'dealer' then 2 else 3 end
  ),'[]'::jsonb)
  from public.event_wifi w
  join public.events e on e.id=w.event_id and e.published
  where w.event_id=p_event and w.enabled and now() >= w.available_from and now() < w.available_until
    and (
      (w.audience='guest' and w.public_approved)
      or (w.audience='dealer' and (
        public.is_admin() or (
          public.is_dealer_for(p_event)
          and exists (select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null)
        )
      ))
      or (w.audience='team' and public.is_team())
    );
$$;

create or replace function public.event_wifi_admin_read(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'audience',w.audience,'ssid',w.ssid,'password',w.password,'enabled',w.enabled,
    'public_approved',w.public_approved,'available_from',w.available_from,'available_until',w.available_until
  )) from public.event_wifi w where w.event_id=p_event),'[]'::jsonb);
end;
$$;

create or replace function public.event_wifi_admin_save(
  p_event uuid,p_audience text,p_ssid text,p_password text,p_enabled boolean,
  p_public_approved boolean,p_from timestamptz,p_until timestamptz
) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_audience is null or p_audience not in ('guest','dealer','team') or p_ssid is null
     or p_password is null or p_enabled is null or p_public_approved is null
     or not exists(select 1 from public.events where id=p_event) then
    raise exception 'invalid' using errcode='22023';
  end if;
  -- Clearing name with access disabled removes the saved network.
  if p_ssid='' and not p_enabled then
    delete from public.event_wifi where event_id=p_event and audience=p_audience;
    return true;
  end if;
  if octet_length(p_ssid) not between 1 and 32 or length(trim(p_ssid))=0 or length(p_password)>128
     or p_from is null or p_until is null or p_from>=p_until
     or (p_audience='guest' and p_enabled and not p_public_approved)
     or (p_audience<>'guest' and p_public_approved) then
    raise exception 'invalid' using errcode='22023';
  end if;
  insert into public.event_wifi(event_id,audience,ssid,password,enabled,public_approved,available_from,available_until)
  values(p_event,p_audience,p_ssid,p_password,p_enabled,p_public_approved,p_from,p_until)
  on conflict(event_id,audience) do update set ssid=excluded.ssid,password=excluded.password,
    enabled=excluded.enabled,public_approved=excluded.public_approved,
    available_from=excluded.available_from,available_until=excluded.available_until;
  return true;
end;
$$;
revoke all on function public.event_wifi_read(uuid,boolean) from public;
grant execute on function public.event_wifi_read(uuid,boolean) to anon,authenticated;
revoke all on function public.event_wifi_admin_read(uuid) from public,anon;
grant execute on function public.event_wifi_admin_read(uuid) to authenticated;
revoke all on function public.event_wifi_admin_save(uuid,text,text,text,boolean,boolean,timestamptz,timestamptz) from public,anon;
grant execute on function public.event_wifi_admin_save(uuid,text,text,text,boolean,boolean,timestamptz,timestamptz) to authenticated;
