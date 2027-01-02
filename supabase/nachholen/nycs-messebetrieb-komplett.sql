-- NYCS: WLAN, Catering und ausdrücklich gewünschte 50 Messe-Scans in EINER SQL-Datei.
-- WLAN und Catering bleiben leer/geschlossen; nur der bestehende QR-Preischeck wird zeitbeschränkt aktiviert.
-- Entspricht den Migrationen 20270101090000 und 20270101100000.
begin;
set local lock_timeout = '5s';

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

-- Eventbezogener Händler-Cateringservice. Standard: geschlossen, leere Karte, kein Personal freigegeben.

create table if not exists public.catering_config (
 event_id uuid primary key references public.events(id) on delete cascade,
 enabled boolean not null default false,
 wait_minutes integer check (wait_minutes between 1 and 240)
);
create table if not exists public.catering_staff (
 event_id uuid not null references public.events(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 primary key(event_id,user_id)
);
create table if not exists public.catering_stands (
 event_id uuid not null references public.events(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 stand_nr integer not null check(stand_nr between 1 and 9999),
 primary key(event_id,user_id,stand_nr)
);
create table if not exists public.catering_menu (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 category text not null check(category in ('drink','food','snack')),
 price_cents integer not null check(price_cents between 0 and 100000),
 available boolean not null default false
);
create index if not exists catering_menu_event on public.catering_menu(event_id);
create table if not exists public.catering_orders (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null references public.events(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 request_id uuid not null,
 stand_nr integer not null,
 items jsonb not null,
 total_cents integer not null,
 status text not null default 'requested' check(status in ('requested','preparing','delivered','cancelled')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(event_id,user_id,request_id)
);
create index if not exists catering_orders_event on public.catering_orders(event_id,created_at desc);
alter table public.catering_config enable row level security;
alter table public.catering_staff enable row level security;
alter table public.catering_stands enable row level security;
alter table public.catering_menu enable row level security;
alter table public.catering_orders enable row level security;
revoke all on public.catering_config,public.catering_staff,public.catering_stands,public.catering_menu,public.catering_orders from public,anon,authenticated;

-- Bestehender geprüfter Hallenplan: interne Stand-ID, Odoo-Kontakt. Nicht nach Name oder frei eingegebenem Text zuordnen.
create or replace function public._catering_stands(p_event uuid,p_user uuid)
returns table(stand_nr integer) language sql stable security definer set search_path='' as $$
 select s.stand_nr from public.catering_stands s where s.event_id=p_event and s.user_id=p_user
 union
 select m.nr from (values
   (33,326),
   (7,283),
   (11,68),
   (19,82),
   (34,67),
   (2,87),
   (9,317),
   (40,371),
   (6,409),
   (4,305),
   (17,279),
   (43,336),
   (5,390),
   (3,260),
   (37,311),
   (10,75),
   (24,19),
   (21,324),
   (27,277),
   (12,284),
   (36,286),
   (30,393),
   (42,391),
   (25,290),
   (14,270),
   (29,288),
   (13,59),
   (45,80),
   (44,407),
   (15,247),
   (16,299),
   (23,58),
   (26,50),
   (28,281),
   (32,73),
   (38,310),
   (39,267),
   (41,320),
   (20,349),
   (22,25)
 ) m(nr,partner_id)
 join public.dealer_bookings b on b.event_id=p_event and b.odoo_partner_id=m.partner_id
 join auth.users u on u.id=p_user and u.email_confirmed_at is not null and lower(trim(u.email))=b.email
 where p_event='c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid
   and not exists(select 1 from public.catering_stands s where s.event_id=p_event and s.user_id=p_user);
$$;
create or replace function public._catering_dealer(p_event uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public._dealer_events(auth.uid()) d
 join public.events e on e.id=d.event_id and e.published and e.ends_at>now()
 join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null
 join public.profiles p on p.id=u.id and p.nickname is not null
 where d.event_id=p_event);
$$;
create or replace function public._catering_staff(p_event uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.is_admin() or (public.is_team() and exists(select 1 from public.catering_staff s where s.event_id=p_event and s.user_id=auth.uid()));
$$;
create or replace function public.catering_events(p_staff boolean)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name) order by e.starts_at),'[]'::jsonb)
 from public.events e where e.published and e.ends_at>now() and
 case when p_staff then public._catering_staff(e.id) else public._catering_dealer(e.id) end;
$$;

create or replace function public.catering_get(p_event uuid,p_staff boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.catering_config%rowtype;
begin
 if not (case when p_staff then public._catering_staff(p_event) else public._catering_dealer(p_event) end)
 then raise exception 'forbidden' using errcode='42501';end if;
 select * into c from public.catering_config where event_id=p_event;
 return jsonb_build_object(
   'enabled',coalesce(c.enabled,false),'wait_minutes',c.wait_minutes,
   'photo_supported',to_regprocedure('public.catering_admin_item_v2(uuid,uuid,text,text,integer,boolean,text,text,text,uuid)') is not null,
   'menu',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'price_cents',price_cents,'available',available,'description',to_jsonb(catering_menu)->'description','photo_path',to_jsonb(catering_menu)->'photo_path') order by category,name)
     from public.catering_menu where event_id=p_event),'[]'::jsonb),
   'stands',case when not p_staff then coalesce((select jsonb_agg(stand_nr order by stand_nr) from public._catering_stands(p_event,auth.uid())),'[]'::jsonb) else '[]'::jsonb end,
   'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'stand_nr',o.stand_nr,'items',o.items,'total_cents',o.total_cents,'status',o.status,'created_at',o.created_at,'updated_at',o.updated_at)
      order by case when o.status in ('requested','preparing') then 0 else 1 end,o.created_at desc)
      from public.catering_orders o where o.event_id=p_event and (p_staff or o.user_id=auth.uid())),'[]'::jsonb)
 );
