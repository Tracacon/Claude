-- Teilabgleich von Odoo-Terminangaben; vor dem neuen App-Code anwenden.
create or replace function public.sync_events(p jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  e jsonb;
  v_ids int[] := '{}';
  v_count int := 0;
  v_details jsonb;
begin
  for e in select * from jsonb_array_elements(coalesce(p -> 'events', '[]'::jsonb)) loop
    v_ids := v_ids || (e ->> 'odoo_id')::int;
    -- Fehlen die Zusatzangaben (z. B. vergangene Termine oder Odoo-Fehler), bleiben die gespeicherten erhalten
    v_details := case
      when jsonb_typeof(e -> 'details') = 'object' and octet_length((e -> 'details')::text) <= 300000 then e -> 'details'
    end;
    insert into public.events as ev (odoo_id, name, subtitle, starts_at, ends_at, timezone, venue, address, city,
                                     ticket_url, website_url, published, details, synced_at)
    values (
      (e ->> 'odoo_id')::int,
      left(btrim(e ->> 'name'), 200),
      nullif(left(btrim(e ->> 'subtitle'), 300), ''),
      (e ->> 'starts_at')::timestamptz,
      greatest((e ->> 'ends_at')::timestamptz, (e ->> 'starts_at')::timestamptz),
      nullif(left(e ->> 'timezone', 64), ''),
      nullif(left(btrim(e ->> 'venue'), 200), ''),
      nullif(left(btrim(e ->> 'address'), 300), ''),
      nullif(left(btrim(e ->> 'city'), 100), ''),
      case when e ->> 'ticket_url' ~* '^https://' then left(e ->> 'ticket_url', 500) end,
      case when e ->> 'website_url' ~* '^https://' then left(e ->> 'website_url', 500) end,
      coalesce((e ->> 'published')::boolean, true),
      coalesce(v_details, '{}'::jsonb),
      now()
    )
    on conflict (odoo_id) do update set
      name = excluded.name, subtitle = excluded.subtitle, starts_at = excluded.starts_at, ends_at = excluded.ends_at,
      timezone = excluded.timezone, venue = excluded.venue, address = excluded.address, city = excluded.city,
      ticket_url = excluded.ticket_url, website_url = excluded.website_url, published = excluded.published,
      -- Nur gelieferte Felder ersetzen. Explizites [] oder null entfernt weiterhin
      -- veraltete Angaben; fehlende Händler- oder Coverfelder bleiben erhalten.
      details = case
        when v_details is not null and octet_length((ev.details || excluded.details)::text) <= 300000
          then ev.details || excluded.details
        else ev.details
      end,
      synced_at = now();
    v_count := v_count + 1;
  end loop;

  update public.events
     set published = false, synced_at = now()
   where published
     and ends_at >= coalesce((p ->> 'since')::timestamptz, now())
     and not (odoo_id = any (v_ids));

  update public.event_sync set synced_at = now(), error = null where id;
  return v_count;
end;
$$;

