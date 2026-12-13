-- Tracacon · Eine Freigabe am Odoo-Verkaufsauftrag. Ohne aktivierten Import keine neuen Rechte.
-- Nach der Migration für die Rechnungsangaben aus #217. Vor Veröffentlichung in einer Testkopie prüfen.
begin;

alter table public.dealer_bookings
  add column if not exists portal_uid integer check (portal_uid > 0),
  add column if not exists portal_reason text,
  add column if not exists portal_shop jsonb,
  add column if not exists portal_live boolean not null default false,
  add column if not exists portal_read_at timestamptz;

-- Eine einmal hergestellte Verbindung darf durch eine geänderte E-Mail nicht auf ein
-- anderes Konto wandern. Ein Link allein verleiht keine Berechtigung.
create table if not exists public.dealer_portal_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  partner_id integer not null unique check (partner_id > 0),
  portal_uid integer not null unique check (portal_uid > 0),
  created_at timestamptz not null default now()
);
create table if not exists public.dealer_portal_checkpoint (
  singleton boolean primary key default true check(singleton),
  started timestamptz not null
);
alter table public.dealer_portal_links enable row level security;
alter table public.dealer_portal_checkpoint enable row level security;
revoke all on public.dealer_portal_links, public.dealer_portal_checkpoint from public, anon, authenticated;

-- Nur bestätigte E-Mail, fertiges Mitgliedsprofil und eindeutige Kontaktkette.
-- Geänderte Kontodaten, abgelaufene Daten und Sperren wirken bereits beim Lesen.
create or replace view public._dealer_portal_candidates as
select b.event_id, u.id as user_id, b.odoo_partner_id as partner_id, b.portal_uid,
       case when e.details->'dealers' @> jsonb_build_array(b.portal_shop) then b.portal_shop end as shop,
       b.portal_live as live, b.portal_read_at as checked_at,
       coalesce(nullif(b.portal_shop->>'name',''), p.nickname) as name
from public.dealer_bookings b
join public.events e on e.id=b.event_id and e.published and e.ends_at>now()
join auth.users u on lower(trim(u.email))=b.email and u.email_confirmed_at is not null
join public.profiles p on p.id=u.id and p.nickname is not null
where b.portal_uid is not null and b.odoo_partner_id is not null and b.portal_reason='ready'
  and b.portal_read_at > now()-interval '24 hours'
  and not exists (select 1 from auth.users alt where lower(trim(alt.email))=b.email and alt.id<>u.id)
  and not exists (select 1 from public.dealer_approvals a
      where a.user_id=u.id and a.event_id=b.event_id and a.status='rejected')
  and not exists (
    select 1 from public.dealer_bookings other
    join public.events ev on ev.id=other.event_id and ev.published and ev.ends_at>now()
    where (other.email=b.email and (other.odoo_partner_id is distinct from b.odoo_partner_id
      or (other.portal_uid is not null and other.portal_uid<>b.portal_uid)))
       or ((other.odoo_partner_id=b.odoo_partner_id or other.portal_uid=b.portal_uid) and other.email<>b.email)
  )
  and not exists (
    select 1 from public.dealer_portal_links l
    where (l.user_id=u.id or l.partner_id=b.odoo_partner_id or l.portal_uid=b.portal_uid)
      and (l.user_id<>u.id or l.partner_id<>b.odoo_partner_id or l.portal_uid<>b.portal_uid)
  );
revoke all on public._dealer_portal_candidates from public, anon, authenticated;