end;$$;

-- Die App schickt nur IDs, Stückzahl und angezeigten Preis. Preise werden auf dem Server gelesen.
create or replace function public.catering_request(p_event uuid,p_stand integer,p_request uuid,p_items jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_items jsonb; v_total integer; c public.catering_config%rowtype;
begin
 if not public._catering_dealer(p_event) then raise exception 'forbidden' using errcode='42501';end if;
 if not exists(select 1 from public._catering_stands(p_event,auth.uid()) s where s.stand_nr=p_stand) then raise exception 'invalid_stand';end if;
 if p_request is null then raise exception 'invalid_request';end if;
 -- Transaktion per Event serialisiert Menüänderung, Preisprüfung, Duplikat und Öffnung.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 select id into v_id from public.catering_orders where event_id=p_event and user_id=auth.uid() and request_id=p_request;
 if found then return v_id;end if;
 select * into c from public.catering_config where event_id=p_event;
 if not coalesce(c.enabled,false) or c.wait_minutes is null then raise exception 'closed';end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30 then raise exception 'invalid_items';end if;
 if exists(select 1 from jsonb_array_elements(p_items) i where jsonb_typeof(i) is distinct from 'object' or
    coalesce(i->>'id','') !~ '^[0-9a-fA-F-]{36}$' or coalesce(i->>'qty','') !~ '^[1-9][0-9]?$' or
    coalesce(i->>'price_cents','') !~ '^[0-9]{1,6}$') then raise exception 'invalid_items';end if;
 if exists(select 1 from jsonb_array_elements(p_items) i group by (i->>'id')::uuid having count(*)>1) or
    (select sum((i->>'qty')::int) from jsonb_array_elements(p_items) i)>50 then raise exception 'invalid_items';end if;
 select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'qty',(i->>'qty')::int,'price_cents',m.price_cents) order by m.category,m.name),
    sum(m.price_cents*(i->>'qty')::int)::int
 into v_items,v_total from jsonb_array_elements(p_items) i
 join public.catering_menu m on m.event_id=p_event and m.available and m.id=(i->>'id')::uuid and m.price_cents=(i->>'price_cents')::int;
 if v_items is null or jsonb_array_length(v_items)<>jsonb_array_length(p_items) then raise exception 'menu_changed';end if;
 if (select count(*) from public.catering_orders where event_id=p_event and user_id=auth.uid() and status in ('requested','preparing')) >= 3 then raise exception 'too_many_open';end if;
 insert into public.catering_orders(event_id,user_id,request_id,stand_nr,items,total_cents)
 values(p_event,auth.uid(),p_request,p_stand,v_items,v_total) returning id into v_id;
 return v_id;
