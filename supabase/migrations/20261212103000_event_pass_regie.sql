-- Die Verwaltung kann vorab im Team genutzt werden. Die öffentliche Freigabe ist standardmäßig aus.
create table if not exists public.event_pass_ops (
  event_slug text primary key check (event_slug = 'das-k'),
  live boolean not null default false
);
alter table public.event_pass_ops enable row level security;
revoke all on public.event_pass_ops from public, anon, authenticated;
grant select on public.event_pass_ops to service_role;
insert into public.event_pass_ops(event_slug) values ('das-k') on conflict do nothing;

create or replace function public.event_pass_save_schedule(p_early_open timestamptz, p_early_cutoff timestamptz,
  p_early_draw timestamptz, p_early_end timestamptz, p_late_open timestamptz,
  p_late_cutoff timestamptz, p_late_draw timestamptz, p_late_end timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare active boolean;
begin
  select live into active from public.event_pass_ops where event_slug = 'das-k' for update;
  if not found or active or exists (select 1 from public.event_pass_tickets where event_slug = 'das-k') then return 'locked'; end if;
  if p_early_open is null or p_early_cutoff is null or p_early_draw is null or p_early_end is null or
     p_late_open is null or p_late_cutoff is null or p_late_draw is null or p_late_end is null or
     not (p_early_open < p_early_cutoff and p_early_cutoff <= p_early_draw and p_early_draw < p_early_end and
          p_late_open < p_late_cutoff and p_late_cutoff <= p_late_draw and p_late_draw < p_late_end and
          p_early_cutoff <= p_late_open and p_early_end <= p_late_draw) then return 'times'; end if;
  insert into public.event_pass_rounds(event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
    values ('das-k','early',p_early_open,p_early_cutoff,p_early_draw,p_early_end),
           ('das-k','late',p_late_open,p_late_cutoff,p_late_draw,p_late_end)
  on conflict (event_slug,bucket) do update set opens_at=excluded.opens_at, cutoff_at=excluded.cutoff_at,
    starts_at=excluded.starts_at, ends_at=excluded.ends_at;
  return 'ok';
end;
$$;

create or replace function public.event_pass_set_live(p_enabled boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare early public.event_pass_rounds%rowtype;
        late public.event_pass_rounds%rowtype;
begin
  perform 1 from public.event_pass_ops where event_slug = 'das-k' for update;
  if not found or p_enabled is null then return 'unavailable'; end if;
  if p_enabled then
    select * into early from public.event_pass_rounds where event_slug = 'das-k' and bucket = 'early';
    select * into late from public.event_pass_rounds where event_slug = 'das-k' and bucket = 'late';
    if early.id is null or late.id is null or early.cutoff_at > late.opens_at or early.ends_at > late.starts_at
       or clock_timestamp() >= late.ends_at
       or not exists (select 1 from public.event_pass_prizes where round_id=early.id)
       or not exists (select 1 from public.event_pass_prizes where round_id=late.id) then return 'not_ready'; end if;
  end if;
  update public.event_pass_ops set live=p_enabled where event_slug = 'das-k';
  return 'ok';
end;
$$;

-- Gemeinsame Sperrreihenfolge: erst Betriebsstatus, dann Runde. Probe-Runden nutzen ihre eigenen Funktionen.
create or replace function public.event_pass_register_live(p_round uuid, p_hash text)
returns text language plpgsql security definer set search_path = '' as $$
declare active boolean;
begin
  select live into active from public.event_pass_ops where event_slug = 'das-k' for share;
  if not coalesce(active,false) or not exists
    (select 1 from public.event_pass_rounds where id=p_round and event_slug='das-k') then return 'closed'; end if;
  return public.event_pass_register(p_round,p_hash);
end;
$$;

create or replace function public.event_pass_manage_live(p_round uuid, p_revision integer, p_action text, p_id uuid, p_name text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare active boolean;
begin
  select live into active from public.event_pass_ops where event_slug = 'das-k' for share;
  if not found or (p_action <> 'add' and not active) or not exists
    (select 1 from public.event_pass_rounds where id=p_round and event_slug='das-k') then return 'closed'; end if;
  return public.event_pass_manage(p_round,p_revision,p_action,p_id,p_name);
end;
$$;

revoke all on function public.event_pass_save_schedule(timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz),
  public.event_pass_set_live(boolean), public.event_pass_register_live(uuid,text),
  public.event_pass_manage_live(uuid,integer,text,uuid,text) from public, anon, authenticated;
grant execute on function public.event_pass_save_schedule(timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz),
  public.event_pass_set_live(boolean), public.event_pass_register_live(uuid,text),
  public.event_pass_manage_live(uuid,integer,text,uuid,text) to service_role;
