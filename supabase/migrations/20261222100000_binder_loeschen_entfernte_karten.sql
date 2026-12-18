-- Binder löschen: Ein Binder mit einer vom Team entfernten Karte ließ sich nicht löschen.
-- Beim Löschen setzt die Datenbank binder_id der Karten auf leer; der Wächter listings_guard_status
-- hat das bei entfernten Karten mit "listing_removed" abgelehnt. Jetzt ist die reine Fach-/Binder-Änderung
-- erlaubt, und zwar nur der Übergang, den das Löschen braucht (binder_id und pocket werden leer).
-- Alles andere (Karte wieder aktivieren, bearbeiten, in einen anderen Binder legen) bleibt gesperrt.
--
-- Datenschutz: Eine Sammlungskarte aus einem nicht öffentlichen Binder (nur ich / nur Follower) darf nicht
-- stillschweigend sichtbarer werden. „Ohne Binder“ folgt der Sichtbarkeit des Profils, also gilt:
-- Eine Karte mit Status „Sammlung“ darf einen nicht öffentlichen Binder nur verlassen, wenn der neue Binder
-- gleich oder stärker geschützt ist (privat > nur Follower > öffentlich). Das blockiert auch das Löschen eines
-- nicht öffentlichen Binders, solange Sammlungskarten darin liegen. Ausdrücklich öffentliche Angebote
-- (aktiv/reserviert), leere Binder und das Löschen des ganzen Kontos sind nicht betroffen.
-- Mehrfach ausführbar.

create or replace function public.listings_guard_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('tracacon.moderation', true) = 'on' then
    return new;
  end if;
  if old.status = 'removed' then
    -- nur das Lösen aus einem Binder (Binder gelöscht) bleibt erlaubt
    if new.status = 'removed'
       and new.binder_id is null
       and new.pocket is null
       and (to_jsonb(new) - 'binder_id' - 'pocket' - 'updated_at' - 'search') = (to_jsonb(old) - 'binder_id' - 'pocket' - 'updated_at' - 'search') then
      return new;
    end if;
    raise exception 'listing_removed' using errcode = '42501';
  end if;
  if new.status = 'removed' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.listings_guard_binder_privacy()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old text;
  v_new text;
  v_rank_old int;
  v_rank_new int;
begin
  if old.binder_id is null or new.binder_id is not distinct from old.binder_id then
    return new;
  end if;
  if old.status::text <> 'collection' then
    return new; -- Angebote im Marktplatz sind ausdrücklich öffentlich
  end if;
  if current_setting('tracacon.moderation', true) = 'on' then
    return new;
  end if;
  -- Konto wird gelöscht: alles verschwindet ohnehin
  if not exists (select 1 from public.profiles where id = old.owner_id) then
    return new;
  end if;
  select visibility into v_old from public.binders where id = old.binder_id;
  if v_old is null then
    return new; -- Binder wird gerade gelöscht: das prüft binders_guard_delete
  end if;
  if v_old = 'public' then
    return new;
  end if;
  if new.binder_id is null then
    v_new := 'public'; -- „Ohne Binder“ = Sichtbarkeit des Profils
  else
    select visibility into v_new from public.binders where id = new.binder_id;
    v_new := coalesce(v_new, 'public');
  end if;
  v_rank_old := case v_old when 'private' then 0 when 'followers' then 1 else 2 end;
  v_rank_new := case v_new when 'private' then 0 when 'followers' then 1 else 2 end;
  if v_rank_new > v_rank_old then
    raise exception 'private_card_exposed' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists listings_guard_binder_privacy on public.listings;
create trigger listings_guard_binder_privacy
  before update of binder_id on public.listings
  for each row execute function public.listings_guard_binder_privacy();

revoke execute on function public.listings_guard_binder_privacy() from public, anon, authenticated;

-- Gleichzeitiges Einhängen: Eine Karte in den Binder zu legen nimmt über den Fremdschlüssel eine Sperre auf die
-- Binder-Zeile (FOR KEY SHARE); das Löschen braucht FOR UPDATE und sperrt die Zeile schon vor diesem Wächter.
-- Beide Wege warten also aufeinander: Entweder sieht der Wächter die neue Karte (Löschen scheitert), oder
-- der Einhängevorgang scheitert, weil der Binder weg ist. Eine lose, öffentliche Karte kann so nicht entstehen.
--
-- Binder löschen: nicht öffentliche Binder nur ohne Sammlungskarten (beim Löschen ist die Zeile des Binders
-- schon weg, wenn die Karten auf „Ohne Binder“ gesetzt werden; deshalb wird vorher geprüft).
create or replace function public.binders_guard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.visibility = 'public'
     or current_setting('tracacon.moderation', true) = 'on'
     or not exists (select 1 from public.profiles where id = old.owner_id) then
    return old;
  end if;
  if exists (select 1 from public.listings l where l.binder_id = old.id and l.status::text = 'collection') then
    raise exception 'private_card_exposed' using errcode = '42501';
  end if;
  return old;
end;
$$;

drop trigger if exists binders_guard_delete on public.binders;
create trigger binders_guard_delete
  before delete on public.binders
  for each row execute function public.binders_guard_delete();

revoke execute on function public.binders_guard_delete() from public, anon, authenticated;
