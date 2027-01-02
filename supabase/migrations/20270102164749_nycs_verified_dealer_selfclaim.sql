-- NYCS only: explicit self-claim for verified, already released Odoo bookings.
-- No global role change; no automatic recovery of rejected approvals or missing stands.
-- Apply only after review; no production DDL has been performed by this patch.
begin;
create table if not exists public.nycs_dealer_selfclaim_control (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
alter table public.nycs_dealer_selfclaim_control enable row level security;
revoke all on public.nycs_dealer_selfclaim_control from public, anon, authenticated;
insert into public.nycs_dealer_selfclaim_control(singleton,enabled) values(true,false) on conflict do nothing;

create or replace function public.claim_nycs_dealer_booking()
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_event constant uuid := 'c770cd6b-d38a-4269-ab29-d157e2c71f03';
  v_name text;
  v_partner integer;
  v_email text;
  v_stands integer[];
  v_status text;
begin
  if v_user is null or not exists(select 1 from public.nycs_dealer_selfclaim_control where singleton and enabled) then return 'not_eligible'; end if;
  -- Event and identity must still be valid at claim time.
  if not exists(select 1 from public.events where id=v_event and odoo_id=9 and published and ends_at > now()) then
    return 'not_eligible';
  end if;
  select lower(trim(u.email)) into v_email
  from auth.users u join public.profiles p on p.id=u.id
  where u.id=v_user and u.email_confirmed_at is not null and length(trim(coalesce(u.email,'')))>0
    and p.role='member' and p.nickname is not null and p.age_confirmed_at is not null and p.terms_accepted_at is not null
  for share of u,p;
  if v_email is null then return 'not_eligible'; end if;
  -- Existing grants remain unchanged; a rejection is authoritative.
  select a.status into v_status from public.dealer_approvals a where a.user_id=v_user and a.event_id=v_event for update;
  if v_status='approved' then return 'already'; end if;
  if v_status='rejected' then return 'not_eligible'; end if;
  if (select count(*) from auth.users u where lower(trim(u.email))=v_email) <> 1 then return 'not_eligible'; end if;
  -- The only writer of dealer_bookings is the Odoo sync, which filters confirmed,
  -- sold, explicitly released table orders; never use a user-supplied email.
  select b.name,b.odoo_partner_id into v_name,v_partner from public.dealer_bookings b
  where b.event_id=v_event and b.email=v_email and b.odoo_partner_id is not null
    and b.synced_at > now()-interval '30 minutes'
  for share;
  if v_partner is null or length(trim(coalesce(v_name,''))) not between 1 and 120 then return 'not_eligible'; end if;
  if (select count(*) from public.dealer_bookings b where b.event_id=v_event and b.odoo_partner_id=v_partner) <> 1 then return 'not_eligible'; end if;
  -- Existing catering mapping comes from the actual plan. Reassigned and
  -- unmatched positions 12, 26, 46 are explicitly excluded (internal 47,36,46).
  select array_agg(s.stand_nr) into v_stands from public._catering_stands(v_event,v_user) s;
  if cardinality(coalesce(v_stands,'{}'::integer[])) <> 1 or v_stands[1] in (36,46,47) then return 'not_eligible'; end if;
  if exists(select 1 from public.dealer_approvals a
      where a.event_id=v_event and a.status='approved' and a.user_id<>v_user
        and exists(select 1 from public._catering_stands(v_event,a.user_id) s where s.stand_nr=v_stands[1]))
    then return 'not_eligible';
  end if;
  -- Concurrent claims must not reassign the same stand. Recheck after the lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nycs-claim:'||v_stands[1]::text,0));
  if exists(select 1 from public.dealer_approvals a
      where a.event_id=v_event and a.status='approved' and a.user_id<>v_user
        and exists(select 1 from public._catering_stands(v_event,a.user_id) s where s.stand_nr=v_stands[1]))
    then return 'not_eligible';
  end if;
  insert into public.dealer_approvals as a (user_id,event_id,name,status,source,decided_by,decided_at)
  values(v_user,v_event,v_name,'approved','booking',null,now())
  on conflict(user_id,event_id) do update set status='approved',decided_by=null,decided_at=now()
    where a.status='pending';
  if found then return 'ok'; end if;
  if exists(select 1 from public.dealer_approvals a where a.user_id=v_user and a.event_id=v_event and a.status='approved') then return 'already'; end if;
  return 'not_eligible';
end; $$;
revoke all on function public.claim_nycs_dealer_booking() from public, anon, authenticated;
grant execute on function public.claim_nycs_dealer_booking() to authenticated;
commit;
