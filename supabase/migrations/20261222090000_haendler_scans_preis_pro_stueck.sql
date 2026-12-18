-- Händler: 50 Gratis-Scans je freigegebener Messe, nur für Messen ab 3.1.2027 (keine Nachbuchung für frühere Messen). Preis im Inserat gilt pro Stück (Sammlungswert rechnet Preis x Stück).
-- Im Supabase SQL Editor die vollständige Datei ausführen. Abhängig von 20261221130000_scan_boni_event_challenge.sql
-- und (für den Sammlungswert-Teil) 20261221120000_sammlungswert_oeffentliche_summe.sql. Darf mehrmals laufen.
-- Hinweis: Eine Stufe "Pro" mit 100 Scans gibt es im System noch nicht; sie ist hier bewusst nicht gebaut.
begin;

alter table public.scan_credit_rewards drop constraint if exists scan_credit_rewards_reason_check;
alter table public.scan_credit_rewards add constraint scan_credit_rewards_reason_check
  check (reason in ('start', 'monat', 'event', 'dealer_challenge', 'dealer_event'));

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

  -- Freigegebene Händler: 50 Scans je freigegebener Messe (einmalig je Messe)
  with neu as (
    insert into public.scan_credit_rewards (user_id, reason, ref, amount)
    select p_user, 'dealer_event', a.event_id::text, 50
      from public.dealer_approvals a
      join public.events e on e.id = a.event_id
     where a.user_id = p_user and a.status = 'approved'
       -- Nur Messen ab der New Year Cardshow (3.1.2027). Keine Nachbuchung für frühere Messen.
       and e.starts_at >= timestamptz '2027-01-03 00:00:00+01'
    on conflict (user_id, reason, ref) do nothing
    returning amount
  )
  select v_add + coalesce(sum(amount), 0) into v_add from neu;

  if v_add > 0 then
    update public.scan_credit set balance = balance + v_add where user_id = p_user;
  end if;
end;
$$;


-- Preis im Inserat ist der Preis pro Stück: Sammlungswert rechnet Preis x Stückzahl.
-- Die beiden betroffenen Funktionen werden aus ihrer bestehenden Fassung umgeschrieben (nur diese eine Zeile).
do $$
declare
  v_oid oid;
  v_def text;
  v_new text;
  v_name text;
begin
  foreach v_name in array array['get_collection_valuation_data', 'capture_my_collection_value_snapshot'] loop
    for v_oid in
      select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = v_name
    loop
      v_def := pg_get_functiondef(v_oid);
      v_new := replace(v_def,
        'then l.price_cents::bigint' || E'\n',
        'then l.price_cents::bigint * greatest(coalesce(l.quantity, 1), 1)' || E'\n');
      -- Methodenversion in die Vergleichsbasis: der Wechsel zählt als "Bewertungsgrundlage geändert",
      -- damit über die Grenze kein Gewinn/Trend entsteht. Alte Tageswerte bleiben unverändert.
      v_new := replace(v_new,
        'md5(coalesce(string_agg(basis_entry, E''\n'' order by id), ''''))',
        'md5(''preis-pro-stueck-v1'' || E''\n'' || coalesce(string_agg(basis_entry, E''\n'' order by id), ''''))');
      if v_new <> v_def then
        execute v_new;
      end if;
    end loop;
  end loop;
end;
$$;

commit;
