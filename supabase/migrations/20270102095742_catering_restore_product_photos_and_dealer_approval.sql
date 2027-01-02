-- Production hotfix applied 2027-01-02. Preserve existing function grants and role checks.
-- dealer_approvals is the authoritative relation; the base catch-up script may have overwritten the photo-aware read RPC.
CREATE OR REPLACE FUNCTION public.catering_admin_get(p_event uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 return jsonb_build_object(
 'staff',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.nickname,'allowed',s.user_id is not null) order by p.nickname)
 from public.profiles p left join public.catering_staff s on s.user_id=p.id and s.event_id=p_event where p.role='team' and p.nickname is not null),'[]'::jsonb),
 'dealers',coalesce((select jsonb_agg(jsonb_build_object('id',a.user_id,'name',a.name,'stands',coalesce((select jsonb_agg(stand_nr) from public._catering_stands(p_event,a.user_id)),'[]'::jsonb)) order by a.name)
 from public.dealer_approvals a where a.event_id=p_event and a.status='approved'),'[]'::jsonb));
end;$function$;

CREATE OR REPLACE FUNCTION public.catering_admin_stands(p_event uuid, p_user uuid, p_stands integer[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   'enabled',coalesce(c.enabled,false),'wait_minutes',c.wait_minutes,'photo_supported',true,
   'menu',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'price_cents',price_cents,'available',available,'description',description,'photo_path',photo_path) order by category,name)
     from public.catering_menu where event_id=p_event),'[]'::jsonb),
   'stands',case when not p_staff then coalesce((select jsonb_agg(stand_nr order by stand_nr) from public._catering_stands(p_event,auth.uid())),'[]'::jsonb) else '[]'::jsonb end,
   'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'stand_nr',o.stand_nr,'items',o.items,'total_cents',o.total_cents,'status',o.status,'created_at',o.created_at,'updated_at',o.updated_at)
      order by case when o.status in ('requested','preparing') then 0 else 1 end,o.created_at desc)
      from public.catering_orders o where o.event_id=p_event and (p_staff or o.user_id=auth.uid())),'[]'::jsonb)
 );
end;$function$;