end;$$;
create or replace function public.catering_status(p_event uuid,p_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public._catering_staff(p_event) then raise exception 'forbidden' using errcode='42501';end if;
 update public.catering_orders set status=p_status,updated_at=now()
 where event_id=p_event and id=p_id and
 ((status='requested' and p_status in ('preparing','cancelled')) or (status='preparing' and p_status in ('delivered','cancelled')));
 return found;
end;$$;

create or replace function public.catering_admin_get(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 return jsonb_build_object(
 'staff',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.nickname,'allowed',s.user_id is not null) order by p.nickname)
 from public.profiles p left join public.catering_staff s on s.user_id=p.id and s.event_id=p_event where p.role='team' and p.nickname is not null),'[]'::jsonb),
 'dealers',coalesce((select jsonb_agg(jsonb_build_object('id',a.user_id,'name',a.name,'stands',coalesce((select jsonb_agg(stand_nr) from public._catering_stands(p_event,a.user_id)),'[]'::jsonb)) order by a.name)
 from public.dealer_approvals a where a.event_id=p_event and a.status='approved'),'[]'::jsonb));
end;$$;
create or replace function public.catering_admin_config(p_event uuid,p_enabled boolean,p_wait integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 if p_enabled and (p_wait is null or not exists(select 1 from public.catering_menu where event_id=p_event and available)
 or not exists(select 1 from public.catering_staff s join public.profiles p on p.id=s.user_id and p.role='team' where s.event_id=p_event))
 then raise exception 'setup_missing';end if;
 insert into public.catering_config(event_id,enabled,wait_minutes) values(p_event,p_enabled,p_wait)
 on conflict(event_id) do update set enabled=excluded.enabled,wait_minutes=excluded.wait_minutes;
end;$$;
create or replace function public.catering_admin_item(p_event uuid,p_id uuid,p_name text,p_category text,p_price integer,p_available boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 if p_id is null then
   insert into public.catering_menu(event_id,name,category,price_cents,available) values(p_event,trim(p_name),p_category,p_price,p_available) returning id into v;
 else
   update public.catering_menu set name=trim(p_name),category=p_category,price_cents=p_price,available=p_available
   where id=p_id and event_id=p_event returning id into v;
   if v is null then raise exception 'invalid_item';end if;
 end if;
 return v;
end;$$;
create or replace function public.catering_admin_staff(p_event uuid,p_user uuid,p_allow boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 if p_allow then
   if not exists(select 1 from public.profiles where id=p_user and role='team') then raise exception 'invalid_staff';end if;
   insert into public.catering_staff(event_id,user_id) values(p_event,p_user) on conflict do nothing;
 else
   delete from public.catering_staff where event_id=p_event and user_id=p_user;
   if not exists(select 1 from public.catering_staff where event_id=p_event) then update public.catering_config set enabled=false where event_id=p_event;end if;
 end if;
end;$$;
create or replace function public.catering_admin_stands(p_event uuid,p_user uuid,p_stands integer[])
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 if not exists(select 1 from public.dealer_approvals where user_id=p_user and event_id=p_event and status='approved') then raise exception 'invalid_dealer';end if;
 if p_stands is null or cardinality(p_stands) not between 1 and 10 then raise exception 'invalid_stand';end if;
 -- NYCS: ausschließlich Stand-IDs des echten Plans; andere Veranstaltungen: individuell geprüfte Standnummer.
 if p_event='c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid and exists(select 1 from unnest(p_stands) s where s not in (
33,7,18,11,19,34,31,2,9,40,35,47,6,4,17,43,5,3,37,10,24,21,27,12,8,36,30,42,25,14,29,13,45,44,15,16,23,26,28,32,38,39,41,20,22
 )) then raise exception 'invalid_stand';end if;
 delete from public.catering_stands where event_id=p_event and user_id=p_user;
 insert into public.catering_stands(event_id,user_id,stand_nr) select p_event,p_user,s from unnest(p_stands) s group by s;
end;$$;

revoke all on function public._catering_stands(uuid,uuid),public._catering_dealer(uuid),public._catering_staff(uuid) from public,anon,authenticated;
revoke all on function public.catering_events(boolean),public.catering_get(uuid,boolean),public.catering_request(uuid,integer,uuid,jsonb),public.catering_status(uuid,uuid,text),public.catering_admin_get(uuid),public.catering_admin_config(uuid,boolean,integer),public.catering_admin_item(uuid,uuid,text,text,integer,boolean),public.catering_admin_staff(uuid,uuid,boolean),public.catering_admin_stands(uuid,uuid,integer[]) from public,anon;
grant execute on function public.catering_events(boolean),public.catering_get(uuid,boolean),public.catering_request(uuid,integer,uuid,jsonb),public.catering_status(uuid,uuid,text),public.catering_admin_get(uuid),public.catering_admin_config(uuid,boolean,integer),public.catering_admin_item(uuid,uuid,text,text,integer,boolean),public.catering_admin_staff(uuid,uuid,boolean),public.catering_admin_stands(uuid,uuid,integer[]) to authenticated;

-- NACH 20261229090000_messe_preischeck.sql UND 20261229110000_messe_preischeck_50.sql und erfolgreichem Test ausführen.
-- Zeitbeschränkt auf NYCS 03.01.2027, 10–18 Uhr MEZ; tatsächlicher Event-Zeitraum muss ebenfalls aktiv sein.
-- Der QR-Code selbst steht nicht in dieser Datei, nur sein SHA-256-Prüfwert.
-- Kein Zurücksetzen verbrauchter Zähler bei erneutem Ausführen.
do $$ begin
  if to_regprocedure('public.claim_messe_scan_with_left(uuid,text,uuid)') is null then
    raise exception '50-Scan-Limit-Migration fehlt: Messe-Modus nicht freigeschaltet.';
  end if;
  if not exists (select 1 from public.events e where e.id='c770cd6b-d38a-4269-ab29-d157e2c71f03' and e.published
    and e.starts_at < '2027-01-03T18:00:00+01:00'::timestamptz
    and e.ends_at > '2027-01-03T10:00:00+01:00'::timestamptz) then
    raise exception 'New Year Cardshow fehlt, ist unveröffentlicht oder hat kein passendes Zeitfenster.';
  end if;
  insert into public.messe_scan_events as m(event_id,code_hash,opens_at,closes_at,enabled,scan_max,ai_max)
  values ('c770cd6b-d38a-4269-ab29-d157e2c71f03','2356b27b8004413a4a82f9dd8057b28050f99e6b406aa3afe3df8ba9b6ee2067',
    '2027-01-03T10:00:00+01:00'::timestamptz,'2027-01-03T18:00:00+01:00'::timestamptz,true,25000,20000)
  on conflict(event_id) do update set enabled=true where m.code_hash=excluded.code_hash
    and m.opens_at=excluded.opens_at and m.closes_at=excluded.closes_at;
  if not found then raise exception 'Abweichender Messe-QR oder Zeitraum bereits konfiguriert; nichts überschrieben.'; end if;
end $$;
select event_id,enabled,opens_at,closes_at,scan_max,ai_max,scans,ai_calls
from public.messe_scan_events where event_id='c770cd6b-d38a-4269-ab29-d157e2c71f03';

commit;
