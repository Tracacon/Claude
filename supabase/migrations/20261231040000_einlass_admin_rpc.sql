-- Admin-Berechtigung der Server Actions auch direkt in den RPCs erzwingen.
-- Bestehende Signaturen und Buchungslogik bleiben unverändert.
begin;
set local lock_timeout = '5s';

create or replace function public.pos_ticket_check(p_event uuid, p_rehearsal boolean, p_code text, p_admit text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9-]', '', 'g'));
  d public.entry_queues%rowtype;
  s public.pos_sales%rowtype;
  v_ticket public.pos_tickets%rowtype;
  v_whole boolean := false;
  v_count integer := 0;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or (p_admit is not null and p_admit not in ('one', 'all')) then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.events where id = p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  if p_admit is not null then
    -- Gleiche Sperren und Reihenfolge wie beim alten Ticketcode: erst Einlass, dann Kasse.
    select * into d from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and not desk for update;
    if not found or d.closed or d.stop_until > clock_timestamp() then return jsonb_build_object('error', 'entry_closed'); end if;
    perform 1 from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk for update;
  end if;
  if v_code ~ '^TK-' then
    select * into s from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and ticket_code = v_code;
    v_whole := found;
  else
    v_code := replace(v_code, '-', '');
    select * into v_ticket from public.pos_tickets where event_id = p_event and rehearsal = p_rehearsal and code = v_code;
    if found then select * into s from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and number = v_ticket.sale_number; end if;
  end if;
  if s.number is null then return jsonb_build_object('error', 'ticket_invalid'); end if;
  if s.voided_at is not null then return jsonb_build_object('error', 'ticket_void'); end if;
  if exists (select 1 from public.pos_direct_admissions where event_id = p_event and rehearsal = p_rehearsal and number = s.number) then
    -- Über den alten Code ist schon der ganze Kauf drin.
    if p_admit is not null then return jsonb_build_object('error', 'ticket_used'); end if;
  elsif p_admit = 'one' and not v_whole then
    update public.pos_tickets set admitted_at = clock_timestamp(), admitted_by = auth.uid()
      where event_id = p_event and rehearsal = p_rehearsal and sale_number = s.number and seq = v_ticket.seq and admitted_at is null;
    get diagnostics v_count = row_count;
    if v_count = 0 then return jsonb_build_object('error', 'ticket_used'); end if;
  elsif p_admit is not null then
    update public.pos_tickets set admitted_at = clock_timestamp(), admitted_by = auth.uid()
      where event_id = p_event and rehearsal = p_rehearsal and sale_number = s.number and admitted_at is null;
    get diagnostics v_count = row_count;
    if v_count = 0 then return jsonb_build_object('error', 'ticket_used'); end if;
  end if;
  return jsonb_build_object('code', case when v_whole then null else v_code end, 'sale', s.number, 'tier', s.tier_label,
    'persons', s.persons, 'admittedNow', v_count,
    'tickets', public.pos_sale_tickets(p_event, p_rehearsal, array[s.number])->(s.number::text));
end;
$$;
revoke all on function public.pos_ticket_check(uuid,boolean,text,text) from public, anon, authenticated;
grant execute on function public.pos_ticket_check(uuid,boolean,text,text) to authenticated;

create or replace function public.entry_reason_set(p_event uuid, p_rehearsal boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or (p_reason is not null and p_reason not in ('spread', 'wardrobe', 'full', 'short')) then return jsonb_build_object('error', 'invalid'); end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_pause_reasons (event_id, rehearsal, reason) values (p_event, p_rehearsal, p_reason)
    on conflict (event_id, rehearsal) do update set reason = p_reason, updated_at = clock_timestamp();
  return jsonb_build_object('reason', p_reason);
end;
$$;
revoke all on function public.entry_reason_set(uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.entry_reason_set(uuid,boolean,text) to authenticated;

commit;
