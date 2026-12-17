-- Scan-Boni: 50 Start, 30 im Folgemonat, 25 je Event-Check-in und 25 je abgeschlossene QR-Händler-Challenge.
-- Additiv, keine Änderung an gebuchten Guthaben; bereits abgeschlossene Challenges werden nicht nachgebucht.
-- Im Supabase SQL Editor die vollständige Datei ausführen. Abhängig von 20261211120000 und 20261213090000.
begin;

alter table public.events
  add column if not exists dealer_challenge_scan_bonus integer not null default 25
  check (dealer_challenge_scan_bonus between 0 and 500);

alter table public.scan_credit_rewards drop constraint if exists scan_credit_rewards_reason_check;
alter table public.scan_credit_rewards add constraint scan_credit_rewards_reason_check
  check (reason in ('start', 'monat', 'event', 'dealer_challenge'));

create or replace function public._scan_credit_refresh(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month text := to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM');
  v_start_month text;
  v_add integer;
begin
  insert into public.scan_credit (user_id) values (p_user) on conflict (user_id) do nothing;

  with neu as (
    -- Startguthaben
    insert into public.scan_credit_rewards (user_id, reason, ref, amount)
    values (p_user, 'start', 'start', 50)
    on conflict (user_id, reason, ref) do nothing
    returning amount
  )
  select coalesce(sum(amount), 0) into v_add from neu;

  -- Monatsguthaben, aber nicht im selben Monat wie das Startguthaben
  select to_char(created_at at time zone 'Europe/Berlin', 'YYYY-MM') into v_start_month
    from public.scan_credit_rewards where user_id = p_user and reason = 'start';
  if v_start_month is distinct from v_month then
    with neu as (
      insert into public.scan_credit_rewards (user_id, reason, ref, amount)
      values (p_user, 'monat', v_month, 30)
      on conflict (user_id, reason, ref) do nothing
      returning amount
    )
    select v_add + coalesce(sum(amount), 0) into v_add from neu;
  end if;

  -- Event-Check-ins
  with neu as (
    insert into public.scan_credit_rewards (user_id, reason, ref, amount)
    select p_user, 'event', c.event_id::text, 25 from public.checkins c where c.user_id = p_user
    on conflict (user_id, reason, ref) do nothing
    returning amount
  )
  select v_add + coalesce(sum(amount), 0) into v_add from neu;

  if v_add > 0 then
    update public.scan_credit set balance = balance + v_add where user_id = p_user;
  end if;
end;
$$;

-- Nur tatsächliche Administratoren können die Belohnung pro Termin umstellen.
create or replace function public.set_dealer_challenge_scan_bonus(p_event uuid, p_scans integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_scans is null or p_scans not between 0 and 500 then
    raise exception 'invalid_scan_bonus' using errcode = '22023';
  end if;
  update public.events set dealer_challenge_scan_bonus = p_scans where id = p_event;
  return found;
end;
$$;
revoke all on function public.set_dealer_challenge_scan_bonus(uuid, integer) from public, anon, authenticated;
grant execute on function public.set_dealer_challenge_scan_bonus(uuid, integer) to authenticated;

create or replace function public._dealer_challenge_claim_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid;
begin
  select d.event_id into v_event from public.dealer_challenge_entries d
   where d.station_id = new.station_id and d.status = 'approved';
  if v_event is not null then
    -- Serialisiert zwei beinahe gleichzeitige QR-Scans desselben Besuchers nur für dieses Event.
    perform 1 from public.checkins c where c.event_id = v_event and c.user_id = new.user_id for update;
    if not found then
      raise exception 'not_checked_in' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- Nur der serverseitig bestätigte Abschluss vor Ort zählt; lokale 3D-Stempel bleiben unabhängig.
create or replace function public._award_dealer_challenge_scans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bonus integer;
  v_awarded integer;
begin
  if not exists (select 1 from public.profiles p where p.id = new.user_id and p.role = 'member') then
    return new;
  end if;

  select e.dealer_challenge_scan_bonus into v_bonus from public.events e where e.id = new.event_id;
  if coalesce(v_bonus, 0) = 0 then return new; end if;

  insert into public.scan_credit(user_id) values (new.user_id) on conflict (user_id) do nothing;
  insert into public.scan_credit_rewards (user_id, reason, ref, amount)
    values (new.user_id, 'dealer_challenge', new.event_id::text, v_bonus)
    on conflict (user_id, reason, ref) do nothing
    returning amount into v_awarded;
  if found then
    update public.scan_credit set balance = balance + v_awarded where user_id = new.user_id;
  end if;
  return new;
end;
$$;
revoke all on function public._award_dealer_challenge_scans() from public, anon, authenticated;
drop trigger if exists award_dealer_challenge_scans on public.dealer_challenge_done;
create trigger award_dealer_challenge_scans after insert on public.dealer_challenge_done
  for each row execute function public._award_dealer_challenge_scans();

create or replace function public.dealer_challenge_board(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'dealers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'stand_nr', d.stand_nr,
               'name', d.display_name,
               'avatar', d.user_id || '/' || d.avatar_id || '.jpg',
               'done', c.user_id is not null
             ) order by d.stand_nr)
        from public.dealer_challenge_entries d
        left join public.event_station_claims c on c.station_id = d.station_id and c.user_id = auth.uid()
       where d.event_id = p_event and d.status = 'approved'
    ), '[]'::jsonb),
    'bonus_scans', coalesce((select e.dealer_challenge_scan_bonus from public.events e
      where e.id = p_event and e.published), 0),
    'awarded_scans', coalesce((select r.amount from public.scan_credit_rewards r
      where r.user_id = auth.uid() and r.reason = 'dealer_challenge' and r.ref = p_event::text), 0),
    'complete', exists (select 1 from public.dealer_challenge_done x where x.event_id = p_event and x.user_id = auth.uid())
  );
$$;

commit;
