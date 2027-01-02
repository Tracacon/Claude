-- NYCS: menu stays visible, new order acceptance starts 03 Jan 2027 at 10:00 CET.
-- The saved enable switch arms the schedule; a missing verified catering recipient fails closed.
begin;
create or replace function public._nycs_catering_staff_ready(p_event uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.catering_staff s
 join public.profiles p on p.id=s.user_id and p.role='team' and p.nickname is not null
 join auth.users u on u.id=p.id and u.email_confirmed_at is not null
 where s.event_id=p_event);
$$;
revoke all on function public._nycs_catering_staff_ready(uuid) from public,anon,authenticated;

create or replace function public._nycs_catering_effective_at(p_event uuid,p_configured boolean,p_wait integer,p_now timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(p_configured,false) and case when p_event='c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid then
   p_now>='2027-01-03T09:00:00Z'::timestamptz
   and exists(select 1 from public.events e where e.id=p_event and e.published and e.ends_at>p_now)
   and public._nycs_catering_staff_ready(p_event)
 else p_wait is not null end;
$$;
revoke all on function public._nycs_catering_effective_at(uuid,boolean,integer,timestamptz) from public,anon,authenticated;

create or replace function public._nycs_catering_effective(p_event uuid,p_configured boolean,p_wait integer)
returns boolean language sql stable security definer set search_path='' as $$
 select public._nycs_catering_effective_at(p_event,p_configured,p_wait,now());
$$;
revoke all on function public._nycs_catering_effective(uuid,boolean,integer) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.catering_admin_config(p_event uuid, p_enabled boolean, p_wait integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('catering:'||p_event::text,0));
 if p_enabled and (not exists(select 1 from public.catering_menu where event_id=p_event and available)
 or case when p_event='c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid then not public._nycs_catering_staff_ready(p_event)
 else p_wait is null or not exists(select 1 from public.catering_staff s join public.profiles p on p.id=s.user_id and p.role='team' where s.event_id=p_event) end)
 then raise exception 'setup_missing';end if;
 insert into public.catering_config(event_id,enabled,wait_minutes) values(p_event,p_enabled,p_wait)
 on conflict(event_id) do update set enabled=excluded.enabled,wait_minutes=excluded.wait_minutes;
end;$function$;

CREATE OR REPLACE FUNCTION public.catering_get(p_event uuid, p_staff boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.catering_config%rowtype;
begin
 if not (case when p_staff then public._catering_staff(p_event) else public._catering_dealer(p_event) end)
 then raise exception 'forbidden' using errcode='42501';end if;
 select * into c from public.catering_config where event_id=p_event;
 return jsonb_build_object(
   'enabled',public._nycs_catering_effective(p_event,c.enabled,c.wait_minutes),
   'configured_enabled',coalesce(c.enabled,false),
   'before_opening',p_event='c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid and now()<'2027-01-03T09:00:00Z'::timestamptz,
   'wait_minutes',c.wait_minutes,'photo_supported',true,
   'menu',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'price_cents',price_cents,'available',available,'description',description,'photo_path',photo_path) order by category,name)
     from public.catering_menu where event_id=p_event),'[]'::jsonb),
   'stands',case when not p_staff then coalesce((select jsonb_agg(stand_nr order by stand_nr) from public._catering_stands(p_event,auth.uid())),'[]'::jsonb) else '[]'::jsonb end,
   'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'stand_nr',o.stand_nr,'items',o.items,'total_cents',o.total_cents,'status',o.status,'created_at',o.created_at,'updated_at',o.updated_at)
      order by case when o.status in ('requested','preparing') then 0 else 1 end,o.created_at desc)
      from public.catering_orders o where o.event_id=p_event and (p_staff or o.user_id=auth.uid())),'[]'::jsonb)
 );
end;$function$;

CREATE OR REPLACE FUNCTION public.catering_request(p_event uuid, p_stand integer, p_request uuid, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 if not public._nycs_catering_effective(p_event,c.enabled,c.wait_minutes) then raise exception 'closed';end if;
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
end;$function$;

commit;