create or replace function public._bind_dealer_portal(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.dealer_portal_links(user_id,partner_id,portal_uid)
  select distinct c.user_id,c.partner_id,c.portal_uid
  from public._dealer_portal_candidates c
  where c.live and (p_user is null or c.user_id=p_user)
  on conflict do nothing;
$$;
revoke all on function public._bind_dealer_portal(uuid) from public, anon, authenticated;

-- Der normale Import bleibt für die bisherige App bestehen. Der erweiterte Import
-- übernimmt Kontakte und Freigabe in einer Transaktion und verwirft veraltete Antworten.
create or replace function public.sync_dealer_portal(p jsonb, p_started timestamptz, p_live boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if p is null or jsonb_typeof(p)<>'array' or p_started is null or p_live is null
     or p_started > now()+interval '2 minutes' or p_started < now()-interval '15 minutes'
     or exists (select 1 from jsonb_array_elements(p) v
                where jsonb_typeof(v->'bookings') is distinct from 'array' or v->>'odoo_id' is null)
     or exists (select 1 from jsonb_array_elements(p) v group by v->>'odoo_id' having count(*)>1)
  then raise exception 'invalid_dealer_snapshot'; end if;
  insert into public.dealer_portal_checkpoint as s (singleton,started) values (true,p_started)
    on conflict (singleton) do update set started=excluded.started where s.started<excluded.started;
  if not found then return 0; end if;
  if exists (select 1 from jsonb_array_elements(p) v, jsonb_array_elements(v->'bookings') x
             group by v->>'odoo_id',lower(trim(x->>'email')) having count(*)>1)
  then raise exception 'duplicate_dealer_contact'; end if;
  n := public.sync_dealer_bookings(p);
  with incoming as (
    select ev.id as event_id, lower(trim(x->>'email')) as email,
      case when x->>'portal_uid' ~ '^[1-9][0-9]{0,8}$' then (x->>'portal_uid')::int end as uid,
      case when x->>'portal_reason' in ('ready','ambiguous','account','contact') then x->>'portal_reason' else 'unavailable' end as reason,
      x->'portal_shop' as shop
    from jsonb_array_elements(p) v
    cross join lateral jsonb_array_elements(v->'bookings') x
    join public.events ev on ev.odoo_id=(v->>'odoo_id')::int
  )
  update public.dealer_bookings b set portal_read_at=p_started, portal_live=p_live,
    portal_uid=i.uid, portal_reason=i.reason,
    -- Nur Daten, die für genau diesen Termin bereits öffentlich sind. Keine privaten Rechnungsfelder.
    portal_shop=case when jsonb_typeof(i.shop)='object' and length(trim(i.shop->>'name'))>0
                    and exists (select 1 from public.events e where e.id=i.event_id
                      and e.details->'dealers' @> jsonb_build_array(i.shop))
                then jsonb_build_object('name',i.shop->'name','link_url',i.shop->'link_url','link_label',i.shop->'link_label',
                            'logo_url',i.shop->'logo_url','tcgs',i.shop->'tcgs','products',i.shop->'products','other',i.shop->'other') end
  from incoming i where b.event_id=i.event_id and b.email=i.email;
  if p_live then perform public._bind_dealer_portal(null);
  else update public.dealer_bookings set portal_live=false where portal_live; end if;
  return n;
end;
$$;
revoke all on function public.sync_dealer_portal(jsonb,timestamptz,boolean) from public, anon, authenticated;
grant execute on function public.sync_dealer_portal(jsonb,timestamptz,boolean) to service_role;

create or replace view public._dealer_portal_active as
select c.* from public._dealer_portal_candidates c
join public.dealer_portal_links l on l.user_id=c.user_id and l.partner_id=c.partner_id and l.portal_uid=c.portal_uid
where c.live;
revoke all on public._dealer_portal_active from public, anon, authenticated;

-- Keine Änderung an manuellen Freigaben, Einladungen oder Ablehnungen.
-- Noch offene Anträge gelten nur während einer aktiven Freigabe als erledigt.
create or replace view public._dealer_access as
select coalesce(a.user_id,b.user_id) as user_id, coalesce(a.event_id,b.event_id) as event_id,
       coalesce(b.name,a.name) as name, a.note, a.created_at,
       case when b.user_id is not null then 'approved' else a.status end as status,
       case when b.user_id is not null and a.status is distinct from 'approved' then 'odoo' else a.source end as source,
       b.user_id is not null as linked, b.shop
  from public.dealer_approvals a full join public._dealer_portal_active b
    on a.event_id=b.event_id and a.user_id=b.user_id;
revoke all on public._dealer_access from public, anon, authenticated;

create or replace function public._dealer_events(p_user uuid)
returns table (event_id uuid, name text) language sql stable security definer set search_path = '' as $$
  select a.event_id,a.name from public._dealer_access a
  where a.user_id=p_user and a.status='approved'
    and (not a.linked or a.shop is not null or auth.uid()=p_user or public.is_team());
$$;

-- Die App darf nur die eigene Verbindung aktualisieren. Keine E-Mail, Kontakt-ID oder Rolle als Eingabe.
create or replace function public.enter_dealer_portal()
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return false; end if;
  perform public._bind_dealer_portal(auth.uid());
  return exists(select 1 from public._dealer_portal_active where user_id=auth.uid());
end;
$$;
revoke all on function public.enter_dealer_portal() from public,anon;
grant execute on function public.enter_dealer_portal() to authenticated;

create or replace function public.my_dealer_portal()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id',c.event_id,'event',e.name,
    'shop',c.shop,'checked_at',c.checked_at) order by e.starts_at),'[]'::jsonb)
  from public._dealer_portal_active c join public.events e on e.id=c.event_id where c.user_id=auth.uid();
