-- Erlaubt Kartenverweise und offizielle Kartenbilder von Pokémon Japan neben TCGdex.
alter table public.listings
  drop constraint listings_card_ref_check,
  drop constraint listings_card_image_check,
  add constraint listings_card_ref_check check (
    card_ref is null or card_ref ~ '^(tcgdex:[A-Za-z0-9._-]{1,60}|pokemon-ja:[0-9]{1,8})$'
  ),
  add constraint listings_card_image_check check (
    card_image is null
    or card_image ~ '^https://assets\.tcgdex\.net/[A-Za-z0-9._/-]{1,200}$'
    or card_image ~ '^https://www\.pokemon-card\.com/assets/images/card_images/large/[A-Za-z0-9_-]{1,20}/[A-Za-z0-9_-]{1,120}\.jpg$'
  );
