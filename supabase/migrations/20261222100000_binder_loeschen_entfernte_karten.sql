-- Binder löschen: Ein Binder mit einer vom Team entfernten Karte ließ sich nicht löschen.
-- Beim Löschen setzt die Datenbank binder_id der Karten auf leer; der Wächter listings_guard_status
-- hat das bei entfernten Karten mit "listing_removed" abgelehnt. Jetzt ist die reine Fach-/Binder-Änderung
-- erlaubt, und zwar nur der Übergang, den das Löschen braucht (binder_id und pocket werden leer).
-- Alles andere (Karte wieder aktivieren, bearbeiten, in einen anderen Binder legen) bleibt gesperrt.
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