$$;
revoke all on function public.my_dealer_portal() from public,anon;
grant execute on function public.my_dealer_portal() to authenticated;

-- Nur für den Versand des persönlichen Anmeldecodes durch den Server. Kein öffentlicher Adressabgleich.
create or replace function public.dealer_portal_code_allowed(p_email text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dealer_bookings b join public.events e on e.id=b.event_id
    where b.email=lower(trim(p_email)) and b.portal_live and b.portal_reason='ready'
      and b.portal_uid is not null and b.odoo_partner_id is not null and e.published and e.ends_at>now()
      and b.portal_read_at>now()-interval '24 hours'
      and not exists (select 1 from public.dealer_bookings b2 join public.events e2 on e2.id=b2.event_id
         where e2.published and e2.ends_at>now() and (
           (b2.email=b.email and (b2.odoo_partner_id is distinct from b.odoo_partner_id
             or (b2.portal_uid is not null and b2.portal_uid<>b.portal_uid)))
           or ((b2.odoo_partner_id=b.odoo_partner_id or b2.portal_uid=b.portal_uid) and b2.email<>b.email)))
      -- Der erste Zugang ist auch ohne App-Konto möglich. Eine bestehende
      -- Bindung, eine Ablehnung oder ein anderes Konto verhindern den Versand.
      and (select count(*) from auth.users u where lower(trim(u.email))=b.email) <= 1
      and not exists (select 1 from public.dealer_portal_links l
        left join auth.users u on lower(trim(u.email))=b.email
        where (l.user_id=u.id or l.partner_id=b.odoo_partner_id or l.portal_uid=b.portal_uid)
          and (l.user_id is distinct from u.id or l.partner_id<>b.odoo_partner_id or l.portal_uid<>b.portal_uid))
      and not exists (select 1 from auth.users u join public.profiles pr on pr.id=u.id
        left join public.dealer_approvals a on a.user_id=u.id and a.event_id=b.event_id
        where lower(trim(u.email))=b.email and (pr.role in ('team','admin') or a.status='rejected')));
$$;
revoke all on function public.dealer_portal_code_allowed(text) from public,anon,authenticated;
grant execute on function public.dealer_portal_code_allowed(text) to service_role;


create or replace function public.my_dealer_requests()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'event', e.name, 'name', a.name, 'status', a.status)
                            order by e.starts_at), '[]'::jsonb)
    from public._dealer_access a
    join public.events e on e.id = a.event_id
   where a.user_id = auth.uid();
$$;

create or replace function public.team_dealer_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', a.user_id, 'event_id', a.event_id, 'event', e.name, 'nickname', p.nickname,
             'name', a.name, 'note', a.note, 'created_at', a.created_at,
             'booking', (select b.name from public.dealer_bookings b
                           join auth.users u on u.id = a.user_id and u.email_confirmed_at is not null and lower(u.email) = b.email
                          where b.event_id = a.event_id)
           ) order by a.created_at)
      from public._dealer_access a
      join public.events e on e.id = a.event_id
      join public.profiles p on p.id = a.user_id
     where a.status = 'pending'
  ), '[]'::jsonb);
end;
$$;

