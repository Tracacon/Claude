-- Messepass und interne Testproben. Diese Migration aktiviert keine öffentliche Ziehung.
create table if not exists public.event_pass_rounds (
  id uuid primary key default gen_random_uuid(),
  event_slug text not null check (event_slug ~ '^[a-z0-9-]{1,60}$'),
  bucket text not null check (bucket in ('early', 'late')),
  opens_at timestamptz not null,
  cutoff_at timestamptz not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  revision integer not null default 0,
  constraint event_pass_round_times check (opens_at < cutoff_at and cutoff_at <= starts_at and starts_at < ends_at),
  unique (event_slug, bucket)
);

create table if not exists public.event_pass_tickets (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.event_pass_rounds on delete cascade,
  event_slug text not null,
  browser_hash text not null check (browser_hash ~ '^[0-9a-f]{64}$'),
  number bigint not null,
  created_at timestamptz not null default now(),
  unique (event_slug, browser_hash),
  unique (round_id, id)
);
-- Kompatibel mit Datenbanken, auf denen bereits der frühere Entwurf ausgeführt wurde.
alter table public.event_pass_tickets alter column number drop identity if exists;
alter table public.event_pass_tickets drop constraint if exists event_pass_tickets_number_key;
create unique index if not exists event_pass_ticket_number_in_round
  on public.event_pass_tickets (round_id, number);

create table if not exists public.event_pass_prizes (
  id uuid primary key,
  round_id uuid not null references public.event_pass_rounds on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 90),
  created_at timestamptz not null default clock_timestamp(),
  unique (round_id, id)
);

create table if not exists public.event_pass_draws (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null,
  prize_id uuid not null,
  ticket_id uuid not null,
  status text not null default 'called' check (status in ('called', 'claimed', 'absent')),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  foreign key (round_id, prize_id) references public.event_pass_prizes (round_id, id) on delete cascade,
  foreign key (round_id, ticket_id) references public.event_pass_tickets (round_id, id) on delete cascade,
  unique (round_id, ticket_id)
);
create unique index if not exists event_pass_one_active on public.event_pass_draws (round_id) where status = 'called';
create unique index if not exists event_pass_prize_once on public.event_pass_draws (prize_id) where status = 'claimed';

alter table public.event_pass_rounds enable row level security;
alter table public.event_pass_tickets enable row level security;
alter table public.event_pass_prizes enable row level security;
alter table public.event_pass_draws enable row level security;
revoke all on public.event_pass_rounds, public.event_pass_tickets, public.event_pass_prizes, public.event_pass_draws
  from public, anon, authenticated;
grant select, insert, update, delete on public.event_pass_rounds, public.event_pass_tickets,
  public.event_pass_prizes, public.event_pass_draws to service_role;

-- Nur vom App-Server nach Prüfung des Einlasscodes bzw. Testcodes aufgerufen.
create or replace function public.event_pass_register(p_round uuid, p_hash text)
returns text language plpgsql set search_path = '' as $$
declare r public.event_pass_rounds%rowtype;
begin
  select * into r from public.event_pass_rounds where id = p_round for update;
  if not found or clock_timestamp() < r.opens_at or clock_timestamp() >= r.cutoff_at then
    return 'closed';
  end if;
  -- Die gesperrte Runde schützt auch die Nummernvergabe. Testlose zählen nicht für andere Runden.
  insert into public.event_pass_tickets (round_id, event_slug, browser_hash, number)
    select r.id, r.event_slug, p_hash, coalesce(max(t.number), 0) + 1
    from public.event_pass_tickets t where t.round_id = r.id
    on conflict (event_slug, browser_hash) do nothing;
  return 'registered';
end;
$$;

-- Die Rundensperre serialisiert Änderungen auch bei mehreren geöffneten Team-Tabs.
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
    select t.id into selected_ticket from public.event_pass_tickets t where t.round_id = r.id
      and not exists (select 1 from public.event_pass_draws d where d.round_id = r.id and d.ticket_id = t.id)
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
      select t.id into selected_ticket from public.event_pass_tickets t where t.round_id = r.id
        and not exists (select 1 from public.event_pass_draws d where d.round_id = r.id and d.ticket_id = t.id)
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

revoke all on function public.event_pass_register(uuid, text),
  public.event_pass_manage(uuid, integer, text, uuid, text) from public, anon, authenticated;
grant execute on function public.event_pass_register(uuid, text),
  public.event_pass_manage(uuid, integer, text, uuid, text) to service_role;
