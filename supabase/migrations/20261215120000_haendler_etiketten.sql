-- Tracacon App: QR-Etiketten für Händler-Inserate und Verkaufsliste.
-- Im SQL Editor von Supabase ausführen (nach 20261214150000_haendler_ansicht_team.sql). Darf auch mehrmals laufen.
--
-- Händler drucken für ihre Inserate Etiketten mit QR-Code. Beim Verkauf am Stand scannen sie das Etikett mit der App,
-- wählen „verkauft“ oder „getauscht“ und tragen auf Wunsch den Betrag ein. Das Inserat verschwindet aus dem
-- Marktplatz (Status „erledigt“), bei mehreren Stück zählt die Anzahl herunter. Jede Abbuchung steht in der
-- eigenen Verkaufsliste und lässt sich dort rückgängig machen.
--
-- Der QR-Code enthält nur einen zufälligen Code (/e/<code>). Wer ihn als Besucher scannt, landet beim Inserat.
-- Abbuchen kann nur, wem das Inserat gehört. Die Verkaufsliste sieht nur der Händler selbst.
-- Die Verkaufsliste ist eine Bestandshilfe, keine Kasse.

-- ---------------------------------------------------------------------------
-- Tabellen (nur über die Funktionen unten erreichbar)
-- ---------------------------------------------------------------------------
create table if not exists public.listing_labels (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  code       text not null unique default substr(md5(gen_random_uuid()::text), 1, 12),
  created_at timestamptz not null default now()
);
alter table public.listing_labels enable row level security;
revoke all on public.listing_labels from anon, authenticated;

create table if not exists public.dealer_sales (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete cascade,
  listing_id       uuid references public.listings (id) on delete set null,
  event_id         uuid references public.events (id) on delete set null,
  title            text not null,
  tcg              text not null,
  kind             text not null,
  outcome          text not null check (outcome in ('sold', 'traded')),
  quantity         smallint not null check (quantity between 1 and 999),
  -- Preis aus dem Inserat je Stück (zum Vergleich) und der wirklich erhaltene Betrag für alle Stück zusammen
  list_price_cents integer,
  price_cents      integer check (price_cents is null or price_cents between 0 and 10000000),
  -- Status des Inserats vor dem Abbuchen, wenn es dadurch „erledigt“ wurde (für „Rückgängig“); sonst null
  prev_status      text,
  sold_at          timestamptz not null default now()
);
create index if not exists dealer_sales_owner_idx on public.dealer_sales (owner_id, sold_at desc);
alter table public.dealer_sales enable row level security;
revoke all on public.dealer_sales from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Wer darf Etiketten nutzen? Händler (Tischbuchung oder Einladung) und das Team (zum Ausprobieren)
-- ---------------------------------------------------------------------------
create or replace function public._labels_allowed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null
     and (exists (select 1 from public._dealer_events(p_user))
          or exists (select 1 from public.profiles p where p.id = p_user and p.role in ('team', 'admin')));
$$;

-- ---------------------------------------------------------------------------
-- Eigene Inserate für die Etiketten-Seite (im Marktplatz sichtbar), mit Code, falls schon ein Etikett existiert
-- ---------------------------------------------------------------------------
create or replace function public.my_label_items()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public._labels_allowed(auth.uid()) then null else coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from (
        select l.id, l.title, l.tcg::text as tcg, l.kind::text as kind, l.offer::text as offer, l.price_cents,
               l.quantity, l.created_at, lb.code,
               (select ph.id from public.listing_photos ph where ph.listing_id = l.id order by ph.position limit 1) as cover_photo_id
          from public.listings l
          left join public.listing_labels lb on lb.listing_id = l.id
         where l.owner_id = auth.uid() and l.status in ('active', 'reserved')
         order by l.created_at desc
         limit 3000
      ) x), '[]'::jsonb) end;
$$;

-- ---------------------------------------------------------------------------
-- Etiketten anlegen: gibt für die gewählten eigenen Inserate die Codes zurück (vorhandene bleiben gleich)
-- ---------------------------------------------------------------------------
create or replace function public.make_labels(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public._labels_allowed(v_user) then
    raise exception 'not_dealer' using errcode = '42501';
  end if;
  if coalesce(array_length(p_ids, 1), 0) not between 1 and 1000 then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  insert into public.listing_labels (listing_id)
  select l.id from public.listings l
   where l.id = any(p_ids) and l.owner_id = v_user and l.status in ('active', 'reserved')
  on conflict (listing_id) do nothing;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', lb.listing_id, 'code', lb.code))
      from public.listing_labels lb
      join public.listings l on l.id = lb.listing_id
     where lb.listing_id = any(p_ids) and l.owner_id = v_user), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Etikett gescannt: Wem gehört es, was steht drauf?
