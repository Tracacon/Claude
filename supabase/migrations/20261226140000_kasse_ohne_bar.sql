-- Echte Tageskasse ohne Bar: Bargeld läuft über eine offene Kasse (Kassenbericht, nummerierte Eintrittskarten).
-- Die App bucht im Echtbetrieb nur noch Karte und PayPal. So erfasst sie keine Barzahlungen (§ 146a AO).
-- Zahlt ein aufgerufener Kunde bar, schließt „Bar an der offenen Kasse“ seine Wartenummer ab, ohne Betrag.
-- Die Probe darf weiter alles. Darf mehrmals laufen.

-- 1. Bar-Buchungen im Echtbetrieb lehnt die Datenbank ab
create or replace function public.pos_sales_no_cash() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.rehearsal and new.method = 'bar' then
    raise exception 'cash_off' using errcode = '42501', hint = 'Bargeld an der offenen Kasse, nicht in der App';
  end if;
  return new;
end;
$$;
drop trigger if exists pos_sales_no_cash on public.pos_sales;
create trigger pos_sales_no_cash before insert on public.pos_sales for each row execute function public.pos_sales_no_cash();

-- 2. Wartenummer an der offenen Kasse bar bezahlt
alter table public.entry_numbers add column if not exists cash_open_at timestamptz;

-- Als erledigt markiert (admitted), damit der Aufruf sie überspringt. Kein Verkauf, kein Betrag, kein Einlass-Zähler:
-- Der Gast kommt mit der Eintrittskarte der offenen Kasse in die Halle.
create or replace function public.pos_cash_open(p_event uuid, p_rehearsal boolean, p_number integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.entry_queues%rowtype; n integer; v_ok boolean;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_number is null or p_number < 1 then return jsonb_build_object('error', 'invalid'); end if;
  -- Wie beim Verkauf: echte Tageskasse nur mit Freigabe (Admins immer)
  if not p_rehearsal and to_regprocedure('public.kasse_access_ok(uuid,uuid)') is not null then
    execute 'select public.kasse_access_ok($1, $2)' into strict v_ok using auth.uid(), p_event;
    if not v_ok then raise exception 'kasse_locked' using errcode = '42501'; end if;
  end if;
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk for update;
  if not found or q.closed then return jsonb_build_object('error', 'desk_closed'); end if;
  if q.cash_number is distinct from p_number then return jsonb_build_object('error', 'stale', 'next', q.cash_number); end if;
  update public.entry_numbers set cash_open_at = clock_timestamp(), admitted = true
   where event_id = p_event and rehearsal = p_rehearsal and desk and number = p_number
     and not admitted and missed_at_call is null and cash_open_at is null;
  if not found then return jsonb_build_object('error', 'stale', 'next', q.cash_number); end if;
  n := public.pos_call_next(p_event, p_rehearsal);
  if to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb,boolean,boolean)') is not null then
    execute 'select public.staff_log_add($1, $2, ''kasse'', ''cash_open'', $3, null)' using p_event, p_rehearsal, p_number;
  end if;
  return jsonb_build_object('ok', true, 'next', n);
end;
$$;
revoke all on function public.pos_cash_open(uuid, boolean, integer) from public, anon;
grant execute on function public.pos_cash_open(uuid, boolean, integer) to authenticated;