create or replace function public.team_dealer_accounts(p_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'nickname', p.nickname, 'odoo_partner_id', b.odoo_partner_id,
                                          'user_id', p.id, 'status', a.status) ||
                                   case when b.portal_read_at is null then '{}'::jsonb
                                    else jsonb_build_object('portal', case
                                            when b.portal_read_at <= now()-interval '24 hours' then 'expired'
                                            when a.status='rejected' then 'rejected'
                                            when a.linked then 'linked'
                                            when b.portal_reason is distinct from 'ready' then b.portal_reason
                                            when p.nickname is null then 'waiting'
                                            when exists (select 1 from public._dealer_portal_candidates c
                                                         where c.event_id=p_event and c.user_id=p.id) then 'preview'
                                            else 'ambiguous' end) end order by b.name)
        from public.dealer_bookings b
        left join auth.users u on lower(u.email) = b.email and u.email_confirmed_at is not null
        left join public.profiles p on p.id = u.id
        left join public._dealer_access a on a.user_id = p.id and a.event_id = b.event_id
       where b.event_id = p_event
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('code', i.code, 'name', i.name, 'nickname', p.nickname, 'created_at', i.created_at)
                       order by i.created_at desc)
        from public.dealer_invites i
        left join public.profiles p on p.id = i.used_by
       where i.event_id = p_event
    ), '[]'::jsonb),
    'approvals', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', a.name, 'nickname', p.nickname,
                                          'status', a.status, 'source', a.source) order by a.name)
        from public._dealer_access a
        join public.profiles p on p.id = a.user_id
       where a.event_id = p_event and a.status <> 'pending'
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.dealer_request(p_event uuid, p_name text, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := trim(coalesce(p_name, ''));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_status text;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_user and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  if length(v_name) not between 1 and 60 then return 'name'; end if;
  if length(v_note) > 300 then return 'note'; end if;
  if not exists (select 1 from public.events e where e.id = p_event and e.published and e.ends_at > now()) then
    return 'event';
  end if;
  select status into v_status from public._dealer_access where user_id = v_user and event_id = p_event;
  if v_status = 'approved' then return 'approved'; end if;
  if v_status = 'rejected' then return 'rejected'; end if;
  insert into public.dealer_approvals (user_id, event_id, name, note, status, source)
  values (v_user, p_event, v_name, v_note, 'pending', 'request')
  on conflict (user_id, event_id) do update set name = excluded.name, note = excluded.note;
  return 'ok';
end;
$$;

create or replace function public.event_stand_shops(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'nickname', p.nickname,
           'odoo_partner_id', (
             select b.odoo_partner_id
               from public.dealer_bookings b
               join auth.users u on u.id = x.user_id and u.email_confirmed_at is not null and lower(u.email) = b.email
              where b.event_id = p_event
           ),
           'stand_nr', (
             select c.stand_nr from public.dealer_challenge_entries c
              where c.event_id = p_event and c.user_id = x.user_id and c.status = 'approved'
           ),
           'shop_name', case when x.linked then x.shop->>'name' else d.shop_name end,
           'logo', case when x.linked then x.shop->>'logo_url' when d.logo_id is not null then d.user_id || '/' || d.logo_id || '.jpg' end,
           'listings', (select count(*) from public.listings l where l.owner_id = x.user_id and l.status = 'active')
         ) order by p.nickname), '[]'::jsonb)
    from (
      select a.user_id, a.linked, a.shop from public._dealer_access a
       where a.event_id=p_event and a.status='approved' and (not a.linked or a.shop is not null)
    ) x
    join public.profiles p on p.id = x.user_id
    left join public.dealer_profiles d on d.user_id = x.user_id
   where p.nickname is not null
     and public.can_view_profile(x.user_id)
     and exists (select 1 from public.events e where e.id = p_event and e.published);
$$;

create or replace function public.event_stand_infos(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'nickname', p.nickname,
           'odoo_partner_id', (
             select b.odoo_partner_id
               from public.dealer_bookings b
               join auth.users u on u.id = x.user_id and u.email_confirmed_at is not null and lower(u.email) = b.email
              where b.event_id = p_event
           ),
           'stand_nr', (
             select c.stand_nr from public.dealer_challenge_entries c
              where c.event_id = p_event and c.user_id = x.user_id and c.status = 'approved'
           ),
           'shop_name', case when x.linked then x.shop->>'name' else d.shop_name end,
           'logo', case when x.linked then x.shop->>'logo_url' when d.logo_id is not null then d.user_id || '/' || d.logo_id || '.jpg' end,
           'listings', (select count(*) from public.listings l where l.owner_id = x.user_id and l.status = 'active'),
           'about', d.about,
           'link_url', case when x.linked then x.shop->>'link_url' else d.link_url end,
           'city', d.city,
           'shop_address', d.shop_address,
           'tcgs', coalesce(case when o.user_id is not null and cardinality(o.tcgs) > 0 then o.tcgs end,
             case when x.linked then array(select jsonb_array_elements_text(x.shop->'tcgs')) else d.tcgs end, '{}'),
           'products', coalesce(case when o.user_id is not null and cardinality(o.products) > 0 then o.products end,
             case when x.linked then array(select jsonb_array_elements_text(x.shop->'products')) else d.products end, '{}'),
           'note', o.note
         ) order by p.nickname), '[]'::jsonb)
    from (
      select a.user_id, a.linked, a.shop from public._dealer_access a
       where a.event_id=p_event and a.status='approved' and (not a.linked or a.shop is not null)
    ) x
    join public.profiles p on p.id = x.user_id
    left join public.dealer_profiles d on d.user_id = x.user_id
    left join public.dealer_event_offers o on o.event_id = p_event and o.user_id = x.user_id
   where p.nickname is not null
     and public.can_view_profile(x.user_id)
     and exists (select 1 from public.events e where e.id = p_event and e.published);
