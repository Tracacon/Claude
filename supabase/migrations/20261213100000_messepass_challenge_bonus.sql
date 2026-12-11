-- Erst nach 20261213090000_haendler_challenge.sql ausführen. Aktiviert keine Ziehung.
begin;

-- Die Challenge zählt nur für die bestehende Runde des Loses. Das Abzeichen bleibt
-- auch bei einem späteren Abschluss, ohne die bereits geschlossene Runde zu ändern.
create or replace function public._event_pass_challenge_bonus(p_round uuid, p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.event_pass_rounds r
    join public.event_pass_ops op on op.event_slug = r.event_slug
    join public.event_pass_tickets t on t.round_id = r.id and t.event_slug = r.event_slug
    join public.event_pass_visits v on v.ticket_id = t.id and v.event_id = op.source_event_id
    join public.dealer_challenge_done c on c.event_id = v.event_id and c.user_id = v.user_id
    where r.id = p_round and t.id = p_ticket and r.event_slug = 'das-k'
      and not t.voided and c.created_at < r.cutoff_at
  );
$$;

-- Ein normaler und höchstens ein zusätzlicher Eintrag pro Nummer. Nach einem
-- Aufruf fallen beide Einträge aus dem Topf, auch beim Nachziehen für denselben Preis.
create or replace function public._event_pass_draw_entries(p_round uuid)
returns table (ticket_id uuid) language sql stable set search_path = '' as $$
  select t.id
  from public.event_pass_tickets t
  cross join lateral generate_series(1, case when public._event_pass_challenge_bonus(t.round_id, t.id) then 2 else 1 end) as entry
  where t.round_id = p_round and not t.voided
    and not exists (
      select 1 from public.event_pass_draws d where d.round_id = p_round and d.ticket_id = t.id
    );
$$;

revoke all on function public._event_pass_challenge_bonus(uuid, uuid),
  public._event_pass_draw_entries(uuid) from public, anon, authenticated;
grant execute on function public._event_pass_challenge_bonus(uuid, uuid),
  public._event_pass_draw_entries(uuid) to service_role;

create or replace function public._event_pass_visit_receipt(p_event uuid, p_ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', 'ok', 'event_id', p_event, 'ticket_id', t.id, 'number', t.number,
    'bucket', r.bucket, 'starts_at', r.starts_at, 'ends_at', r.ends_at,
    'challenge_bonus', public._event_pass_challenge_bonus(r.id, t.id)
  )
  from (select 1) x left join public.event_pass_tickets t
    on t.id = p_ticket and t.event_slug = 'das-k' and not t.voided
  left join public.event_pass_rounds r on r.id = t.round_id and r.event_slug = 'das-k';
$$;

create or replace function public.event_pass_manage(p_round uuid, p_revision integer, p_action text,
  p_id uuid, p_name text default null)
returns text language plpgsql set search_path = '' as $$
declare r public.event_pass_rounds%rowtype;
  selected_prize uuid;
  selected_ticket uuid;
  selected_draw uuid;
  redraw_prize uuid;
begin
  select * into r from public.event_pass_rounds where id = p_round for update;
  if not found then return 'unavailable'; end if;
  if r.revision <> p_revision then return 'stale'; end if;

  if p_action = 'add' then
    if clock_timestamp() >= r.ends_at then return 'closed'; end if;
    insert into public.event_pass_prizes (id, round_id, name) values (p_id, r.id, btrim(p_name))
      on conflict (id) do nothing;
  elsif p_action = 'draw' then
    if clock_timestamp() < r.starts_at or clock_timestamp() >= r.ends_at then return 'closed'; end if;
    if exists (select 1 from public.event_pass_draws where round_id = r.id and status = 'called') then
      return 'active';
    end if;
    select case when d.status = 'absent' then d.prize_id end into redraw_prize
      from public.event_pass_draws d where d.round_id = r.id order by d.created_at desc, d.id desc limit 1;
    -- Wenn beim Nachziehen kein Los mehr übrig ist, kann auch kein anderer Preis gezogen werden.
    if redraw_prize is not null and redraw_prize <> p_id then return 'no_prize'; end if;
    select p.id into selected_prize from public.event_pass_prizes p where p.round_id = r.id and p.id = p_id
      and not exists (select 1 from public.event_pass_draws d where d.prize_id = p.id and d.status = 'claimed');
    if not found then return 'no_prize'; end if;
    select e.ticket_id into selected_ticket from public._event_pass_draw_entries(r.id) e
        order by gen_random_uuid() limit 1;
    if not found then return 'empty'; end if;
    insert into public.event_pass_draws (round_id, prize_id, ticket_id) values (r.id, selected_prize, selected_ticket);
  elsif p_action in ('claimed', 'absent') then
    update public.event_pass_draws set status = p_action, resolved_at = clock_timestamp()
      where id = p_id and round_id = r.id and status = 'called'
      returning id into selected_draw;
    if selected_draw is null then return 'stale'; end if;
    if p_action = 'absent' and clock_timestamp() < r.ends_at then
      select prize_id into selected_prize from public.event_pass_draws where id = selected_draw;
      select e.ticket_id into selected_ticket from public._event_pass_draw_entries(r.id) e
        order by gen_random_uuid() limit 1;
      if found then
        insert into public.event_pass_draws (round_id, prize_id, ticket_id) values (r.id, selected_prize, selected_ticket);
      else
        update public.event_pass_rounds set revision = revision + 1 where id = r.id;
        return 'empty';
      end if;
    end if;
  else
    return 'unavailable';
  end if;

  update public.event_pass_rounds set revision = revision + 1 where id = r.id;
  return 'ok';
end;
$$;

commit;
