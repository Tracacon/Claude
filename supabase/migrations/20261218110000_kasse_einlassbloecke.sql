-- Nach 20261218100000_kasse_aufrufe.sql. Alte Zahlungen und Nummern bleiben erhalten.
begin;
set local lock_timeout = '5s';
alter table public.entry_numbers add column if not exists paid_block integer;
create or replace function public.pos_entry_blocks(p_event uuid,p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_current integer; v_call_at timestamptz;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  select max(n.paid_block) into v_current from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk;
  select max(n.paid_call_at) into v_call_at from public.entry_numbers n
    where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and coalesce(n.paid_block,0)=coalesce(v_current,0);
  return jsonb_build_object('serverNow',statement_timestamp(),'current',v_current, 'nextAfter',v_call_at+interval '5 minutes',
    'waiting',(select count(*) from public.pos_paid_groups(p_event,p_rehearsal) g where not g.called and not g.deferred),
    'open',coalesce((select jsonb_agg(jsonb_build_object('number',g.number,'persons',g.persons,'block',coalesce(n.paid_block,0),'called',g.called) order by n.paid_block desc nulls last,g.number)
      from public.pos_paid_groups(p_event,p_rehearsal) g join public.entry_numbers n
        on n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=g.number
      where g.called or g.deferred),'[]'::jsonb));
end;
$$;

create or replace function public.pos_entry_block_action(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_expected integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare door public.entry_queues%rowtype; cur integer; target integer; v_call_at timestamptz; active_count integer; selected integer[];
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_value is null or p_value<1 or p_action is null or p_action not in ('call','admit') then return jsonb_build_object('error','invalid'); end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
  if not found or door.closed or door.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
  perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk and cash_managed for update;
  if not found then return jsonb_build_object('error','not_paid'); end if;
  select coalesce(max(n.paid_block),0) into cur from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk;
  if cur is distinct from p_expected then return jsonb_build_object('error','stale'); end if;
  select count(*), max(n.paid_call_at) into active_count,v_call_at
    from public.pos_paid_groups(p_event,p_rehearsal) g join public.entry_numbers n
      on n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=g.number
    where g.called and coalesce(n.paid_block,0)=cur;
  if p_action='call' then
    if p_value>public.pos_call_limit() then return jsonb_build_object('error','display_full'); end if;
    if active_count>0 and clock_timestamp()<v_call_at+interval '5 minutes' then return jsonb_build_object('error','block_wait'); end if;
    select array_agg(g.number order by g.number) into selected from
      (select number from public.pos_paid_groups(p_event,p_rehearsal) where not called and not deferred order by number limit p_value) g;
    if selected is null then return jsonb_build_object('error','not_paid'); end if;
    -- Vorige offene Aufrufe bleiben als eigener Block für Nachzügler erhalten.
    update public.entry_numbers n set paid_deferred_at=clock_timestamp(),paid_call_at=null,paid_block=coalesce(n.paid_block,0)
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.paid_call_at is not null and not n.admitted;
    update public.entry_numbers n set paid_call_at=clock_timestamp(),paid_block=cur+1
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=any(selected);
    return jsonb_build_object('ok',true,'number',cur+1);
  end if;
  select coalesce(n.paid_block,0) into target from public.pos_paid_groups(p_event,p_rehearsal) g join public.entry_numbers n
    on n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=g.number
    where g.number=p_value and (g.called or g.deferred);
  if not found then return jsonb_build_object('error','not_paid'); end if;
  if active_count>0 and (target<cur or exists(select 1 from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=p_value and n.paid_deferred_at is not null)) then return jsonb_build_object('error','block_priority'); end if;
  update public.entry_numbers set admitted=true where event_id=p_event and rehearsal=p_rehearsal and desk and number=p_value;
  update public.entry_queues set admitted=admitted+1, revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
  return jsonb_build_object('ok',true,'number',p_value);
end;
$$;
revoke all on function public.pos_entry_blocks(uuid,boolean),public.pos_entry_block_action(uuid,boolean,text,integer,integer) from public, anon;
grant execute on function public.pos_entry_blocks(uuid,boolean),public.pos_entry_block_action(uuid,boolean,text,integer,integer) to authenticated;
commit;