-- Eigenes Inserat → alle Angaben zum Abbuchen. Fremdes → nur die Nummer des Inserats, wenn es öffentlich ist.
-- ---------------------------------------------------------------------------
create or replace function public.label_lookup(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when l.owner_id = auth.uid() then jsonb_build_object(
      'mine', true, 'listing_id', l.id, 'title', l.title, 'tcg', l.tcg, 'kind', l.kind, 'offer', l.offer,
      'price_cents', l.price_cents, 'quantity', l.quantity, 'status', l.status,
      'cover_photo_id', (select ph.id from public.listing_photos ph where ph.listing_id = l.id order by ph.position limit 1))
    else jsonb_build_object('mine', false,
      'listing_id', case when l.status in ('active', 'reserved') then l.id end)
  end
    from public.listing_labels lb
    join public.listings l on l.id = lb.listing_id
   where lb.code = lower(trim(p_code));
$$;

-- ---------------------------------------------------------------------------
-- Abbuchen: verkauft oder getauscht, Betrag freiwillig (für alle Stück zusammen)
-- Antwort: { sale_id, left } – left = wie viele Stück noch im Inserat stehen
-- ---------------------------------------------------------------------------
create or replace function public.label_sell(p_code text, p_outcome text, p_price_cents int default null, p_quantity int default 1)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  l public.listings%rowtype;
  v_event uuid;
  v_sale uuid;
  v_left int;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_outcome not in ('sold', 'traded') or p_price_cents not between 0 and 10000000 then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  select x.* into l
    from public.listings x
    join public.listing_labels lb on lb.listing_id = x.id
   where lb.code = lower(trim(p_code)) and x.owner_id = v_user
     for update of x;
  if l.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if l.status not in ('active', 'reserved') then
    raise exception 'already_sold' using errcode = '22023';
  end if;
  if coalesce(p_quantity, 0) not between 1 and l.quantity then
    raise exception 'invalid_quantity' using errcode = '22023';
  end if;

  -- Läuft gerade eine Messe, auf der dieser Händler ausstellt? Dann gehört der Verkauf zu ihr.
  select e.id into v_event
    from public._dealer_events(v_user) d
    join public.events e on e.id = d.event_id
   where now() between e.starts_at - interval '12 hours' and e.ends_at + interval '12 hours'
   order by e.starts_at
   limit 1;

  v_left := l.quantity - p_quantity;
  insert into public.dealer_sales (owner_id, listing_id, event_id, title, tcg, kind, outcome, quantity, list_price_cents, price_cents, prev_status)
  values (v_user, l.id, v_event, l.title, l.tcg::text, l.kind::text, p_outcome, p_quantity, l.price_cents, p_price_cents,
          case when v_left = 0 then l.status::text end)
  returning id into v_sale;

  if v_left = 0 then
    update public.listings set status = 'done' where id = l.id;
  else
    update public.listings set quantity = v_left where id = l.id;
  end if;
  return jsonb_build_object('sale_id', v_sale, 'left', v_left);
end;
$$;

-- ---------------------------------------------------------------------------
-- Eigene Verkaufsliste (neueste zuerst)
-- ---------------------------------------------------------------------------
create or replace function public.my_sales(p_limit int default 500)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.sold_at desc), '[]'::jsonb)
    from (
      select s.id, s.title, s.tcg, s.kind, s.outcome, s.quantity, s.list_price_cents, s.price_cents, s.sold_at,
             s.event_id, e.name as event,
             exists (select 1 from public.listings l where l.id = s.listing_id) as listing_exists
        from public.dealer_sales s
        left join public.events e on e.id = s.event_id
       where s.owner_id = auth.uid()
       order by s.sold_at desc
       limit least(greatest(coalesce(p_limit, 500), 1), 5000)
    ) x;
$$;

-- ---------------------------------------------------------------------------
-- Betrag nachtragen oder ändern (leer = kein Betrag)
-- ---------------------------------------------------------------------------
create or replace function public.sale_set_price(p_id uuid, p_price_cents int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_price_cents not between 0 and 10000000 then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  update public.dealer_sales set price_cents = p_price_cents where id = p_id and owner_id = auth.uid();
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rückgängig: Eintrag aus der Verkaufsliste nehmen, Inserat wieder wie vorher
-- Antwort: 'restored' (Inserat wieder da) oder 'removed' (nur der Eintrag ist weg, das Inserat gibt es nicht mehr
-- oder es wurde inzwischen von Hand geändert)
-- ---------------------------------------------------------------------------
create or replace function public.sale_undo(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  s public.dealer_sales%rowtype;
  v_restored boolean := false;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from public.dealer_sales where id = p_id and owner_id = v_user returning * into s;
  if s.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if s.prev_status is not null then
    update public.listings set status = s.prev_status::public.listing_status
     where id = s.listing_id and owner_id = v_user and status = 'done';
    v_restored := found;
  else
    update public.listings set quantity = least(quantity + s.quantity, 999)
     where id = s.listing_id and owner_id = v_user and status in ('active', 'reserved');
    v_restored := found;
  end if;
  return case when v_restored then 'restored' else 'removed' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ausführungsrechte
-- ---------------------------------------------------------------------------
revoke execute on function public._labels_allowed(uuid) from public, anon, authenticated;
revoke execute on function public.my_label_items() from public, anon;
revoke execute on function public.make_labels(uuid[]) from public, anon;
revoke execute on function public.label_lookup(text) from public;
revoke execute on function public.label_sell(text, text, int, int) from public, anon;
revoke execute on function public.my_sales(int) from public, anon;
revoke execute on function public.sale_set_price(uuid, int) from public, anon;
revoke execute on function public.sale_undo(uuid) from public, anon;
grant execute on function public.my_label_items() to authenticated;
grant execute on function public.make_labels(uuid[]) to authenticated;
grant execute on function public.label_lookup(text) to anon, authenticated;
grant execute on function public.label_sell(text, text, int, int) to authenticated;
grant execute on function public.my_sales(int) to authenticated;
grant execute on function public.sale_set_price(uuid, int) to authenticated;
grant execute on function public.sale_undo(uuid) to authenticated;
