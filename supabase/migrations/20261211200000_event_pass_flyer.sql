-- Neue und bereits angelegte Preise bleiben standardmäßig intern.
-- Nur das Team kann sie einzeln für die Vorschau auf dem Messepass freigeben.
alter table public.event_pass_prizes
  add column if not exists flyer_visible boolean not null default false;
