-- Stand-Catering: kurze Beschreibungen und optionale private, eventbezogene Produktbilder.
-- Keine Menüdaten oder Preise werden angelegt. Bestehende Bestellungen bleiben unverändert.
begin;
set local lock_timeout = '5s';
alter table public.catering_menu add column if not exists description text not null default '' check (char_length(description)<=300);
alter table public.catering_menu add column if not exists photo_path text;
create unique index if not exists catering_menu_photo_path on public.catering_menu(photo_path) where photo_path is not null;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('catering-photos','catering-photos',false,524288,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- Nur aktuelle, referenzierte Bilder für Händler und freigegebenes Catering-Team.
-- Admins dürfen zusätzlich neue Uploads ansehen und verwaiste Bilder löschen.
create or replace function public.catering_photo_access(p_path text,p_operation text)
returns boolean language sql stable security definer set search_path='' as $$
 select case
   when auth.uid() is null or p_path is null or p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$' then false
   when p_operation='upload' then public.is_admin() and exists(select 1 from public.events e where e.id::text=split_part(p_path,'/',1))
   when p_operation='delete' then public.is_admin() and not exists(select 1 from public.catering_menu m where m.photo_path=p_path)
   when p_operation='read' then public.is_admin() or exists(select 1 from public.catering_menu m where m.photo_path=p_path and
     (public._catering_dealer(m.event_id) or public._catering_staff(m.event_id)))
   else false end;
$$;
revoke all on function public.catering_photo_access(text,text) from public,anon;
grant execute on function public.catering_photo_access(text,text) to authenticated;
drop policy if exists catering_photo_upload on storage.objects;
create policy catering_photo_upload on storage.objects for insert to authenticated
with check(bucket_id='catering-photos' and public.catering_photo_access(name,'upload'));
drop policy if exists catering_photo_read on storage.objects;
create policy catering_photo_read on storage.objects for select to authenticated
using(bucket_id='catering-photos' and public.catering_photo_access(name,'read'));
drop policy if exists catering_photo_delete on storage.objects;
create policy catering_photo_delete on storage.objects for delete to authenticated
using(bucket_id='catering-photos' and public.catering_photo_access(name,'delete'));

-- Nur die aktuelle Menü-Referenz, niemals ein vom Client angeforderter beliebiger Speicherpfad.
create or replace function public.catering_photo_path(p_event uuid,p_item uuid)
returns text language plpgsql stable security definer set search_path='' as $$
begin
 if not (public._catering_dealer(p_event) or public._catering_staff(p_event)) then raise exception 'forbidden' using errcode='42501';end if;
 return (select photo_path from public.catering_menu where event_id=p_event and id=p_item);
end;$$;
revoke all on function public.catering_photo_path(uuid,uuid) from public,anon;
grant execute on function public.catering_photo_path(uuid,uuid) to authenticated;

-- Das bestehende RPC bleibt kompatibel: beim Speichern von Preis o.ä. bleiben Beschreibung und Foto erhalten.
-- Neue Oberfläche speichert beides atomar. Ein Bild wird nur referenziert, wenn es im privaten Event-Ordner liegt.
drop function if exists public.catering_admin_item_v2(uuid,uuid,text,text,integer,boolean,text,text,text);
create or replace function public.catering_admin_item_v2(p_event uuid,p_id uuid,p_name text,p_category text,p_price integer,
 p_available boolean,p_description text,p_photo_action text,p_photo_path text,p_create_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid; existing_event uuid;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if p_photo_action is null or p_photo_action not in ('keep','replace','remove') or
   (p_photo_action<>'replace' and p_photo_path is not null) then raise exception 'invalid_photo';end if;
 if p_photo_action='replace' and (p_photo_path is null or not public.catering_photo_access(p_photo_path,'upload')
   or split_part(p_photo_path,'/',1)<>p_event::text
   or not exists(select 1 from storage.objects where bucket_id='catering-photos' and name=p_photo_path))
 then raise exception 'invalid_photo';end if;
 if p_description is null or char_length(trim(p_description))>300 then raise exception 'invalid_description';end if;
 -- Stabiler neuer Produktschlüssel über verlorene Antworten hinweg. Dieselbe UUID kann
 -- ausschließlich dasselbe Produkt in derselben Messe wieder bearbeiten. Der alte RPC bleibt unverändert.
 if (p_id is null and p_create_id is null) or (p_id is not null and p_create_id is not null) then raise exception 'invalid_item';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 if p_id is null then
   select event_id into existing_event from public.catering_menu where id=p_create_id;
   if found then
     if existing_event<>p_event then raise exception 'invalid_item';end if;
     v:=public.catering_admin_item(p_event,p_create_id,p_name,p_category,p_price,p_available);
   else
     insert into public.catering_menu(id,event_id,name,category,price_cents,available)
       values(p_create_id,p_event,trim(p_name),p_category,p_price,p_available) returning id into v;
   end if;
 else
   v:=public.catering_admin_item(p_event,p_id,p_name,p_category,p_price,p_available);
 end if;
 update public.catering_menu set description=trim(p_description),photo_path=case p_photo_action
   when 'replace' then p_photo_path when 'remove' then null else photo_path end
 where event_id=p_event and id=v;
 return v;
end;$$;
revoke all on function public.catering_admin_item_v2(uuid,uuid,text,text,integer,boolean,text,text,text,uuid) from public,anon;
grant execute on function public.catering_admin_item_v2(uuid,uuid,text,text,integer,boolean,text,text,text,uuid) to authenticated;
create or replace function public.catering_get(p_event uuid,p_staff boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.catering_config%rowtype;
begin
 if not (case when p_staff then public._catering_staff(p_event) else public._catering_dealer(p_event) end)
 then raise exception 'forbidden' using errcode='42501';end if;
 select * into c from public.catering_config where event_id=p_event;
 return jsonb_build_object(
   'enabled',coalesce(c.enabled,false),'wait_minutes',c.wait_minutes,'photo_supported',true,
   'menu',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'price_cents',price_cents,'available',available,'description',description,'photo_path',photo_path) order by category,name)
     from public.catering_menu where event_id=p_event),'[]'::jsonb),
   'stands',case when not p_staff then coalesce((select jsonb_agg(stand_nr order by stand_nr) from public._catering_stands(p_event,auth.uid())),'[]'::jsonb) else '[]'::jsonb end,
   'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'stand_nr',o.stand_nr,'items',o.items,'total_cents',o.total_cents,'status',o.status,'created_at',o.created_at,'updated_at',o.updated_at)
      order by case when o.status in ('requested','preparing') then 0 else 1 end,o.created_at desc)
      from public.catering_orders o where o.event_id=p_event and (p_staff or o.user_id=auth.uid())),'[]'::jsonb)
 );
end;$$;


commit;
