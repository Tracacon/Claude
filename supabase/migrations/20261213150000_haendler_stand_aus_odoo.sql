-- Tracacon App: Standnummer der Händler aus Odoo.
-- Im SQL Editor von Supabase ausführen (nach 20261213120000_haendlerkonten.sql). Darf auch mehrmals laufen.
--
-- Zu jeder Tischbuchung wird zusätzlich der Odoo-Kontakt (partner_id) gespeichert. Die App ordnet ihn über
-- den Hallenplan (src/lib/event-floor-plan.ts, FLOOR_DEALERS[].odoo) einem Stand zu und trägt den Stand
-- bei der Anmeldung zur Händler-Challenge automatisch ein.

alter table public.dealer_bookings add column if not exists odoo_partner_id integer check (odoo_partner_id is null or odoo_partner_id > 0);

create or replace function public.sync_dealer_bookings(p jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev jsonb;
  v_event uuid;
  n integer := 0;
  k integer;
begin
  for ev in select * from jsonb_array_elements(coalesce(p, '[]'::jsonb)) loop
    select id into v_event from public.events where odoo_id = (ev->>'odoo_id')::int;
    if v_event is null then continue; end if;
    delete from public.dealer_bookings where event_id = v_event;
    insert into public.dealer_bookings (event_id, email, name, odoo_partner_id)
    select v_event, lower(trim(b->>'email')), left(trim(b->>'name'), 120),
           case when coalesce(b->>'partner_id', '') ~ '^[1-9][0-9]{0,8}$' then (b->>'partner_id')::int end
      from jsonb_array_elements(coalesce(ev->'bookings', '[]'::jsonb)) b
     where coalesce(trim(b->>'email'), '') like '%@%' and length(trim(coalesce(b->>'name', ''))) > 0
    on conflict (event_id, email) do nothing;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end;
$$;

-- Eigene Händler-Termine, jetzt mit Odoo-Kontakt der Buchung (für den Stand)
create or replace function public.my_dealer_events()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'event', e.name, 'starts_at', e.starts_at, 'name', d.name,
                                               'odoo_partner_id', (
                                                 select b.odoo_partner_id from public.dealer_bookings b
                                                   join auth.users u on u.id = auth.uid() and u.email_confirmed_at is not null and lower(u.email) = b.email
                                                  where b.event_id = e.id)
                            ) order by e.starts_at desc), '[]'::jsonb)
    from (select distinct on (event_id) event_id, name from public._dealer_events(auth.uid())) d
    join public.events e on e.id = d.event_id;
$$;

-- Team-Übersicht mit Odoo-Kontakt je Buchung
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
      select jsonb_agg(jsonb_build_object('name', b.name, 'nickname', p.nickname, 'odoo_partner_id', b.odoo_partner_id) order by b.name)
        from public.dealer_bookings b
        left join auth.users u on lower(u.email) = b.email and u.email_confirmed_at is not null
        left join public.profiles p on p.id = u.id
       where b.event_id = p_event
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('code', i.code, 'name', i.name, 'nickname', p.nickname, 'created_at', i.created_at)
                       order by i.created_at desc)
        from public.dealer_invites i
        left join public.profiles p on p.id = i.used_by
       where i.event_id = p_event
    ), '[]'::jsonb)
  );
end;
$$;