$$;

create or replace function public.profile_dealer_overview(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'event_id', e.id,
           'event', e.name,
           'starts_at', e.starts_at,
           'ends_at', e.ends_at,
           'venue', e.venue,
           'city', e.city,
           'website_url', e.website_url,
           'cover_url', case when e.details->>'cover_url' ~* '^https://' then e.details->>'cover_url' end,
           'published', e.published,
           'name', d.name,
           'odoo_partner_id', (
             select b.odoo_partner_id
               from public.dealer_bookings b
               join auth.users u on u.id = p_id and u.email_confirmed_at is not null and lower(u.email) = b.email
              where b.event_id = e.id
           ),
           'shop', case when a.linked then a.shop else (
             select x from jsonb_array_elements(case when jsonb_typeof(e.details->'dealers') = 'array' then e.details->'dealers' else '[]'::jsonb end) x
              where lower(trim(x->>'name')) = lower(trim(d.name))
              limit 1
           ) end,
           'offer', (
             select jsonb_build_object('tcgs', to_jsonb(o.tcgs), 'products', to_jsonb(o.products), 'note', o.note)
               from public.dealer_event_offers o
              where o.event_id = e.id and o.user_id = p_id
           ),
           'challenge', (
             select jsonb_build_object(
                      'status', c.status,
                      'stand_nr', c.stand_nr,
                      'display_name', c.display_name,
                      'avatar', c.user_id || '/' || c.avatar_id || '.jpg',
                      'claims', case when v.own then (select count(*) from public.event_station_claims s where s.station_id = c.station_id) end
                    )
               from public.dealer_challenge_entries c
              where c.event_id = e.id and c.user_id = p_id and (c.status = 'approved' or v.own)
           )
         ) order by e.starts_at desc), '[]'::jsonb)
    from (select distinct on (event_id) event_id, name from public._dealer_events(p_id)) d
    join public.events e on e.id = d.event_id
    join public._dealer_access a on a.user_id=p_id and a.event_id=e.id
   cross join lateral (select (auth.uid() = p_id or public.is_team()) as own) v
   where public.can_view_profile(p_id)
     and (e.published or v.own);
$$;

-- Bei einem zugeordneten Händler stammt das öffentliche Profil aus einem freigegebenen
-- Termin. Bereits in der App verfasste Zusatztexte und Angebote bleiben davon getrennt.
create or replace function public.profile_dealer_shop(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s jsonb;
  d public.dealer_profiles;
begin
  if public.can_view_profile(p_id) is not true then return null; end if;
  select * into d from public.dealer_profiles where user_id=p_id;
  select c.shop into s from public._dealer_portal_active c join public.events e on e.id=c.event_id
    where c.user_id=p_id order by (c.shop is null),e.starts_at,c.event_id limit 1;
  if found then
    if s is null then return null; end if;
    return jsonb_build_object('shop_name',s->>'name','about',d.about,'link_url',s->>'link_url',
                                'logo',s->>'logo_url','tcgs',s->'tcgs','products',s->'products');
  end if;
  if d.user_id is not null and (exists(select 1 from public._dealer_events(p_id))
      or (p_id=auth.uid() and public.is_team())) then
    return jsonb_build_object('shop_name',d.shop_name,'about',d.about,'link_url',d.link_url,
        'logo',case when d.logo_id is not null then d.user_id || '/' || d.logo_id || '.jpg' end,
        'tcgs',to_jsonb(d.tcgs),'products',to_jsonb(d.products));
  end if;
  return null;
end;
$$;

commit;
