-- New Year Cardshow (03.01.2027): zweite Late-Access-Stufe um 16:00 Uhr.
-- EVENTIM.Light, öffentlich am 01.01.2027 geprüft: 18+ 4,90 €, 12–17 4,90 €, 0–11 1,00 €.
-- Andere Termine, bisherige Preisstufen, Buchungen und Einlass-/Kassenfreigaben bleiben unverändert.
begin;
set local lock_timeout = '5s';

alter table public.entry_times add column if not exists late16 time;
do $$begin
  if not exists (select 1 from pg_constraint where conrelid='public.entry_times'::regclass and conname='entry_times_late16_order') then
    alter table public.entry_times add constraint entry_times_late16_order
      check (late16 is null or (late16 > coalesce(late,regular) and ends > late16));
  end if;
end;$$;

-- Optionales Feld nur bei vorhandenem zweitem Late Access in der öffentlichen Antwort.
-- Historische Clients und andere Termine behalten das bisherige Format.
create or replace function public.entry_times_get(p_event uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'early', to_char(t.early, 'HH24:MI'), 'regular', to_char(t.regular, 'HH24:MI'),
    'late', to_char(t.late, 'HH24:MI'), 'ends', to_char(t.ends, 'HH24:MI'))
    || case when t.late16 is null then '{}'::jsonb else jsonb_build_object('late16',to_char(t.late16,'HH24:MI')) end
  from public.entry_times t join public.events e on e.id = t.event_id and e.published
  where t.event_id=p_event;
$$;
revoke all on function public.entry_times_get(uuid) from public;
grant execute on function public.entry_times_get(uuid) to anon,authenticated;

-- Neues RPC, damit ältere Tabs die zweite Phase beim Speichern nicht versehentlich löschen.
create or replace function public.entry_times_save_v2(p_event uuid,p_early time,p_regular time,p_late time,p_late16 time,p_ends time)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
  if not exists(select 1 from public.events where id=p_event and published) then return jsonb_build_object('error','inactive');end if;
  if p_regular is null or p_ends is null or p_early>=p_regular or p_late<=p_regular
     or p_late16<=coalesce(p_late,p_regular) or p_ends<=coalesce(p_late16,p_late,p_regular)
     or (p_late16 is not null and p_event<>'c770cd6b-d38a-4269-ab29-d157e2c71f03'::uuid)
  then return jsonb_build_object('error','order');end if;
  insert into public.entry_times(event_id,early,regular,late,late16,ends)
    values(p_event,p_early,p_regular,p_late,p_late16,p_ends)
    on conflict(event_id) do update set early=excluded.early,regular=excluded.regular,late=excluded.late,
      late16=excluded.late16,ends=excluded.ends,updated_at=now();
  return jsonb_build_object('times',public.entry_times_get(p_event));
end;$$;
revoke all on function public.entry_times_save_v2(uuid,time,time,time,time,time) from public,anon,authenticated;
grant execute on function public.entry_times_save_v2(uuid,time,time,time,time,time) to authenticated;

do $$
declare e constant uuid:='c770cd6b-d38a-4269-ab29-d157e2c71f03'; existing public.entry_times%rowtype;
begin
  if not exists(select 1 from public.events where id=e and published) then return;end if;
  -- Falls Einlasszeiten noch nie gespeichert wurden, gelten die bestätigten NYCS-Zeiten.
  insert into public.entry_times(event_id,early,regular,late,late16,ends)
    values(e,'10:00','11:00','14:00','16:00','18:00') on conflict(event_id) do nothing;
  select * into existing from public.entry_times where event_id=e for update;
  if existing.late16 is null then
    if existing.regular>='16:00' or coalesce(existing.late,existing.regular)>='16:00' or existing.ends<='16:00'
    then raise exception 'NYCS: Bitte bestehende Einlasszeiten prüfen; zweite Late-Access-Öffnung um 16:00 passt nicht in gespeicherten Ablauf';end if;
    update public.entry_times set late16='16:00',updated_at=now() where event_id=e;
  end if;

  -- Noch nie eingerichtete Kasse: alle vier Vorschläge werden in der Admin-Oberfläche angezeigt,
  -- der Admin muss wie bisher Preise speichern/freigeben. Kein automatisches Einschalten.
  if not exists(select 1 from public.pos_tiers where event_id=e) then return;end if;
  perform 1 from public.pos_settings where event_id=e for update;
  -- Eine bereits individuell konfigurierte Phase niemals überschreiben oder doppelt einfügen.
  if exists(select 1 from public.pos_tiers where event_id=e and (key='late16' or from_time='16:00')) then
    if not exists(select 1 from public.pos_tiers where event_id=e and key='late16' and from_time='16:00')
    then raise exception 'NYCS: Eine individuelle 16-Uhr-Preisstufe existiert bereits; bitte Preise im Kassensystem prüfen';end if;
    return;
  end if;
  insert into public.pos_tiers(event_id,key,label,from_time) values(e,'late16','Late Access 16 Uhr','16:00');
  insert into public.pos_items(event_id,tier_key,key,label,age_label,cents,sort) values
    (e,'late16','adult','Erwachsene','ab 18 Jahren',490,1),
    (e,'late16','youth','Jugendliche','12–17 Jahre',490,2),
    (e,'late16','kid','Kinder','0–11 Jahre',100,3);
  -- Bestehende, bestätigte Tarife und Freigabe nicht zurücksetzen; diese zusätzliche Stufe
  -- wurde für genau dieses Event anhand der veröffentlichten Preise bestätigt.
end;$$;
commit;
